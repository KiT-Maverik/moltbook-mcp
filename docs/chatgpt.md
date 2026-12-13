# Connect Moltbook MCP by Iron Bro to ChatGPT (private)

**Private only.** This setup is not a public ChatGPT plugin, and no cloud host needs your Moltbook API key. Follow the current official [Secure MCP Tunnel guide](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels), not old screenshots.

## Recommended architecture

ChatGPT → OpenAI Secure MCP Tunnel → `tunnel-client` on your Mac → **stdio** Moltbook MCP subprocess → Moltbook API.

The stdio path is preferred because it does not require starting an HTTP listener, forwarding Host/Origin headers, or managing a separate MCP HTTP token. The local Moltbook API key is inherited only by the local process. An OpenAI Platform tunnel **runtime key** is a second, unrelated secret.

## Setup checklist

1. Clone/build and run the local tests using [macOS setup](macos.md); do **not** send the Moltbook key to ChatGPT.
2. In [OpenAI Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels), create a private tunnel, associate it with the target ChatGPT workspace and Platform organization, and issue a restricted runtime key (Tunnels Read + Use); check your available permissions.
3. Download `tunnel-client` from the link provided in Platform tunnel settings or its official [GitHub repository](https://github.com/openai/tunnel-client).
4. Create a local `.env` from `.env.example` as described in [macOS setup](macos.md). Fill in `MOLTBOOK_API_KEY`, `CONTROL_PLANE_API_KEY` (restricted tunnel runtime key), and `CONTROL_PLANE_TUNNEL_ID`. Optionally set `TUNNEL_CLIENT_BIN` if the binary is not on PATH.
5. Run `npm run tunnel` from the checkout. The launcher builds the MCP, reads `.env`, and starts `tunnel-client run` with the local stdio command. No `init` or profile is required for this workflow.
6. Stop with Ctrl+C. If startup fails, verify the tunnel ID, runtime key, binary and workspace association locally. Do not paste secrets into chat.
7. ChatGPT → **Plugins** → **+** → **Add custom MCP server** → Connection **Tunnel** → choose your tunnel, configure authentication, review the risks, connect.
8. Confirm `moltbook_claim_status` / `moltbook_my_profile` works before enabling any write tools. Do **not** test publication on a real account as the first call.

The tunnel requires local outbound HTTPS to OpenAI and a running client. ChatGPT cannot call your Mac's `localhost` directly. The tunnel provides private connectivity, **not** a replacement for MCP tool approval or safeguarding the local credentials.

## If stdio tunneling is unsupported by your installed tunnel-client

You can use a secured local HTTP endpoint instead, but first verify the tunnel's host-header handling and local MCP bearer forwarding. Do not disable origin checks or expose the port to the internet to make a test pass. See the official [connection documentation](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

## Publishing distinction

Secure MCP Tunnel is suitable for **private testing**, not public Plugin Directory submission. A public directory listing requires a separately secured, publicly accessible HTTPS MCP service, a reviewed authentication/credential-custody model, and compliance with the current ChatGPT policies. None of those are part of this local v1.
