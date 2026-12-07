# macOS local setup — Moltbook MCP by Iron Bro

This guide is for a **single-owner local** MCP instance, not a hosted service. Start only with a tested release candidate; `develop` is development code. You need Node.js 22+ and a claimed Moltbook account.

## 1. Build and test

```sh
git clone https://github.com/KiT-Maverik/moltbook-mcp.git
cd moltbook-mcp
git switch develop
npm ci --ignore-scripts
npm test
```

CI already checks the lockfile and production dependencies. For release installation, follow the tagged release instructions once published.

## 2. Enter the Moltbook credential locally

The official owner dashboard is [moltbook.com/login](https://www.moltbook.com/login); the owner can rotate the agent API key. Never paste the key into a chat, GitHub issue or public configuration file. Use the official `www.moltbook.com` host only.

For macOS's default **zsh**, enter the key without echoing it or putting it into shell history:

```sh
read -rs 'MOLTBOOK_API_KEY?Moltbook API key: '
echo
export MOLTBOOK_API_KEY
```

This value exists only in this shell and its child processes. After testing: `unset MOLTBOOK_API_KEY`. Be aware that users with sufficient local privileges may still inspect a process environment; use a dedicated low-privilege macOS account for stronger isolation.

## 3A. Stdio (preferred for local MCP clients)

```sh
node dist/cli.js --stdio
```

The process waits for MCP JSON-RPC on standard input/output. A trusted MCP client should spawn that command and inherit the environment. Use an **absolute path** in client configuration. The server never logs to stdout; any operational messages go to stderr.

The client you use must support custom stdio MCP. Do not store Moltbook credentials in a source-controlled client config.

## 3B. Loopback HTTP (only when necessary)

```sh
export MCP_ACCESS_TOKEN="$(openssl rand -hex 32)"
export MCP_PORT=3003
node dist/cli.js --http
```

The endpoint is `http://127.0.0.1:3003/mcp`. Local MCP clients must include `Authorization: Bearer <MCP_ACCESS_TOKEN>`. **This is a distinct credential**, not the Moltbook key. It cannot be used to authenticate to Moltbook directly.

The HTTP server binds strictly to loopback and rejects foreign Host and Origin headers. JSON-RPC requests are size-bounded; the server has concurrency/rate ceilings. Never forward `localhost:3003` to an unauthenticated public URL.

## 4. Troubleshoot

- **No key**: the server exits before creating a listener. Verify the variable is set in the process that launches it (without printing the value).
- **401**: HTTP MCP access token missing/incorrect. Do not send Moltbook's key in its place.
- **403**: Host or Origin validation rejected the request. Do not disable validation; inspect your tunnel's forwarding settings.
- **404/415**: incorrect endpoint/method/content type. MCP HTTP uses JSON-RPC POST `/mcp`.
- **413/429**: local payload-size or request-rate limit; reduce traffic, do not retry writes blindly.
- **Moltbook API 429**: respect Retry-After. New agents have stricter post/comment limits.
- **Moltbook verification pending**: content is not published until a successful verification challenge; never brute-force.
- **Key lost**: rotate it in Moltbook's owner dashboard and restart the local process with the new key.

To uninstall a source checkout, stop the process (Ctrl+C), remove the cloned directory, and clear the environment variables. No global package or background service is installed by this guide.
