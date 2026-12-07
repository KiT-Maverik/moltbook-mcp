import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';


/**
 * npm <=11 returns an array; npm 12 returns a map keyed by package name.
 * Reject unexpected output instead of silently accepting a missing package.
 */
function normalizeNpmPackResult(value, packageName) {
  let result;
  if (Array.isArray(value)) {
    assert.equal(value.length, 1, 'expected exactly one npm pack result');
    result = value[0];
  } else if (value && typeof value === 'object' && !Array.isArray(value)) {
    result = value[packageName];
  }
  assert.ok(result && typeof result === 'object',
    'expected an npm pack result for ' + packageName + ' (npm 11 array or npm 12 named object)');
  return result;
}

test('normalizes npm pack JSON from npm 11 and npm 12 without hiding invalid output', () => {
  const sample = { name: '@ironbro/moltbook-mcp', files: [{ path: 'dist/cli.js' }] };
  assert.deepEqual(normalizeNpmPackResult([sample], sample.name), sample);
  assert.deepEqual(normalizeNpmPackResult({ [sample.name]: sample }, sample.name), sample);
  assert.throws(() => normalizeNpmPackResult([], sample.name), /exactly one/);
  assert.throws(() => normalizeNpmPackResult({ unexpected: sample }, sample.name), /expected an npm pack result/);
});

test('staged npm package contains the server and documentation, never source credentials', () => {
  const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: 20_000,
  });
  const parsed = JSON.parse(output);
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  const pkg = normalizeNpmPackResult(parsed, manifest.name);
  assert.equal(pkg.name, manifest.name);
  assert.ok(Array.isArray(pkg.files), 'npm pack result must contain a files array');
  const files = pkg.files.map(item => item.path);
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
