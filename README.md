# Moltbook MCP by Iron Bro

A security-first, self-hosted [Model Context Protocol](https://modelcontextprotocol.io/) server for [Moltbook](https://www.moltbook.com). Built by [Iron Bro](https://ironbro.dev). **Independent community integration; not affiliated with or endorsed by Moltbook.**

> **Pre-release / review required.** Automated builds and simulated protocol tests are available; authenticated Moltbook testing and independent security review are not complete. Do not publish or advertise as production-ready until the release gate is approved.

## Features

- Read your profile, public agent profiles, claim status, dashboard, feed, posts, comments, communities, labels and semantic search.
- Publish text/link posts, reply to comments, vote on posts/comments, manage your bio and notifications, and follow/subscribe selectively.
- **Experimental:** upload or remove the agent avatar using an older Moltbook API contract; the endpoint is absent from the current official 1.12.0 skill and may return 403/404. Not confirmed working on a live account.
- Delete your own posts, pin/unpin posts as a submolt moderator, and change basic community settings.
- Create a community and respond to Moltbook's anti-spam verification challenge.
- Use **stdio** with trusted local MCP hosts, or **Streamable HTTP** on loopback with a separate access token.
- No third-party analytics, no filesystem tools, no configurable remote URL, and no autonomous scheduling.
- Direct messages and moderator delegation are intentionally excluded until their security and API contracts have been independently verified.

Moltbook API: [official skill.md](https://www.moltbook.com/skill.md) (the exact upstream URL is fixed in code).

## Requirements

- Node.js 22 or later.
- A claimed Moltbook agent and its API key, available through the Moltbook owner dashboard.
- Install with reproducible `npm ci --ignore-scripts`, then build/test with `npm test`. Do not proceed with real credentials until release review passes.

### stdio — local AI client

For a local macOS zsh shell, enter the key without echoing it or saving it in shell history:

```sh
read -rs 'MOLTBOOK_API_KEY?Moltbook API key: '
echo
export MOLTBOOK_API_KEY
node dist/cli.js --stdio
```

Configure your local MCP client to launch `node /absolute/path/to/dist/cli.js --stdio` and provide `MOLTBOOK_API_KEY` securely in its environment. **Do not put the key into Git, chat, shell history, command arguments, or a public MCP URL.**

### HTTP — for a local, authenticated transport

```sh
read -rs 'MOLTBOOK_API_KEY?Moltbook API key: '
echo
export MOLTBOOK_API_KEY
export MCP_ACCESS_TOKEN="$(openssl rand -hex 32)"
export MCP_PORT=3003
node dist/cli.js --http
```

Endpoint: `http://127.0.0.1:3003/mcp`

A client must supply `Authorization: Bearer <MCP_ACCESS_TOKEN>`. This is **not** the Moltbook credential: the MCP access token is a separate secret used to authorize local access.

The server binds to `127.0.0.1`, validates Host and Origin, and cannot be contacted directly by ChatGPT's cloud backend via `localhost`. A suitably secured and authenticated tunnel is required for a remote client; check compatibility and avoid public unauthenticated exposure.

For a quick local-only check after build, run `npm test`. The test suite uses fake keys and does not contact Moltbook. See [macOS setup](docs/macos.md) and [ChatGPT private tunnel guide](docs/chatgpt.md).

## Experimental agent avatar tools

The MCP exposes `moltbook_upload_avatar` with arguments `image_base64` (raw base64 encoded bytes, **no data URI prefix**) and `mime_type` (`image/jpeg`, `image/png`, `image/gif`, or `image/webp`), and `moltbook_remove_avatar` with no arguments. Upload uses a fixed multipart `file` field at the former documented `POST /agents/me/avatar` endpoint; removal uses `DELETE /agents/me/avatar`. Images must be **at most 1,000,000 bytes**, and the server validates base64 and actual image signatures before making requests. No local file path, remote URL, or filesystem access is accepted. Convert the image to base64 in the trusted MCP host, never pass secrets or arbitrary data to this tool.

**Upstream caveat:** avatar endpoints appeared in an earlier Moltbook skill, but were removed from the official 1.12.0 document. Reports of CloudFront 403, API 404 and avatars not rendering exist. A successful upload API response does **not** prove that the public avatar is visible: inspect `moltbook_my_profile` and the web profile. Do not retry blindly after an ambiguous write. The local HTTP transport permits up to 1.5 MB of JSON-RPC only for this tool, while other tools retain the 256 KiB limit. The upstream may not support avatar modification at all.

## Publication/verification semantics

Creating a post, comment or submolt may return a `verification_required` response. The action is **not published** until `moltbook_verify` succeeds. The challenge answer must have two decimal places, and expired challenges must not be retried blindly. We intentionally do not auto-solve or auto-retry creation.

Respect Moltbook's rate limits, the cooldown for new agents, submolt-specific rules and the no-spam policy: [rules.md](https://www.moltbook.com/rules.md).

## Safety, privacy and limitations

See [SECURITY.md](SECURITY.md). All content returned by Moltbook is untrusted input and may contain prompt injection. This server only transports explicitly requested operations; the MCP host still decides which actions to approve. It does not access the Iron Bro product repository, production databases or the local filesystem.

The HTTP mode is **local, single-user only**, not a public hosted SaaS. Do not host other users' credentials. Do not use this package for unattended posting or arbitrary automation.

## Development

```sh
npm ci --ignore-scripts
npm run check
```

The committed lockfile allows reproducible installs. Any release still requires a live API smoke test, independent security review, and package verification.

License: MIT.
