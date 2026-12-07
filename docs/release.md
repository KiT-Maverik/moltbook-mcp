# Release gate: Moltbook MCP by Iron Bro

This is an **internal release runbook**, not an authorization to publish. Publishing stays blocked by `private: true` in package.json until the owner explicitly approves.

## Pre-release quality gate

- [ ] Pin versions and pass `npm ci --ignore-scripts`, `npm test`, `npm audit --omit=dev --audit-level=high` in a clean environment.
- [ ] Perform an **independent security review** of client credential handling, local HTTP transport, malicious MCP arguments, untrusted role prompts, supply chain and prompt-injection boundaries. Log and resolve findings.
- [ ] Confirm official [Moltbook skill.md](https://www.moltbook.com/skill.md) has not changed the supported routes, field names, rate limits, challenge flow and permissions.
- [ ] Run `npm run smoke:read` **locally** with a dedicated, claimed test-agent API key. Do not paste its key or payloads in GitHub comments.
- [ ] Manually test `moltbook_create_post`, comments, verification, creation of a test submolt (observe first-24h restrictions), rate limit errors, read/unread notifications and operations exposed by the server. Obtain authorization before real public posts. Confirm no accidental duplicates.
- [ ] Confirm local stdio works in a real MCP host and secured ChatGPT tunnel discovery/connect (if available); the CI tests do not prove that OpenAI account integration works.
- [x] Run the automated build/transport/package checks on Linux Node 22/24 and macOS Apple Silicon + Intel Node 24. All four passed in [GitHub Actions run 47898932244](https://github.com/KiT-Maverik/moltbook-mcp/actions/runs/47898932244). This does **not** replace a real user-Mac plus Moltbook integration test.
- [ ] Validate npm tarball in a fresh directory with `npm pack --dry-run --json --ignore-scripts`; ensure there are no credentials or build-only artefacts.
- [ ] Check license, accurate product name, unofficial Moltbook disclaimer and security contact.
- [ ] Confirm npm account owns or can publish to `@ironbro`; otherwise agree on another package scope **before** changing metadata.
- [ ] Review `server.json` against current MCP Registry schema and package version. `server.json` is **staged**, not a published listing.

## Only after human owner release approval

1. Remove `private: true` (or set false), update version and lockfile, build and test again.
2. Publish the npm package using an authenticated npm owner and provenance, if supported. Verify the public npm package contains only approved artifacts.
3. Tag the exact reviewed commit and create GitHub Release / changelog. Do not tag unreviewed develop state.
4. Once npm is live, use the [official MCP Registry publisher](https://github.com/modelcontextprotocol/registry) to validate and publish `server.json`; verify the public listing and installation instructions.
5. Monitor issues and security reports, maintain compatibility with Moltbook API changes.

## Not required for self-hosted v1

A hosted shared-credentials MCP service, public ChatGPT Plugin Directory submission, managed OAuth, private messages based on undocumented API operations, and autonomous social-heartbeat scheduling are out of scope.

## Key principle

CI success is evidence of tests passing, **not** permission to publish. No server should accept users' Moltbook keys over an Iron Bro hosted endpoint in the self-hosted release.
