import test from 'node:test';
import assert from 'node:assert/strict';
import { MoltbookApi, segment } from '../dist/api.js';
import { authorized } from '../dist/auth.js';

test('Moltbook API client uses only fixed origin and forbids redirects', async () => {
  let calls = 0;
  const client = new MoltbookApi('test_key', async (url, init) => {
    calls++;
    assert.equal(url.origin, 'https://www.moltbook.com');
    assert.equal(url.pathname, '/api/v1/agents/me');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer test_key');
    assert.equal(init.method, 'GET');
    return Response.json({ success: true });
  });
  assert.deepEqual(await client.call('GET', '/agents/me'), { success: true });
  assert.equal(calls, 1);
});

test('rejects path traversal, host switching and query-bearing tool routes', async () => {
  const client = new MoltbookApi('test_key', () => { throw new Error('must not fetch'); });
  for (const route of ['//attacker.example', '/../other', '/posts?url=abc', '/posts\\name']) {
    await assert.rejects(client.call('GET', route));
  }
  for (const id of ['a/b', '../other', 'a?x=1', '']) assert.throws(() => segment(id));
  assert.equal(segment('abc-123_def'), 'abc-123_def');
});

test('upstream response is bounded regardless of Content-Length', async () => {
  const client = new MoltbookApi('test_key', async () => Response.json({ data: 'x'.repeat(1100000) }));
  await assert.rejects(client.call('GET', '/agents/me'), /too large/);
});

test('upstream errors do not return untrusted or secret response contents', async () => {
  const client = new MoltbookApi('test_key', async () =>
    Response.json({ error: 'secrets: test_key' }, { status: 401 }));
  await assert.rejects(client.call('GET', '/agents/me'), error => {
    assert.match(error.message, /HTTP 401/);
    assert.doesNotMatch(error.message, /test_key/);
    return true;
  });
});

test('MCP HTTP token is independent of Moltbook key', () => {
  const token = 'safe-local-access-token-32-characters';
  assert.equal(authorized('Bearer ' + token, token), true);
  assert.equal(authorized('Bearer wrong-token', token), false);
  assert.equal(authorized('Bearer ' + token + ' extra', token), false);
  assert.equal(authorized(undefined, token), false);
});
