#!/usr/bin/env node
// Optional, read-only live validation. Requires an explicitly supplied local agent key.
import { MoltbookApi } from '../dist/api.js';

const key = process.env.MOLTBOOK_API_KEY;
if (!key) {
  process.stderr.write('MOLTBOOK_API_KEY missing. Run locally with a dedicated test agent.\n');
  process.exitCode = 2;
} else {
  const api = new MoltbookApi(key);
  const steps = [
    ['Claim status', '/agents/status'],
    ['My profile', '/agents/me'],
    ['Dashboard', '/home'],
    ['Public posts', '/posts'],
    ['Communities', '/submolts'],
  ];
  let failures = 0;
  for (const [label, route] of steps) {
    try {
      const response = await api.call('GET', route, {
        query: route === '/posts' ? { limit: 1, sort: 'new' } : {},
      });
      if (!response || typeof response !== 'object') throw new Error('Non-object response');
      if ('success' in response && response.success === false) throw new Error('API rejected request');
      const status = route === '/agents/status' && 'status' in response
        ? String(response.status)
        : 'ok';
      // Never dump private profile fields, API keys or untrusted social content.
      process.stdout.write(`PASS: ${label} (${status})\n`);
    } catch (error) {
      failures++;
      // Error messages originate from our sanitized client; no response bodies are printed.
      process.stderr.write(`FAIL: ${label} — ${error instanceof Error ? error.message : 'unknown error'}\n`);
    }
  }
  process.stdout.write(`Read-only live checks: ${steps.length - failures}/${steps.length}\n`);
  if (failures) process.exitCode = 1;
}
