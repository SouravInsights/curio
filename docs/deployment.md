# Deployment

The core is host-agnostic. Fly appears in exactly two places — where the process
is launched, and where model calls are pointed. Change those and Curio runs
anywhere.

```mermaid
flowchart LR
    subgraph BOX["any Linux box"]
        RT["apps/api (Fastify) + packages/core"]
    end
    RT -->|DATABASE_URL| PG[("Postgres<br/>pgvector + FTS")]
    RT -->|"direct: key + URL"| OR["OpenRouter"]
    RT -->|"Sprite: gateway URL, no key"| GW["Sprites gateway<br/>+ OpenRouter connector"]
```

## Environment

| Variable | Needed | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | always | Postgres with `pgvector` and full-text search. Neon, Fly MPG, or local. |
| `BETTER_AUTH_SECRET` | always | `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | app | The app's public base URL. |
| `OPENROUTER_API_KEY` | unless gateway | A model key. |
| `SPRITES_GATEWAY_URL` | on a Sprite | The OpenRouter connector gateway base. Replaces the key. |
| `RESEND_API_KEY` | email, unless connector | Sends the briefing. Not needed on a Sprite that routes through the Resend connector. |
| `SPRITES_EMAIL_URL` | on a Sprite | The Resend connector gateway base. Replaces the key. |
| `CURIO_FROM_EMAIL` | optional | The sender. Defaults to Resend's `onboarding@resend.dev`. |
| `CURIO_INBOX` | inbox | The agent's own address — where newsletters and forwards land. |
| `AGENTMAIL_API_KEY` | inbox, unless connector | Reads the mailbox. Not needed on a Sprite that routes through the AgentMail connector. |
| `AGENTMAIL_WEBHOOK_SECRET` | instant replies | Svix signing secret for `POST /api/v1/webhooks/agentmail`. Set once; mail is answered the moment it lands instead of at the next poll. |
| `SPRITES_AGENTMAIL_URL` | inbox, on a Sprite | The AgentMail connector gateway base. Replaces the key. |
| `FIRECRAWL_API_KEY` | scout, unless connector | Searches the web for the `scout_web` tool. Not needed on a Sprite with the Firecrawl connector. |
| `SPRITES_FIRECRAWL_URL` | scout, on a Sprite | The Firecrawl connector gateway base. Replaces the key. |
| `EMBEDDING_DIM` | always | 1536 unless you re-embed everything. |
| `PORT` | app | Default 8787. |
| `CHROME_PATH` | optional | System Chrome for the JS-page render fallback. |

Two model homes, chosen by env, not code (`src/kb/model.ts`):

```
direct : createOpenRouter({ apiKey: OPENROUTER_API_KEY })
Sprite : createOpenRouter({ apiKey: "sprites-gateway", baseURL: SPRITES_GATEWAY_URL })
```

## Postgres

Any Postgres with pgvector. Neon is the one this repo is wired for (see below);
the connection strings are generic, so any Postgres works.

```bash
bun run db:generate    # schema → SQL, only after a schema change
bun run db:migrate     # apply, over the direct connection
```

The migration starts with `CREATE EXTENSION IF NOT EXISTS vector;`. Full-text
search is built into Postgres — no second service. Migrations run over the
**direct** URL (`DATABASE_URL_UNPOOLED`): Neon's pooled endpoint is PgBouncer in
transaction mode and breaks DDL in ways that never name pooling. `db:push` is
deliberately absent — it reconciles away objects the schema does not declare.

## Neon

```bash
neon init -y --org-id <org> --project-id <project> --branch production --services postgres
neon deploy        # provisions the services in neon.ts, writes .env.local
```

`.env.local` then carries `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED`
(direct). Two things the app does with them:

- `src/db/index.ts` connects with the **pooled** URL and sets `prepare: false`
  when it sees `-pooler`, because transaction-mode pooling collides on named
  prepared statements.
- `drizzle.config.ts` connects with the **unpooled** URL for migrations.

Neon's own `lakebase_vector` / `lakebase_bm25` extensions would give BM25
ranking and a native fusion path (and Jev reranking). We stay on standard
`pgvector` + `tsvector` + RRF on purpose: the harness must also run on plain
Postgres (Fly MPG, a VPS, a container). Switch to the Neon-native path only if
the project is Neon-only.

## Run

```bash
bun install
bun run start          # HTTP app + API
bun run cli report     # the harness, same code
```

A container only needs Node 22, the env, and `bun run start`. That is the whole
portability story: no Fly SDK, no host binding, no vendor runtime.

## On a Fly Sprite (the Hacksgiving build)

A Sprite is a persistent, hardware-isolated Linux VM — a good home for an agent
that should keep its state and wake on demand. `deploy/sprites/` holds the only
Fly-aware code.

**A service, not a background process.** `nohup` looks fine and is wrong: a
Sprite pauses when idle and drops process state on a cold boot, so anything you
started by hand is gone. `sprite-env services create --http-port` hands the
process to the runtime, which starts it at boot, restarts it on crash, and wakes
the Sprite when a request arrives.

**A checkpoint before a change.** The agent's home is one machine, so the
deploy saves it first: `deploy/sprites/deploy.sh` runs `sprite checkpoint
create`, then pull → boot → check on the box. A bad deploy is one
`sprite restore <id>` from the agent as it worked — the Sprite property the
rest of this file leans on.

```bash
# 1. Create the Sprite and put the code on it.
sprite create curio-agent
sprite exec -s curio-agent -- bash -lc \
  "git clone https://github.com/SouravInsights/curio.git /srv/curio && cd /srv/curio && bun install"

# 2. Env: the database, the auth origin, and the connector (no model key).
sprite file push .env curio-agent:/srv/curio/.env

# 3. Register the service. This is what makes it survive a wake.
sprite exec -s curio-agent -- bash -lc "cd /srv/curio && sprite-env services create curio-api \
  --cmd /.sprite/bin/bun --args 'apps/api/src/server.ts' --dir /srv/curio \
  --http-port 8787 --env 'PORT=8787,API_HOST=0.0.0.0'"

# 4. The plan service: the agent's own daily job. One piece to read, one
#    highlight to remember, emailed to each reader at the hour they set. No HTTP
#    port — it is a loop, not an endpoint.
sprite exec -s curio-agent -- bash -lc "cd /srv/curio && sprite-env services create curio-plan \
  --cmd /.sprite/bin/bun --args 'run,cli,plan,--watch,--deliver' --dir /srv/curio"

# 5. The inbox service: the agent's own mailbox. It polls AgentMail every 15
#    minutes and files each new issue into the library. Also a loop, no port.
sprite exec -s curio-agent -- bash -lc "cd /srv/curio && sprite-env services create curio-inbox \
  --cmd /.sprite/bin/bun --args 'run,cli,inbox,--watch' --dir /srv/curio"

# 6. Public, so the web can reach it. The API still 401s without a session.
sprite url update -s curio-agent --auth public
```

`deploy/sprites/boot.sh` registers all three idempotently — rerun it after a
deploy instead of typing these.

### The connector (required, and genuinely used)

Model calls leave the Sprite through the **Sprites gateway**, which holds the
credential. No key lives in the box.

1. In the Fly organization, add an **OpenRouter** connector. The managed
   connector needs no OpenRouter account; a BYOK connector works the same.
2. Grant it access to the Sprite (by name prefix or label). Deny-by-default: a
   connector with no policy reaches nothing.
3. Set the gateway base on the Sprite:

   ```
   SPRITES_GATEWAY_URL=https://api.sprites.dev/v1/gateway/openrouter/<connection_id>/v1
   ```

   `src/kb/model.ts` points the provider there and stops — no other code changes.

Gateway calls only succeed from inside a running Sprite, which is why the agent
runs there rather than as a thin proxy. That constraint and the "runs on a
Sprite" rule are the same requirement seen twice.

**The connector proxies embeddings too.** That was the one open question — the
app needs `/v1/embeddings`, not just chat. Verified: a request through the
gateway returns 1536 dimensions.

### The second connector: email

The plan leaves the app by email, so the reader gets it where their newsletters
already land. Add a **Resend** connector and grant it to the Sprite, then set the
gateway base:

```
SPRITES_EMAIL_URL=https://api.sprites.dev/v1/gateway/resend/<connection_id>
```

No Resend key enters the box, and no recipient is configured here: the address
is the reader's own (their account email, or the override in **Settings ›
Briefing**), so one deploy serves every reader. `services/email.ts` posts the
same Resend shape either way; the connector only changes the base and the
credential. Without the connector, a direct `RESEND_API_KEY` works the same.

### The third connector: the agent's own inbox

Mail also comes *in* — to an address the agent owns. Add an **AgentMail**
connector (BYOK: an API key scoped to the one inbox, send + read) and grant it
to the Sprite, then set:

```
SPRITES_AGENTMAIL_URL=https://api.sprites.dev/v1/gateway/agentmail/<connection_id>
CURIO_INBOX=curio@agentmail.to
```

`curio inbox --watch` is the loop: every few minutes it lists the mailbox,
files each new issue as a newsletter through the same `read` seam a web page
takes, and lets the database's unique `(library, external_id)` make re-polls
no-ops. Mail from the reader's own address is answered first — conversation
outranks filing, so a reply lands in minutes, not behind a batch of builds.

For answers the moment mail lands, sign one endpoint in the AgentMail console
(Svix): `{SPRITE_URL}/api/v1/webhooks/agentmail`, subscribed to
`message.received` only, and put its signing secret in
`AGENTMAIL_WEBHOOK_SECRET`. The route verifies against it and answers in the
background; the poll stays on as the backstop for anything missed. Creating
the webhook is the one AgentMail action that cannot go through the connector —
it is a console click, done once, and the key never touches the box.
Newsletters are subscribed to this address; the reader never exports or
forwards anything. A direct `AGENTMAIL_API_KEY` works the same off-Sprite —
`services/inbox.ts` reads the env, like the other two.

The mailbox is also the way *out*: once AgentMail is configured, the briefing
goes out from the agent's own address (`services/email.ts` prefers it over
Resend), so a reply to the 7am email lands in the very mailbox the loop reads.
Mail from the reader's own address is answered by the same agent loop the app
runs — a question with library citations, as a threaded reply; the exchange is
filed as a note. A `Fwd:` subject is filed as reading instead. Mail that Agent
Armor flags for review is held: never filed, never answered. Any AgentMail key
for this needs only send + read, scoped to the one inbox; the free tier adds a
"Sent via AgentMail" footer, which the demo can live with.

With the briefing on the agent's address, Resend's seat changes: it is the
fallback transport off-Sprite, and the future home for account mail (verify,
reset) — which must never be sent in the agent's voice. Keep both connectors.

### The fourth connector: the scout

The agent also reaches *out* — `scout_web` searches the open web and imports
the best hits through the same pipeline. Add a **Firecrawl** connector (BYOK),
grant it to the Sprite:

```
SPRITES_FIRECRAWL_URL=https://api.sprites.dev/v1/gateway/firecrawl/<connection_id>
```

Unset everywhere, the tool degrades honestly — it tells the reader scouting
isn't configured and offers from the library instead. A direct
`FIRECRAWL_API_KEY` works the same.

### Verify

```bash
# Inside the Sprite: is the connector wired?
sprite exec -s curio-agent -- bash -lc 'curl -s https://api.sprites.dev/v1/gateway/list'

# From anywhere: does the agent answer, and does the pipeline run?
curl -s https://curio-agent-boyyn.sprites.app/health
curl -s -X POST https://curio-agent-boyyn.sprites.app/api/v1/documents \
  -H "Authorization: Bearer <session-token>" -H 'content-type: application/json' \
  -d '{"url":"https://brandur.org/minimalism"}'
# → {"read":"ok","understood":true,"passages":9}  — read, classify, describe, embed
```

### What is actually deployed

| Where | What |
| :--- | :--- |
| `curio` (Fly Machine) | the web, at `https://curio.souravinsights.com` |
| `curio-agent` (Sprite) | the API **and the agent** — one process, one port — plus two loops: `curio-plan` (the daily pick) and `curio-inbox` (the agent's mailbox) |
| Neon | documents, passages, annotations |
| Sprites gateway → OpenRouter | model calls, no key on the box |
| Sprites gateway → AgentMail | the agent's mailbox: newsletters in, the briefing out, reader mail answered |
| Sprites gateway → Resend | fallback transport + future account mail |
| Sprites gateway → Firecrawl | web search for the scout |

The browser only ever talks to the web's domain; the web proxies `/api/*` to the
Sprite server-side. So no client needs an API hostname, and Sprites do not offer
custom domains anyway. A machine client (MCP, curl) uses the Sprite URL directly.

## Leaving Fly

Nothing in `src/kb/` or `src/agent/` knows where it runs. To move: deploy the
same `bun run start` to Fly Machines, Railway, a VPS or a container host, set
`OPENROUTER_API_KEY`, and drop `SPRITES_GATEWAY_URL`. `deploy/sprites/` stops
being used; nothing else changes.
