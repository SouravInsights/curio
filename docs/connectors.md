# Connectors

How Curio plugs into other agents, and the two auth models behind it. Read this
with [`docs/harness.md`](harness.md), which covers the tools themselves.

## Two models

| Surface | Auth | Why |
| :--- | :--- | :--- |
| Local agents: Claude Code, Codex, Cursor, Cline, Claude Desktop, pi | Bearer API key | No browser, no callback. The key is pasted once into a config file. |
| Web apps: Claude web, ChatGPT | OAuth 2.1 | One-click from a directory. The user signs in, consents, done. No key to copy. |

The tools are identical. Only who proves identity differs.

## Web: OAuth 2.1 for MCP

Three roles. Curio plays two of them.

```mermaid
flowchart LR
    C["Claude / ChatGPT (client)"]
    AS["heycurio.app<br/>authorization server<br/>better-auth mcp()"]
    RS["mcp.heycurio.app<br/>resource server<br/>the API"]
    C -->|"authorize, token"| AS
    AS -->|"code, then access token"| C
    C -->|"POST /claude (Bearer)"| RS
    RS -->|"same tools"| C
```

The authorization server is the web origin on purpose: the session cookie lives
there, so the login and consent pages can read it. The API is the resource
server, on the `mcp` host.

### One resource per client

In OAuth the resource is the full URL a token is bound to (RFC 8707). Each
client gets its own, which is the only reason `mcp.heycurio.app/claude` exists.

| Client | Resource | Route |
| :--- | :--- | :--- |
| Claude | `https://mcp.heycurio.app/claude` | `POST /claude` |
| ChatGPT | `https://mcp.heycurio.app/chatgpt` | `POST /chatgpt` |
| Anything else | `https://mcp.heycurio.app/mcp` | `POST /mcp` |

The missing-token response is what starts the flow:

```
HTTP/2 401
www-authenticate: Bearer error="invalid_token",
  resource_metadata="https://mcp.heycurio.app/.well-known/oauth-protected-resource/claude"
```

### Flow

```mermaid
sequenceDiagram
    participant C as Claude web
    participant M as mcp.heycurio.app
    participant W as heycurio.app
    C->>M: POST /claude (no token)
    M-->>C: 401 + resource_metadata
    C->>M: GET /.well-known/oauth-protected-resource/claude
    M-->>C: authorization_servers: ["https://heycurio.app"]
    C->>W: GET /.well-known/oauth-authorization-server
    W-->>C: authorize / token / register / CIMD
    C->>W: GET /api/auth/oauth2/authorize (PKCE, resource=/claude)
    W->>W: login if needed, then consent
    W-->>C: callback ?code=...
    C->>W: POST /api/auth/oauth2/token (code + PKCE)
    W-->>C: access token (aud=/claude)
    C->>M: POST /claude (Bearer token)
    M-->>C: tools/list
```

### Registration

Claude sends `client_id=https://claude.ai/oauth/mcp-oauth-client-metadata` and
the server fetches that URL. That is a Client ID Metadata Document (CIMD).
ChatGPT may use Dynamic Client Registration instead. Support both:

- CIMD: `@better-auth/cimd`, `metadataProfile: "mcp-2026-07-28"`.
- DCR: on, and open (`allowUnauthenticatedClientRegistration`). A public MCP
  server has no initial access token to hand out, and a registered client still
  cannot get a token without the reader consenting. `application_type` is
  inferred so native clients with a loopback callback register too.

### Scopes

| Scope | Grants |
| :--- | :--- |
| `curio:read` | Search, read, list, quote. Every `GET` tool. |
| `curio:write` | Highlights, notes, connections, reading state. Every mutating tool. |
| `offline_access` | A refresh token, so the connection survives more than one chat. |

`curio:write` is a step up from `curio:read`, not a superset, so a client can
ask for read alone.

## The consent page

This is the page between "Connect" in Claude and the tools appearing. It is ours,
on `heycurio.app`, because it is the trust surface: the user is deciding what a
third party may do to their library.

What production connectors do, and what Curio will do:

- **Branded, on the app origin.** Never on the client's domain.
- **Show the client.** "Claude wants to access your Curio library."
- **Show the account.** The signed-in email, with a way to switch.
- **Translate scopes into plain lines.** "Read your saved pieces and
  highlights", "Add and edit highlights and notes". Not raw scope strings.
- **Remember the decision.** Per client and per scope. The second connect is
  silent. A client that sends `prompt=consent` forces the page again.
- **Deny is a real answer.** It returns `error=access_denied` to the client, and
  the client shows its own failure.

better-auth hands us two page URLs. The provider redirects to them with
`client_id`, `scope`, `claims`, and `code`; the page posts the result back.

| Page | URL | Back-channel |
| :--- | :--- | :--- |
| Login | `heycurio.app/login?redirect=…` | normal sign-in |
| Consent | `heycurio.app/consent` | `POST /api/auth/oauth2/consent` |

The consent page is a server component: it fetches the pending authorization,
renders it, and posts `{ accept, oauth_query }`. No client secret is involved.

## Local agents

OAuth does not fit a terminal or a desktop app: no browser, no callback. These
add the server URL and sign in with a key instead.

| Client | Install |
| :--- | :--- |
| Cursor | deeplink `cursor://anysphere.cursor-deeplink/mcp/install?...` |
| VS Code | deeplink `vscode:mcp/install?...` |
| Claude Desktop, Codex, Cline, pi | add the server URL, send the key as a bearer token |
| stdio-only clients | `npx mcp-remote https://mcp.heycurio.app/mcp` with the key |

Most local clients now also do OAuth, so the URL alone is often enough. The repo
has a `curio mcp install <client>` command that writes the config for the common
ones, but it is not published yet, so it only works from a checkout.

## Data model

The provider adds OAuth tables (client, authorization code, access token,
refresh token, consent). Schema is generated, not hand-written:

```bash
bunx @better-auth/cli generate --config packages/core/src/auth/index.ts
bun run db:generate && bun run db:migrate
```

## Directory submission

Code gets the endpoints right. Listing in the directories is account work:

- A public privacy policy and terms.
- A support URL and a developer contact.
- `https://heycurio.app/llms.txt` describing the tools.
- Claude: developer verification plus an Anthropic security scan.
- ChatGPT: Apps directory submission.

## Phases

1. Dependencies and schema. Done: better-auth `1.7.29`, zod `4`,
   `@modelcontextprotocol/server` v2, `@better-auth/mcp`, `@better-auth/cimd`;
   OAuth tables plus `jwks` (migrations `0023`, `0024`) created and applied.
2. Auth config. Done: `jwt({ disableSettingJwtHeader: true })`, `mcp({ resource,
   loginPage, consentPage })`, `cimd(...)`, `disabledPaths: ["/token"]`.
3. Resource server. Done: `POST /` and `/mcp` on the API behind
   `requireMcpAuth`, plus `GET /.well-known/oauth-protected-resource`. API keys
   still work, so local agents are unchanged.
4. Login and consent pages on the web. Done.
5. `curio mcp install` and the deeplinks. Done for Claude Desktop, Cursor,
   VS Code and Cline; the one-click web CTAs fall back to the setup guide until
   the directory listings are live.
6. Directory assets and submission. Privacy, terms and `llms.txt` are public.
   Submission, and the two listing URLs in `apps/web/src/lib/connectors.ts`,
   remain.

## Open items

## Open items

- Privacy policy and support URLs are live; the directory submissions are next.
- The Resend sending domain is verified. The directory listing URLs, once
  approved, go in `apps/web/src/lib/connectors.ts` so the buttons stop falling
  back to the setup guide.
