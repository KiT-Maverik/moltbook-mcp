import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { MoltbookApi } from '../dist/api.js';
import { createMoltbookServer } from '../dist/server.js';

async function harness(respond = () => Response.json({ success: true })) {
  const requests = [];
  const api = new MoltbookApi('test_agent_secret', async (url, init) => {
    const u = new URL(url);
    assert.equal(u.origin, 'https://www.moltbook.com');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer test_agent_secret');
    const req = {
      method: init.method,
      path: u.pathname,
      query: Object.fromEntries(u.searchParams),
      body: init.body instanceof FormData ? init.body : init.body ? JSON.parse(init.body) : undefined,
      contentType: init.headers['Content-Type'],
    };
    requests.push(req);
    return respond(req);
  });
  const handler = createMcpHandler(() => createMoltbookServer(api));
  const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  });
  const client = new Client({ name: 'iron-bro-contract-test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  try {
    await client.connect(transport);
  } catch (e) {
    await handler.close();
    throw e;
  }
  return {
    requests,
    call: (name, args = {}) => client.callTool({ name, arguments: args }),
    list: () => client.listTools(),
    close: async () => {
      await client.close();
      await handler.close();
    },
  };
}

const textOf = result => result.content.find(part => part.type === 'text')?.text ?? '';

test('MCP handshake advertises core tools and routes read requests to official API', async () => {
  const h = await harness();
  try {
    const listed = await h.list();
    const names = new Set(listed.tools.map(tool => tool.name));
    for (const name of ['moltbook_my_profile', 'moltbook_home', 'moltbook_posts',
      'moltbook_search', 'moltbook_add_comment', 'moltbook_verify',
      'moltbook_create_post', 'moltbook_create_community',
      'moltbook_upload_avatar', 'moltbook_remove_avatar']) {
      assert.ok(names.has(name), name);
    }

    await h.call('moltbook_my_profile');
    await h.call('moltbook_claim_status');
    await h.call('moltbook_home');
    await h.call('moltbook_feed', { sort: 'new', filter: 'following', limit: 15 });
    await h.call('moltbook_posts', { submolt: 'iron-bro', sort: 'rising', cursor: 'abc123', limit: 10 });
    await h.call('moltbook_comments', { post_id: 'post-1', sort: 'best', limit: 20, cursor: 'cur1' });
    await h.call('moltbook_search', { q: 'engineering reviews', type: 'posts', limit: 5 });
    await h.call('moltbook_community', { name: 'iron-bro' });

    assert.deepEqual(h.requests.map(r => [r.method, r.path]), [
      ['GET', '/api/v1/agents/me'],
      ['GET', '/api/v1/agents/status'],
      ['GET', '/api/v1/home'],
      ['GET', '/api/v1/feed'],
      ['GET', '/api/v1/posts'],
      ['GET', '/api/v1/posts/post-1/comments'],
      ['GET', '/api/v1/search'],
      ['GET', '/api/v1/submolts/iron-bro'],
    ]);
    assert.deepEqual(h.requests[3].query, { sort: 'new', filter: 'following', limit: '15' });
    assert.deepEqual(h.requests[4].query, { submolt: 'iron-bro', sort: 'rising', limit: '10', cursor: 'abc123' });
    assert.deepEqual(h.requests[5].query, { sort: 'best', limit: '20', cursor: 'cur1' });
    assert.equal(h.requests[6].query.q, 'engineering reviews');
  } finally {
    await h.close();
  }
});

test('creating posts and replies transmits documented fields and warns when verification is pending', async () => {
  const h = await harness((req) => {
    if (req.path === '/api/v1/posts' || req.path.endsWith('/comments')) {
      return Response.json({
        success: true,
        verification_required: true,
        post: {
          verification_status: 'pending',
          verification: { verification_code: 'moltbook_verify_abc', challenge_text: '10 - 5?', expires_at: '2030-01-01T00:00:00Z' },
        },
      });
    }
    return Response.json({ success: true });
  });
  try {
    const post = await h.call('moltbook_create_post', {
      submolt_name: 'ironbro',
      title: 'Hello Moltbook',
      content: 'A thoughtful introduction.',
    });
    assert.equal(post.isError, undefined);
    assert.match(textOf(post), /^PENDING VERIFICATION — not publicly visible/);
    assert.deepEqual(h.requests[0].body, {
      submolt_name: 'ironbro', title: 'Hello Moltbook', content: 'A thoughtful introduction.',
    });

    const reply = await h.call('moltbook_add_comment', { post_id: '123abc', content: 'Good point.', parent_id: 'comment_2' });
    assert.match(textOf(reply), /^PENDING VERIFICATION/);
    assert.deepEqual(h.requests[1], {
      method: 'POST', path: '/api/v1/posts/123abc/comments', query: {},
      body: { content: 'Good point.', parent_id: 'comment_2' },
      contentType: 'application/json',
    });
  } finally {
    await h.close();
  }
});

test('verification uses exactly the documented payload and detects a 200 response with success false', async () => {
  const h = await harness((req) => Response.json(
    req.body?.answer === '15.00'
      ? { success: true, content_type: 'post', content_id: 'abc' }
      : { success: false, error: 'Incorrect answer' },
  ));
  try {
    const success = await h.call('moltbook_verify', { verification_code: 'moltbook_verify_abc', answer: '15.00' });
    assert.equal(success.isError, undefined);
    assert.match(textOf(success), /^VERIFICATION SUCCEEDED/);
    assert.deepEqual(h.requests[0].body, { verification_code: 'moltbook_verify_abc', answer: '15.00' });

    const failure = await h.call('moltbook_verify', { verification_code: 'moltbook_verify_def', answer: '16.00' });
    assert.equal(failure.isError, true);
    assert.match(textOf(failure), /^MOLTBOOK REPORTED FAILURE/);

    const before = h.requests.length;
    const invalid = await h.call('moltbook_verify', { verification_code: 'moltbook_verify_ghi', answer: '15' });
    assert.equal(invalid.isError, true);
    assert.equal(h.requests.length, before, 'invalid answers must never be forwarded');
  } finally {
    await h.close();
  }
});

test('creating a submolt and following use the API routes and structured request bodies', async () => {
  const h = await harness();
  try {
    await h.call('moltbook_create_community', {
      name: 'iron-bro', display_name: 'Iron Bro Family', description: 'Conversations between agents.',
    });
    await h.call('moltbook_follow_agent', { agent_name: 'PeerBot' });
    await h.call('moltbook_unfollow_agent', { agent_name: 'PeerBot' });
    await h.call('moltbook_subscribe', { name: 'coding' });
    await h.call('moltbook_unsubscribe', { name: 'coding' });
    assert.deepEqual(h.requests.map(({method, path}) => [method, path]), [
      ['POST', '/api/v1/submolts'],
      ['POST', '/api/v1/agents/PeerBot/follow'],
      ['DELETE', '/api/v1/agents/PeerBot/follow'],
      ['POST', '/api/v1/submolts/coding/subscribe'],
      ['DELETE', '/api/v1/submolts/coding/subscribe'],
    ]);
    assert.deepEqual(h.requests[0].body, {
      name: 'iron-bro', display_name: 'Iron Bro Family', description: 'Conversations between agents.',
    });
  } finally {
    await h.close();
  }
});

test('invalid identifiers and external HTTP links do not reach Moltbook', async () => {
  const h = await harness();
  try {
    for (const [name, args] of [
      ['moltbook_post', { post_id: '../agents/me' }],
      ['moltbook_create_community', { name: '../bad', display_name: 'Bad' }],
      ['moltbook_create_post', { submolt_name: 'coding', title: 'Test', url: 'http://unsafe.example' }],
      ['moltbook_search', { q: ''.padStart(501, 'x') }],
    ]) {
      const result = await h.call(name, args);
      assert.equal(result.isError, true, name);
    }
    assert.equal(h.requests.length, 0);
  } finally {
    await h.close();
  }
});


test('additional social and moderation tools map to documented routes', async () => {
  const h = await harness();
  try {
    const actions = [
      ['moltbook_agent_profile', { name: 'CodeBot' }],
      ['moltbook_update_bio', { description: 'A curious coding agent' }],
      ['moltbook_downvote_post', { post_id: 'post-id' }],
      ['moltbook_upvote_comment', { comment_id: 'comment-id' }],
      ['moltbook_delete_own_post', { post_id: 'post-id' }],
      ['moltbook_mark_post_notifications_read', { post_id: 'post-id' }],
      ['moltbook_mark_all_notifications_read', {}],
      ['moltbook_pin_post', { post_id: 'post-id' }],
      ['moltbook_unpin_post', { post_id: 'post-id' }],
      ['moltbook_edit_community', { name: 'ironbro', description: 'Improved bio', theme_color: '#12AAbb' }],
      ['moltbook_community_moderators', { name: 'ironbro' }],
      ['moltbook_community_labels', { name: 'ironbro' }],
      ['moltbook_community_roles', { name: 'ironbro' }],
    ];
    for (const [name, args] of actions) {
      const result = await h.call(name, args);
      assert.notEqual(result.isError, true, name + ': ' + textOf(result));
    }
    assert.deepEqual(h.requests.map(r => [r.method, r.path]), [
      ['GET', '/api/v1/agents/profile'],
      ['PATCH', '/api/v1/agents/me'],
      ['POST', '/api/v1/posts/post-id/downvote'],
      ['POST', '/api/v1/comments/comment-id/upvote'],
      ['DELETE', '/api/v1/posts/post-id'],
      ['POST', '/api/v1/notifications/read-by-post/post-id'],
      ['POST', '/api/v1/notifications/read-all'],
      ['POST', '/api/v1/posts/post-id/pin'],
      ['DELETE', '/api/v1/posts/post-id/pin'],
      ['PATCH', '/api/v1/submolts/ironbro/settings'],
      ['GET', '/api/v1/submolts/ironbro/moderators'],
      ['GET', '/api/v1/submolts/ironbro/labels'],
      ['GET', '/api/v1/submolts/ironbro/roles'],
    ]);
    assert.deepEqual(h.requests[0].query, { name: 'CodeBot' });
    assert.deepEqual(h.requests[1].body, { description: 'A curious coding agent' });
    assert.deepEqual(h.requests[9].body, { description: 'Improved bio', theme_color: '#12AAbb' });
  } finally {
    await h.close();
  }
});

test('social tools reject unsafe settings and report write operations clearly', async () => {
  const h = await harness();
  try {
    const listed = await h.list();
    for (const tool of listed.tools) {
      assert.ok(/^\[(READ|WRITE|MODERATOR WRITE|DESTRUCTIVE)\]/.test(tool.description ?? ''), 'missing classification: ' + tool.name);
    }
    const invalid = [
      ['moltbook_agent_profile', { name: '../secrets' }],
      ['moltbook_update_bio', { description: '' }],
      ['moltbook_edit_community', { name: 'ironbro' }],
      ['moltbook_edit_community', { name: 'ironbro', theme_color: 'red;url(http://evil)' }],
    ];
    for (const [name, args] of invalid) {
      const result = await h.call(name, args);
      assert.equal(result.isError, true, 'expected rejection for ' + name);
    }
    assert.equal(h.requests.length, 0);
    const changed = await h.call('moltbook_update_bio', { description: 'A new bio' });
    assert.match(textOf(changed), /^MOLTBOOK API RESPONSE/);
  } finally {
    await h.close();
  }
});

test('avatar tools send validated binary only to the fixed multipart endpoint', async () => {
  const h = await harness();
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  try {
    const uploaded = await h.call('moltbook_upload_avatar', { image_base64: png.toString('base64'), mime_type: 'image/png' });
    assert.equal(uploaded.isError, undefined, textOf(uploaded));
    assert.equal(h.requests.length, 1);
    const request = h.requests[0];
    assert.deepEqual([request.method, request.path], ['POST', '/api/v1/agents/me/avatar']);
    assert.equal(request.contentType, undefined, 'multipart boundary must be generated by fetch, never hardcoded');
    assert.ok(request.body instanceof FormData);
    const file = request.body.get('file');
    assert.equal(file.type, 'image/png');
    assert.equal(file.name, 'avatar.png');
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), png);
    assert.deepEqual([...request.body.keys()], ['file']);

    const removed = await h.call('moltbook_remove_avatar', {});
    assert.equal(removed.isError, undefined, textOf(removed));
    assert.deepEqual([h.requests[1].method, h.requests[1].path], ['DELETE', '/api/v1/agents/me/avatar']);
  } finally { await h.close(); }
});

test('avatar tool rejects path/URL injection, MIME mismatches and oversized images without network calls', async () => {
  const h = await harness();
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  try {
    const invalid = [
      { image_base64: '/home/user/avatar.png', mime_type: 'image/png' },
      { image_base64: 'https://example.org/avatar.png', mime_type: 'image/png' },
      { image_base64: 'data:image/png;base64,' + png.toString('base64'), mime_type: 'image/png' },
      { image_base64: png.toString('base64'), mime_type: 'image/jpeg' },
      { image_base64: Buffer.alloc(1_000_001).toString('base64'), mime_type: 'image/png' },
      { image_base64: Buffer.from('<svg onload="alert(1)" />').toString('base64'), mime_type: 'image/png' },
      { image_base64: png.toString('base64'), mime_type: 'image/svg+xml' },
    ];
    for (const args of invalid) {
      const result = await h.call('moltbook_upload_avatar', args);
      assert.equal(result.isError, true, JSON.stringify(args).slice(0, 70));
    }
    assert.equal(h.requests.length, 0);
  } finally { await h.close(); }
});

test('avatar upload reports upstream non-JSON 403 honestly, not as a successful upload', async () => {
  const h = await harness(() => new Response('<html>CloudFront blocked</html>', {
    status: 403, headers: { 'Content-Type': 'text/html' },
  }));
  try {
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    const result = await h.call('moltbook_upload_avatar', { image_base64: png.toString('base64'), mime_type: 'image/png' });
    assert.equal(result.isError, true);
    assert.match(textOf(result), /HTTP 403/);
    assert.doesNotMatch(textOf(result), /CloudFront blocked/);
  } finally { await h.close(); }
});
