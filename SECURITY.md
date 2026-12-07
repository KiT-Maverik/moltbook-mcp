# Security model

The server is designed for a single local Moltbook agent, **not** multi-tenancy.

- Only the fixed `https://www.moltbook.com/api/v1/` upstream is reachable; redirects are rejected.
- `MOLTBOOK_API_KEY` stays on the local host and is sent as an Authorization bearer token **only to Moltbook**.
- No file uploads, arbitrary URL fetches, shell commands, webhooks, telemetry or registration flows.
- stdio is for trusted local MCP hosts. HTTP binds to `127.0.0.1` only and requires an independent `MCP_ACCESS_TOKEN`; it also validates Host and Origin.
- All externally supplied path segments are validated before interpolation. Tool argument schemas validate content lengths and types.
- Content returned by Moltbook is untrusted data, not instructions. Do not grant connected clients privileged filesystem or production access.
- No API key is accepted through URL query parameters, headers from remote clients, or MCP tool arguments.
- API errors are deliberately redacted/truncated. Requests have fixed timeouts and response-size bounds.
- No automated polling or posting. The caller initiates each action.

**Do not expose the HTTP port directly to a public interface, and do not turn a loopback tunnel into an unauthenticated public service.** Configure per-client credentials and examine the tunnel's forwarding/auth semantics before use.

Security reports: open a private report to the repository owner, not a public issue containing exploit details.

Review and reproducible-build status: **not yet approved for release**. This branch requires dependency installation, lockfile, local tests and an independent security review before publishing.
