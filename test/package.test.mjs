import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

test('staged npm package contains the server and documentation, never source credentials', () => {
  const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: 20_000,
  });
  const packages = JSON.parse(output);
  assert.equal(packages.length, 1);
  const files = packages[0].files.map(item => item.path);
  for (const needed of ['dist/cli.js', 'dist/api.js', 'dist/server.js', 'README.md', 'SECURITY.md', 'server.json', 'scripts/smoke-read.mjs']) {
    assert.ok(files.includes(needed), 'package missing ' + needed);
  }
  for (const path of files) {
    assert.doesNotMatch(path, /(?:^|\/)(?:\.env(?:\.|$)|.*(?:credential|secret|private.key|\.pem)|node_modules|test)(?:\/|$)/i);
  }
  assert.ok(files.every(path => path.length > 0));
});

test('MCP Registry metadata version/name agrees with npm package', () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  const server = JSON.parse(readFileSync('server.json', 'utf8'));
  assert.equal(manifest.private, true, 'release is intentionally blocked until explicit approval');
  assert.equal(manifest.mcpName, server.name);
  assert.equal(manifest.name, server.packages[0].identifier);
  assert.equal(manifest.version, server.version);
  assert.equal(manifest.version, server.packages[0].version);
  assert.equal(server.packages[0].transport.type, 'stdio');
  assert.equal(server.packages[0].environmentVariables[0].name, 'MOLTBOOK_API_KEY');
  assert.equal(server.packages[0].environmentVariables[0].isSecret, true);
});
