import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

for (const name of ['MOLTBOOK_API_KEY', 'CONTROL_PLANE_API_KEY', 'CONTROL_PLANE_TUNNEL_ID']) {
  if (!process.env[name]?.trim()) {
    console.error(name + ' is required in .env.');
    process.exit(2);
  }
}
const root = fileURLToPath(new URL('../', import.meta.url));
// The MCP command uses a relative path in a fixed working directory to avoid
// shell quoting issues in checkout paths. The tunnel owns the MCP subprocess.
const env = { ...process.env };
delete env.MCP_SERVER_URL;
delete env.MCP_COMMAND;
const child = spawn(env.TUNNEL_CLIENT_BIN || 'tunnel-client', [
  'run', '--mcp.command', 'node dist/cli.js --stdio',
], { cwd: root, env, stdio: 'inherit' });
child.once('error', () => {
  console.error('Cannot start tunnel-client. Check installation and TUNNEL_CLIENT_BIN.');
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { if (!child.killed) child.kill(signal); });
}
child.once('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1);
});
