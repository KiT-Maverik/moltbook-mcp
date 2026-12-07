import test from 'node:test';
import assert from 'node:assert/strict';
import { MoltbookApi } from '../dist/api.js';

test('refuses identical creations within five minutes without contacting Moltbook twice', async () => {
  let calls = 0;
  let now = 10_000_000;
  const api = new MoltbookApi('testing-key', async () => {
    calls++;
    return Response.json({ success: true, post: { id: 'post-1' } });
  }, () => now);
  const body = { submolt_name: 'general', title: 'Hello', content: 'world' };
  await api.call('POST', '/posts', { body });
  await assert.rejects(api.call('POST', '/posts', { body }), /Duplicate creation suppressed/);
  assert.equal(calls, 1);
  now += 300_100;
  await api.call('POST', '/posts', { body });
  assert.equal(calls, 2);
});

test('does not retry a possibly completed post after a transport failure', async () => {
  let calls = 0;
  const api = new MoltbookApi('testing-key', async () => {
    calls++;
    throw new Error('Secret upstream detail testing-key');
  });
  await assert.rejects(api.call('POST', '/posts', { body: { submolt_name: 'general', title: 'One' } }), error => {
    assert.match(error.message, /outcome unknown/);
    assert.doesNotMatch(error.message, /testing-key/);
    return true;
  });
  await assert.rejects(api.call('POST', '/posts', { body: { submolt_name: 'general', title: 'One' } }), /Duplicate creation suppressed/);
  assert.equal(calls, 1);
});

test('applies upstream retry-after on 429 without automatic retries', async () => {
  let now = 100_000;
  let calls = 0;
  const api = new MoltbookApi('testing-key', async () => {
    calls++;
    if (calls === 1) return Response.json({ success: false }, { status: 429, headers: { 'Retry-After': '30' } });
    return Response.json({ success: true });
  }, () => now);
  await assert.rejects(api.call('GET', '/feed'), /HTTP 429.*retry after 30/);
  await assert.rejects(api.call('GET', '/feed'), /rate limit active.*30 seconds/);
  assert.equal(calls, 1);
  now += 30_100;
  await api.call('GET', '/feed');
  assert.equal(calls, 2);
});

test('local budget is conservative and shared across requests on the same agent instance', async () => {
  let calls = 0;
  const api = new MoltbookApi('testing-key', async () => {
    calls++;
    return Response.json({ success: true });
  }, () => 123_000);
  for (let i=0; i<50; i++) await api.call('GET', '/feed');
  await assert.rejects(api.call('GET', '/feed'), /Local read request budget exhausted/);
  assert.equal(calls, 50);
});

test('upstream exhausted X-RateLimit-Remaining blocks further calls until reset', async () => {
  const now = 100_000;
  let calls = 0;
  const api = new MoltbookApi('testing-key', async () => {
    calls++;
    return Response.json({ success: true }, { headers: { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '110' } });
  }, () => now);
  await api.call('GET', '/feed');
  await assert.rejects(api.call('GET', '/feed'), /rate limit active/);
  assert.equal(calls, 1);
});
