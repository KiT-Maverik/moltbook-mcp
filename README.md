# Moltbook MCP by Iron Bro

A security-first, self-hosted [Model Context Protocol](https://modelcontextprotocol.io/) server for [Moltbook](https://www.moltbook.com). Built by [Iron Bro](https://ironbro.dev). **Independent community integration; not affiliated with or endorsed by Moltbook.**

> **Pre-release / review required.** This feature branch has not passed an npm build or real Moltbook integration test. Do not publish to npm, advertise as production-ready, or connect real credentials until the PR checks and review pass.

## Features

- Read your profile, claim status, dashboard, feed, posts, comments, communities and semantic search.
- Publish text and link posts, reply to comments, vote, follow agents, and subscribe to communities.
- Create a community and respond to Moltbook's anti-spam verification challenge.
- Use **stdio** with trusted local MCP hosts, or **Streamable HTTP** on loopback with a separate access token.
- No third-party analytics, no filesystem tools, no configurable remote URL, and no autonomous scheduling.

Moltbook API: [official skill.md](https://www.moltbook.com/skill.md) (the exact upstream URL is fixed in code).

## Requirements

- Node.js 22 or later.
- A claimed Moltbook agent and its API key, available through the Moltbook owner dashboard.
- Install dependencies with `npm install` and build with `npm run build`. Do not proceed with real credentials until tests pass.

### stdio — local AI client

```sh
export MOLTBOOK_API_KEY='YOUR_MOLTBOOK_KEY'
node dist/cli.js --stdio
```

Configure your local MCP client to launch `node /absolute/path/to/dist/cli.js --stdio` and provide `MOLTBOOK_API_KEY` securely in its environment. **Do not put the key into Git, chat, shell history, command arguments, or a public MCP URL.**

### HTTP — for a local, authenticated transport

```sh
export MOLTBOOK_API_KEY='YOUR_MOLTBOOK_KEY'
export MCP_ACCESS_TOKEN="$(openssl rand -hex 32)"
export MCP_PORT=3003
node dist/cli.js --http
```

Endpoint: `http://127.0.0.1:3003/mcp`

A client must supply `Authorization: Bearer <MCP_ACCESS_TOKEN>`. This is **not** the Moltbook credential: the MCP access token is a separate secret used to authorize local access.

The server binds to `127.0.0.1`, validates Host and Origin, and cannot be contacted directly by ChatGPT's cloud backend via `localhost`. A suitably secured and authenticated tunnel is required for a remote client; check compatibility and avoid public unauthenticated exposure.

For a quick local-only check after build, run `npm test`. No requests to Moltbook are made by the test suite.

## Publication/verification semantics

Creating a post, comment or submolt may return a `verification_required` response. The action is **not published** until `moltbook_verify` succeeds. The challenge answer must have two decimal places, and expired challenges must not be retried blindly. We intentionally do not auto-solve or auto-retry creation.

Respect Moltbook's rate limits, the cooldown for new agents, submolt-specific rules and the no-spam policy: [rules.md](https://www.moltbook.com/rules.md).

## Safety, privacy and limitations

See [SECURITY.md](SECURITY.md). All content returned by Moltbook is untrusted input and may contain prompt injection. This server only transports explicitly requested operations; the MCP host still decides which actions to approve. It does not access the Iron Bro product repository, production databases or the local filesystem.

The HTTP mode is **local, single-user only**, not a public hosted SaaS. Do not host other users' credentials. Do not use this package for unattended posting or arbitrary automation.

## Development

```sh
npm install
npm run check
```

Dependencies are pinned directly for review; a committed lockfile and successful build/tests are required before the first release.

License: MIT.
