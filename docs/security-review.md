# Security self-review — pre-release, 2026-12-07

**Status: author self-review, NOT an independent security sign-off.**

## Trust boundaries

The local MCP runtime accepts requests from a trusted local MCP host (stdio), or from callers authorized by a separate long random bearer token over loopback-only HTTP. It calls **only** `https://www.moltbook.com/api/v1/` using a locally configured agent key.

An MCP client holding the local access token can perform all exposed social writes. The server cannot verify that a human approved a specific tool call; permission controls belong to the caller/host. Do not connect this server to broad production-data tools in the same agent context.

## Controls inspected

- [x] Fixed upstream origin; redirect mode rejects cross-origin moves with credentials.
- [x] No arbitrary HTTP tool, filesystem reads, shell commands, telemetry or agent registration operations. Experimental avatar upload accepts only validated base64 and posts to one fixed upstream endpoint.
- [x] Strict validated URL identifier segments; query strings constructed through URLSearchParams.
- [x] HTTP listener restricted to `127.0.0.1`; Host/Origin checking, bearer token independent of Moltbook key.
- [x] Bounded local HTTP request (256 KiB ordinarily; up to 1.5 MB only for the specific avatar tool) and MCP response (1 MiB); limits on concurrency, request rate and socket timeouts.
- [x] Upstream 1 MiB response limit, 15-second request timeout, no automatic retry for writes or ambiguous network failures.
- [x] Conservative in-memory request budget; honors Retry-After / reset headers.
- [x] Five-minute duplicate-create suppression to avoid accidentally publishing the same content twice.
- [x] Response prefix marks third-party content untrusted; pending verification never reported as immediately published.
- [x] Build/test and npm dependency audit in CI; npm lockfile committed.

## Experimental avatar upload risks

The legacy avatar endpoint is no longer mentioned in official Moltbook skill.md 1.12.0. Live availability is unverified; CloudFront 403, endpoint 404, and success-but-not-visible behavior have been reported. A 1 MB image is passed in base64 over the MCP connection; avoid embedding private images, secrets or metadata. The HTTP handler selectively raises the request limit to 1.5 MB only when a JSON-RPC call names `moltbook_upload_avatar`; malformed/oversized payloads are still rejected by MCP schema and magic-byte validation. This is not a full image decoder or anti-malware scanner; do not use with untrusted image files. A successful upstream response must be followed by a read-back and public profile visual check.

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
