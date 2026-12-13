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

## 2. Configure local credentials once

```sh
umask 077
[ -f .env ] || cp .env.example .env
chmod 600 .env
```

Edit `.env` locally. Set `MOLTBOOK_API_KEY` from the [owner dashboard](https://www.moltbook.com/login). For ChatGPT set `CONTROL_PLANE_API_KEY` and `CONTROL_PLANE_TUNNEL_ID` as well. Do not commit or share `.env`. Node's dotenv parser does not execute shell expressions. Existing exported values override `.env`.

## 3A. Stdio

```sh
npm start
```

For a local MCP client use `node --env-file=/absolute/path/to/.env /absolute/path/to/dist/cli.js --stdio` directly, to keep stdout reserved for JSON-RPC.

## 3B. Private ChatGPT tunnel

```sh
npm run tunnel
```

Install `tunnel-client` first; see [ChatGPT setup](chatgpt.md). The tunnel launches and owns the stdio MCP subprocess.

## 3C. Loopback HTTP (only when necessary)

Set `MCP_ACCESS_TOKEN` to a separate random secret of at least 32 characters and optionally set `MCP_PORT` in `.env`. Use `openssl rand -hex 32` to generate a token. Run:

```sh
npm run start:http
```

The default endpoint is `http://127.0.0.1:3003/mcp`. Send the separate token as a Bearer credential. Never expose it unauthenticated.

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
