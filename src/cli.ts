#!/usr/bin/env node
import { createServer } from 'node:http';
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { toNodeHandler, localhostHostValidation, localhostOriginValidation } from '@modelcontextprotocol/node';
import { authorized } from './auth.js';
import { MoltbookApi } from './api.js';
import { createMoltbookServer } from './server.js';

const args = process.argv.slice(2);
if (args.some(a => a !== '--http' && a !== '--stdio') || (args.includes('--http') && args.includes('--stdio'))) {
  process.stderr.write('Usage: moltbook-mcp [--stdio | --http]\n');
  process.exit(2);
}

const key = process.env.MOLTBOOK_API_KEY;
if (!key) {
  process.stderr.write('MOLTBOOK_API_KEY is required (store it outside the repository).\n');
  process.exit(2);
}
const api = new MoltbookApi(key);

if (args.includes('--http')) {
  const token = process.env.MCP_ACCESS_TOKEN ?? '';
  if (token.length < 32) {
    process.stderr.write('HTTP mode requires a separate MCP_ACCESS_TOKEN of >=32 characters.\n');
    process.exit(2);
  }
  const rawPort = process.env.MCP_PORT ?? '3003';
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isSafeInteger(port) || port < 1024 || port > 65535) {
    process.stderr.write('MCP_PORT must be an integer between 1024 and 65535.\n');
    process.exit(2);
  }

  // Per-request factory: no global MCP sessions or client API-key cache.
  const handler = createMcpHandler(() => createMoltbookServer(api), { responseMode: 'json' });
  const nodeHandler = toNodeHandler(handler);
  const validHost = localhostHostValidation();
  const validOrigin = localhostOriginValidation();

  const httpServer = createServer((req, res) => {
    if (!validHost(req, res) || !validOrigin(req, res)) return;
    if (req.url !== '/mcp') {
      res.writeHead(404).end('Not found');
      return;
    }
    if (!authorized(req.headers.authorization, token)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Bearer', 'Cache-Control': 'no-store' }).end();
      return;
    }
    void nodeHandler(req, res);
  });
  httpServer.listen(port, '127.0.0.1', () => {
    process.stderr.write(`Moltbook MCP listening at http://127.0.0.1:${port}/mcp (local only)\n`);
  });
  process.on('SIGINT', () => {
    httpServer.close();
    void handler.close();
  });
} else {
  // Local host launches and owns this subprocess; never write logs to stdout.
  serveStdio(() => createMoltbookServer(api));
}
