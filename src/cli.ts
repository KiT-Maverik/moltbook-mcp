#!/usr/bin/env node
import { createServer } from 'node:http';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { localhostHostValidation, localhostOriginValidation } from '@modelcontextprotocol/node';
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
  const validHost = localhostHostValidation();
  const validOrigin = localhostOriginValidation();

  // Local HTTP is single-tenant; reject oversized, unframed and excessive requests.
  const MAX_REQUEST_BYTES = 1_500_000; // Bounded base64 avatar payload, including JSON-RPC envelope.
  const MAX_ORDINARY_REQUEST_BYTES = 256 * 1024;
  const MAX_CONCURRENT = 8;
  const MAX_REQUESTS_PER_MINUTE = 100;
  let inFlight = 0;
  let requestTimes: number[] = [];

  const httpServer = createServer({ maxHeaderSize: 8192 }, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!validHost(req, res) || !validOrigin(req, res)) return;
    if (req.url !== '/mcp') {
      res.writeHead(404).end('Not found');
      return;
    }
    if (!authorized(req.headers.authorization, token)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end('Method not allowed');
      return;
    }

    // Buffer bounded requests: JSON-RPC clients may use chunked Transfer-Encoding.
    const length = req.headers['content-length'];
    if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > MAX_REQUEST_BYTES)) {
      res.writeHead(413).end('Request too large');
      return;
    }
    const type = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
    if (type !== 'application/json') {
      res.writeHead(415).end('JSON required');
      return;
    }
    const now = Date.now();
    requestTimes = requestTimes.filter(time => time > now - 60_000);
    if (requestTimes.length >= MAX_REQUESTS_PER_MINUTE || inFlight >= MAX_CONCURRENT) {
      res.writeHead(429, { 'Retry-After': '30' }).end('Local MCP capacity exceeded');
      return;
    }
    requestTimes.push(now);
    inFlight++;
    let finished = false;
    const release = () => {
      if (!finished) { finished = true; inFlight--; }
    };
    res.once('finish', release);
    res.once('close', release);
    void (async () => {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        const bytes = Buffer.from(chunk);
        size += bytes.byteLength;
        if (size > MAX_REQUEST_BYTES) {
          res.writeHead(413).end('Request too large');
          return;
        }
        chunks.push(bytes);
      }
      const requestBody = Buffer.concat(chunks);
      if (size > MAX_ORDINARY_REQUEST_BYTES) {
        // Larger requests are permitted only for the explicitly validated avatar tool.
        let avatarCall = false;
        try {
          const json = JSON.parse(requestBody.toString('utf8'));
          avatarCall = json?.method === 'tools/call' && json?.params?.name === 'moltbook_upload_avatar';
        } catch { /* Invalid JSON cannot use the avatar exception. */ }
        if (!avatarCall) {
          res.writeHead(413).end('Request too large');
          return;
        }
      }
      const headers = new Headers({
        'Content-Type': 'application/json',
        ...(req.headers.accept ? { Accept: req.headers.accept } : {}),
        ...(req.headers['mcp-session-id'] ? { 'Mcp-Session-Id': String(req.headers['mcp-session-id']) } : {}),
        ...(req.headers['mcp-protocol-version'] ? { 'MCP-Protocol-Version': String(req.headers['mcp-protocol-version']) } : {}),
      });
      const mcpRequest = new Request(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST', headers, body: requestBody,
      });
      const mcpResponse = await handler.fetch(mcpRequest);
      const data = Buffer.from(await mcpResponse.arrayBuffer());
      if (data.byteLength > 1024 * 1024) {
        res.writeHead(502).end('MCP response exceeded local size limit');
        return;
      }
      const outgoing: Record<string, string> = {
        'Content-Type': mcpResponse.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store',
      };
      const sessionId = mcpResponse.headers.get('mcp-session-id');
      if (sessionId) outgoing['Mcp-Session-Id'] = sessionId;
      res.writeHead(mcpResponse.status, outgoing).end(data);
    })().catch(() => {
      if (!res.headersSent) res.writeHead(500).end('MCP processing failed');
      else res.destroy();
    });
  });
  httpServer.requestTimeout = 20_000;
  httpServer.headersTimeout = 10_000;
  httpServer.keepAliveTimeout = 5_000;
  httpServer.maxRequestsPerSocket = 100;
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
