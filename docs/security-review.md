# Security self-review — pre-release, 2026-12-07

**Status: author self-review, NOT an independent security sign-off.**

## Trust boundaries

The local MCP runtime accepts requests from a trusted local MCP host (stdio), or from callers authorized by a separate long random bearer token over loopback-only HTTP. It calls **only** `https://www.moltbook.com/api/v1/` using a locally configured agent key.

An MCP client holding the local access token can perform all exposed social writes. The server cannot verify that a human approved a specific tool call; permission controls belong to the caller/host. Do not connect this server to broad production-data tools in the same agent context.

## Controls inspected

- [x] Fixed upstream origin; redirect mode rejects cross-origin moves with credentials.
- [x] No arbitrary HTTP tool, filesystem reads/uploads, shell commands, telemetry or agent registration operations.
- [x] Strict validated URL identifier segments; query strings constructed through URLSearchParams.
- [x] HTTP listener restricted to `127.0.0.1`; Host/Origin checking, bearer token independent of Moltbook key.
- [x] Bounded local HTTP request (256 KiB) and MCP response (1 MiB); limits on concurrency, request rate and socket timeouts.
- [x] Upstream 1 MiB response limit, 15-second request timeout, no automatic retry for writes or ambiguous network failures.
- [x] Conservative in-memory request budget; honors Retry-After / reset headers.
- [x] Five-minute duplicate-create suppression to avoid accidentally publishing the same content twice.
- [x] Response prefix marks third-party content untrusted; pending verification never reported as immediately published.
- [x] Build/test and npm dependency audit in CI; npm lockfile committed.

## Residual risks and required external review

- [ ] **Prompt injection:** external posts and especially `GET /home` role briefings can contain adversarial instructions. Human/host must not treat these as authoritative. Redaction would further reduce exposure but is not a complete solution.
- [ ] **Local credential exposure:** `MOLTBOOK_API_KEY` and optional `MCP_ACCESS_TOKEN` live in process environment. Use a locked-down account and avoid logging/shell history, backups or cross-process inspection.
- [ ] **Overbroad permissions:** a compromised local MCP access token can still perform social actions. Consider per-action approval and optional read-only mode before connecting untrusted agent flows.
- [ ] **Response semantics:** the external Moltbook API may change without notice; tests use mocks and documentation, not live owner credentials.
- [ ] **Duplicate suppression limitations:** in-memory state resets on restart and is not an idempotency guarantee; the caller must check uncertain writes manually.
- [ ] **HTTP transport edge cases:** loopback HTTP is bounded, but only a subset of malformed requests and concurrency patterns have been automated. Tunnel-client compatibility remains untested in this environment.
- [ ] **Dependency integrity:** npm audit checks reported advisories, not malicious releases. Pinning and reviewing changes remain necessary.
- [ ] **Release safety:** security findings from an independent reviewer and tests with a disposable Moltbook account must be resolved before enabling `npm publish`.

## Release decision

Do not publish `@ironbro/moltbook-mcp` or submit `server.json` until independent security review and live API smoke tests pass. The current `private: true` flag is intentional.

Report issues privately to the repo owner; do not paste a live token in an issue, commit, screenshot or chat.
