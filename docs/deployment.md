# Deployment

The core is host-agnostic. The API is a plain Fastify container that reads its
environment and listens on `PORT`; the web is a Next.js app. Nothing in
`packages/core` knows where it runs.

```mermaid
flowchart LR
    subgraph WEB["Vercel"]
        NX["Next.js + better-auth"]
    end
    subgraph RUN["Cloud Run"]
        RT["apps/api (Fastify) + packages/core"]
    end
    subgraph JOBS["Cloud Scheduler"]
        CRON["hourly plan · 5-min inbox"]
    end
    NX -->|"/api/v1/* and /mcp rewrite"| RT
    CRON -->|"POST /internal/*"| RT
    RT -->|DATABASE_URL| PG[("Neon Postgres<br/>pgvector + FTS")]
    RT -->|OPENROUTER_API_KEY| OR["OpenRouter"]
```

`deploy/cloudrun/` is the whole deploy story: secrets, image, revision,
scheduler. Start with its `README.md`.

## Environment

| Variable | Needed | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | always | Postgres with `pgvector` and full-text search. Neon, or local. |
| `DATABASE_URL_UNPOOLED` | migrations | The direct URL. Pooled endpoints break DDL. |
| `BETTER_AUTH_SECRET` | always | `openssl rand -base64 32`. The same value in the web and the API. |
| `BETTER_AUTH_URL` | app | The app's public base URL — the web origin. |
| `BETTER_AUTH_TRUSTED_ORIGINS` | app | The web origin. |
| `API_PUBLIC_URL` | API | The API's own origin, for MCP and curl. |
| `API_CORS_ORIGINS` | API | The web origin, for a direct browser call. |
| `OPENROUTER_API_KEY` | always | Every model call. |
| `INTERNAL_CRON_SECRET` | jobs | Guard for `/internal/plan` and `/internal/inbox`. |
| `RESEND_API_KEY` | email | Sends the briefing. |
| `CURIO_FROM_EMAIL` | optional | The sender. Defaults to Resend's `onboarding@resend.dev`. |
| `CURIO_INBOX` | inbox | The agent's own address — where newsletters and forwards land. |
| `AGENTMAIL_API_KEY` | inbox | Reads and sends from the agent's mailbox. |
| `AGENTMAIL_WEBHOOK_SECRET` | instant replies | Svix signing secret for `POST /api/v1/webhooks/agentmail`. |
| `FIRECRAWL_API_KEY` | scout | Web search for the `scout_web` tool. |
| `EMBEDDING_DIM` | always | 1536 unless you re-embed everything. |
| `PORT` | app | Default 8787. Cloud Run injects 8080. |
| `CHROME_PATH` | optional | System Chrome for the JS-page render fallback. |

Model homes are chosen by the key alone (`src/adapters/model.ts`):

```
createOpenRouter({ apiKey: OPENROUTER_API_KEY })
```

## Postgres

Any Postgres with pgvector. Neon is the one this repo is wired for; the
connection strings are generic.

```bash
bun run db:generate    # schema → SQL, only after a schema change
bun run db:migrate     # apply, over the direct connection
```

The migration starts with `CREATE EXTENSION IF NOT EXISTS vector;`. Full-text
search is built into Postgres — no second service. Migrations run over the
**direct** URL (`DATABASE_URL_UNPOOLED`): Neon's pooled endpoint is PgBouncer in
transaction mode and breaks DDL in ways that never name pooling. `db:push` is
deliberately absent — it reconciles away objects the schema does not declare.

Run migrations as their own step before a deploy, never inside it. A bad
migration is then a separate, reversible change from a bad revision.

## Neon

```bash
neon init -y --org-id <org> --project-id <project> --branch production --services postgres
neon deploy        # provisions the services in neon.ts, writes .env.local
```

`.env.local` then carries `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED`
(direct). `src/db/index.ts` connects with the pooled URL and sets
`prepare: false` when it sees `-pooler`, because transaction-mode pooling
collides on named prepared statements.

## Run

```bash
bun install
bun run start          # the API
bun run cli report     # the harness, same code
```

A container needs Bun, the env, and `bun apps/api/src/server.ts`. That is the
whole portability story: no host SDK, no host binding, no vendor runtime.

## Background jobs

The agent does two things on a clock: write the daily plan, and poll its inbox.
Cloud Run has no long-lived process to hold a loop, so both are HTTP endpoints
that Cloud Scheduler calls:

| Job | Schedule | Endpoint | Idempotent because |
| :--- | :--- | :--- | :--- |
| Daily plan | hourly | `POST /internal/plan` | A plan younger than a day is skipped. |
| Inbox poll | every 5 min | `POST /internal/inbox` | Dedupe on `(library, external_id)`. |

`INTERNAL_CRON_SECRET` in the `x-cron-secret` header is the guard. The CLI still
has `curio plan --watch` and `curio inbox --watch` for a machine that wants the
loops locally; production does not use them.

## The web

The web owns `/api/auth/*` (better-auth sets the session cookie on the origin
the browser talks to) and proxies `/api/v1/*` and `/mcp` to the API through the
Next rewrite. Same-origin keeps the cookie working without CORS.

`API_URL` is read by `next.config.mjs` at build time — Next compiles its rewrites
into the routes manifest. Changing the API origin means redeploying the web.
See `deploy/cloudrun/README.md` for the Vercel project settings.
