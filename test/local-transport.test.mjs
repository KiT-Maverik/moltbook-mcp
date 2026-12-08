import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  return port;
}

async function launchLocalHttp() {
  const port = await freePort();
  const token = 'test-http-auth-' + 's'.repeat(40);
  const child = spawn(process.execPath, ['dist/cli.js', '--http'], {
    env: { ...process.env, MOLTBOOK_API_KEY: 'test_agent_secret', MCP_ACCESS_TOKEN: token, MCP_PORT: String(port) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  try {
    await new Promise((resolve, reject) => {
      let stderr = '';
      const timeout = setTimeout(() => reject(new Error('MCP HTTP startup timeout: ' + stderr)), 8000);
      const done = (error) => {
        clearTimeout(timeout);
        child.stderr.off('data', onData);
        child.off('error', onError);
        child.off('exit', onExit);
        if (error) reject(error); else resolve();
      };
      const onError = (error) => done(error);
      const onExit = (code) => done(new Error('MCP HTTP process exited ' + code + ': ' + stderr));
      const onData = (chunk) => {
        stderr += String(chunk);
        if (stderr.includes('local only')) done();
      };
      child.once('error', onError);
      child.once('exit', onExit);
      child.stderr.on('data', onData);
    });
    return { port, token, child };
  } catch (error) {
    child.kill('SIGTERM');
    throw error;
  }
}

test('HTTP mode denies unauthenticated requests, foreign Origin/Host and allows real MCP handshake with correct bearer', { timeout: 20000 }, async () => {
  const { port, token, child } = await launchLocalHttp();
  const endpoint = 'http://127.0.0.1:' + port + '/mcp';
  let client;
  try {
    const unauth = await fetch(endpoint, { method: 'POST' });
    assert.equal(unauth.status, 401);
    const wrong = await fetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer wrong' } });
    assert.equal(wrong.status, 401);
    const oversized = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: 'x'.repeat(270_000) }),
    });
    assert.equal(oversized.status, 413, 'oversized JSON-RPC requests must be rejected');
    const wrongType = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'text/plain' },
      body: 'not JSON',
    });
    assert.equal(wrongType.status, 415);
    const originDenied = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, Origin: 'https://untrusted.example' },
    });
    assert.ok(originDenied.status >= 400 && originDenied.status < 500, 'cross-origin request blocked');

    const hostDenied = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, Host: 'untrusted.example' },
    });
    assert.ok(hostDenied.status >= 400 && hostDenied.status < 500, 'foreign Host blocked');

    const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { Authorization: 'Bearer ' + token } },
    });
    client = new Client({ name: 'transport-test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
    await client.connect(transport);
    const tools = await client.listTools();
    const names = tools.tools.map(t => t.name);
    assert.ok(names.includes('moltbook_my_profile'));
    assert.ok(names.includes('moltbook_create_post'));
    assert.ok(names.includes('moltbook_upload_avatar'));
    assert.ok(names.includes('moltbook_remove_avatar'));
    assert.ok(!names.some(n => /(?:^|_)(?:file|shell|exec|proxy|arbitrary_url)(?:_|$)/i.test(n)));

    // An avatar tool needs ~1.34 MB of base64, but no other tool may bypass the 256 KiB bound.
    const largeNonAvatar = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 777, method: 'tools/call',
        params: { name: 'moltbook_my_profile', arguments: { padding: 'x'.repeat(280_000) } } }),
    });
    assert.equal(largeNonAvatar.status, 413);
    const largeAvatar = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 778, method: 'tools/call',
        params: { name: 'moltbook_upload_avatar', arguments: {
          image_base64: 'A'.repeat(350_000), mime_type: 'image/png' } } }),
    });
    assert.notEqual(largeAvatar.status, 413, 'avatar-sized payload should pass the HTTP size gate');
    assert.ok(largeAvatar.status < 500, 'invalid avatar must not crash the handler');
    const tooLargeAvatar = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 779, method: 'tools/call',
        params: { name: 'moltbook_upload_avatar', arguments: {
          image_base64: 'A'.repeat(1_600_000), mime_type: 'image/png' } } }),
    });
    assert.equal(tooLargeAvatar.status, 413);
  } finally {
    await client?.close();
    child.kill('SIGTERM');
  }
});

test('stdio mode completes a real MCP handshake without contacting Moltbook', { timeout: 15000 }, async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/cli.js', '--stdio'],
    env: { ...process.env, MOLTBOOK_API_KEY: 'test_agent_secret' },
  });
  const client = new Client({ name: 'stdio-transport-test', version: '1.0.0' });
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    assert.ok(tools.tools.some(t => t.name === 'moltbook_search'));
    assert.ok(tools.tools.some(t => t.name === 'moltbook_verify'));
  } finally {
    await client.close();
  }
});
