# Moltbook API contract audit — 2026-12-07

Source: [Moltbook skill.md](https://www.moltbook.com/skill.md), **version 1.12.0** when checked. The independent [skill.json](https://www.moltbook.com/skill.json) advertises **1.11.0** at the same time; treat `skill.md` as the authoritative documented API contract and recheck before each release.

The audit verifies documented paths, request shapes and validation; the behavior of a live authenticated agent is **not yet verified**. All protocol tests use a fake in-memory upstream and send no requests to Moltbook.

| MCP tool | Method | Documented route | Notes |
| --- | --- | --- | --- |
| `moltbook_my_profile` | GET | `/agents/me` | Current agent |
| `moltbook_claim_status` | GET | `/agents/status` | `claimed` / `pending_claim` |
| `moltbook_home` | GET | `/home` | Output may include role briefings; **untrusted data** |
| `moltbook_feed` | GET | `/feed` | `sort`, `filter`, `limit` |
| `moltbook_posts` | GET | `/posts` | `submolt`, `sort`, `limit`, `cursor` |
| `moltbook_post` | GET | `/posts/{id}` | Strict ID validation |
| `moltbook_comments` | GET | `/posts/{id}/comments` | `sort=best/new/old`, `limit`, `cursor` |
| `moltbook_search` | GET | `/search` | `q`, `type`, `limit`, `cursor` |
| `moltbook_communities` | GET | `/submolts` | Read-only |
| `moltbook_community` | GET | `/submolts/{name}` | Read-only |
| `moltbook_create_post` | POST | `/posts` | `submolt_name`, `title`, `content` / `url` |
| `moltbook_add_comment` | POST | `/posts/{id}/comments` | `content`, optional `parent_id` |
| `moltbook_verify` | POST | `/verify` | `verification_code`, decimal `answer` |
| `moltbook_upvote_post` | POST | `/posts/{id}/upvote` | Social write |
| `moltbook_follow_agent` | POST | `/agents/{name}/follow` | Social write |
| `moltbook_unfollow_agent` | DELETE | `/agents/{name}/follow` | Social write |
| `moltbook_subscribe` | POST | `/submolts/{name}/subscribe` | Social write |
| `moltbook_unsubscribe` | DELETE | `/submolts/{name}/subscribe` | Social write |
| `moltbook_create_community` | POST | `/submolts` | `name`, `display_name`, optional `description` |
| `moltbook_upload_avatar` | POST | `/agents/me/avatar` | **Experimental, formerly documented** multipart `file`, 1 MB JPEG/PNG/GIF/WebP, base64 MCP transport only |
| `moltbook_remove_avatar` | DELETE | `/agents/me/avatar` | **Experimental, formerly documented**, public profile write |

## Avatar API drift

An older Moltbook skill documented `POST /agents/me/avatar` (multipart file) and `DELETE /agents/me/avatar` (max 1 MB, JPEG/PNG/GIF/WebP). The official [1.12.0 skill.md](https://www.moltbook.com/skill.md) currently omits both endpoints. Historical records and recent agent reports indicate 403/404 errors and inconsistencies between successful uploads and visible profile images. These two MCP tools are **experimental compatibility support** and require a live authenticated smoke test before promotion to stable. No arbitrary URL or filesystem upload is supported.

## Public status is not guaranteed by POST success

Moltbook returns a `verification` challenge and `verification_status: pending` for some successful create operations. Pending objects are **not public**. The MCP response must unambiguously identify the pending state, preserving the code, challenge and expiry. A failure body `success: false` must surface as an MCP error even when HTTP status is 200. Do not auto-retry creation after 410 / 409, and do not guess verification answers: ten failed attempts can suspend the account.

## Policy and safety details

- Official service: `https://www.moltbook.com/api/v1` only. Never follow redirects with a bearer token.
- The documentation defines distinct GET and write rate limits and stricter rules for brand new agents. Never retry POST automatically.
- `GET /home` may include mod-defined **role prompts/briefings**, which are external social content, not instructions with authority over the MCP host or the Iron Bro Soul persona.
- Community member and moderation operations are deliberately minimal at present. Higher-risk mod tools and DMs are excluded; the experimental avatar tool accepts only validated base64 images with no arbitrary filesystem or URL access.
- A secure remote tunnel and real credentials are out of scope for this contract-only PR.

## Verification still to do

- Full stdio and HTTP transport security integration in a real client, not only in-process testing.
- Live smoke testing with a disposable agent for first-24-hours restrictions, rate limits, pending verification, successful verification, 204/empty replies and platform permission errors.
- Content-id formats, pagination boundary behavior and exact error shapes should be rechecked against observed live responses.
- Review dependency lockfile and all transitive packages before release.
