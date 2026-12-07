# Handoff

Written to be picked up cold in a new session. Read [`ARCHITECTURE.md`](../ARCHITECTURE.md)
and [`AGENTS.md`](../AGENTS.md) first; this is the state and the next moves.

## What Curio is

A reading app with an agent, and a harness (MCP + CLI) other agents can use. One
library: articles, newsletters, books, PDFs, notes. Every document is read by a
pipeline, chunked into citable line spans, embedded, and made searchable.

**The one rule that shapes everything: the agent never reads for the reader.**

It helps the reader *read more*, *read better*, and *retain*. Its outputs end
with the reader's eyes on the page. Concretely, the test for any feature:

> Does this send the reader **into** the text, or **around** it?

Citations, triage pitches, quizzes, connections, recaps: into. A summary of an
unread article, an agent that reads the backlog overnight: around. Cut those.

## Where the submission stands

Hacksgiving closes at midnight PST on 29 November. What is left for it, in the
order it should be done, is in [`plans/hacksgiving.md`](plans/hacksgiving.md).
The code is ready; the artifacts are not. The product gap behind it, how a
library gets filled in the first place, is in
[`plans/filling-a-library.md`](plans/filling-a-library.md). The guest front door
and the product-as-landing work are in [`plans/landing.md`](plans/landing.md).

## Where things live

```
packages/core/src/
  documents/  the document: passages, reading state, search, topics
  ingest/     a source into a stored document: get · read · understand · chunk · embed · store
  sources/    parsers for what a reader brings in
  agent/      skills.ts (loader) · tools.ts · prompt.ts · agent.ts
  lists/ plan/  reading lists, the daily briefing
  annotations.ts  inbox.ts  scout.ts  reviews.ts  threads.ts
  surfaces/   mcp.ts · cli.ts
  adapters/   outside services: model, email
  platform/   config, env, logging, identity
  db/         schema.ts (every table + its reasoning), index.ts
  auth/       better-auth instance
apps/api/     Fastify: routes/, plugins/, server.ts
apps/web/     Next 16: app/ (routes), src/components/, src/lib/
packages/ui/  the design system: tokens.css, components/ui/*, curio/*
skills/       the reading skills (markdown, portable)
```

## Conventions

- `bun run typecheck` + `bun run lint` is the check for a logic change. Build
  (`bun run build`) when a change touches routes, config, schema or emitted output.
- Code and spec never disagree. When the build deviates from a spec, say so and
  update the spec in the same change.
- Migrations: `bun run db:generate` then `bun run db:migrate`. The generated SQL
  sometimes double-drops a constraint (`DROP TABLE ... CASCADE` plus an explicit
  `DROP CONSTRAINT`); if a migrate fails, make it idempotent with `IF EXISTS`.
- No em dashes in **user-facing copy**. They read as machine-written. Code
  comments and `docs/` still use them; that is the existing prose style.
- Commit messages are action/experience oriented, one user-facing change each.
- Every value a component needs should be a token. `--h-row` (56px) is the list
  row height; `.header-bar` is 48px + the notch inset; `.list-row` is the row.

## What shipped recently

| Commit | What |
| :--- | :--- |
| `234f58e` | Ask tab: the questions are **written from the library** and checked by retrieval, cached on `libraries.suggestions` (migration `0013`) |
| `6d7ece4` | The mobile co-reader is a **`vaul` drawer** (grabber, drag-to-dismiss); the Ask tab is a destination again |
| `bc0e004` | Copy: em dashes removed from the interface |
| `24c2d33` | Co-reader starter questions written by the **describe** call, `documents.questions` (migration `0012`), `PROMPT_VERSION` 3 |
| `77939c8` | Button primitive: 13px labels, filled `outline`, soft focus ring |
| `6d12fc1` | Co-reader: Connections shows the edge kind and note; shared composer; phase; tab renamed |
| `97c9fb3` | `searchAnnotations` scope: library / archived / all |
| `22d2beb` | Highlights and Topics read **locally**; server surfaces snapshot |
| `1aabfb3` | The agent is a destination, not a `/curio` page |
| `f821cdc` | Review excludes archived; grades show their interval |
| `9c12790` | List rows 56px, two lines, `header-bar`, fade-truncate |

## Shipped since this doc was written

The three chip items below landed (commits `b77d35f`, `679fc10`, `5fbdef7`,
`bd67e1b`), and `.env.local` now carries an `OPENROUTER_API_KEY`:

- the truth/substance check (`truthCheck` in `documents/suggestions.ts`);
- chips returned as `{ kind, question }[]` and mixed across the rows;
- live counts on the action chips.

### Local env: a model key

The generation needs a model. `.env.local` carries `OPENROUTER_API_KEY`.

**To see the real set locally:** put an `OPENROUTER_API_KEY` in `.env.local`.
Model config is read in `packages/core/src/adapters/model.ts`, one file.

## Deferred (larger, not started)

- **The citation rail in the agent panel** — done in the co-reader; the Ask
  destination's transcript renders sources but the chips are not line-linkable
  from the destination. Low priority.
- **Spaced recall surface** — `Review` exists and works. `reading_events` records
  every grade. No streaks, no "due today" count in the nav.
- **The reading plan** — **built.** `plan/plan.ts` writes one piece to read
  and one highlight to remember onto `libraries.plan`, on a schedule
  (`runScheduledPlans`, called hourly by Cloud Scheduler). It routes attention
  and never summarizes unread text. The Today destination, one tap from the
  rail; delivered by email.
- **Live ingestion** — RSS loop, newsletter-by-email, share sheet. Each is a
  parser + an `addDocument` call; see `docs/imports.md`.
- **Artifacts** — `now-reading-page`, `highlight-graph`. Need reading progress
  (exists) and highlight identity (exists).

## Reference material

- **The reading skills** (the best model for how to write a skill):
  `/Users/souravinsights/Documents/Personal/personal-agents/readwise-skills`.
  Note `build-persona`, the access skills, and `book-review`'s quality gate.
- **The personal site** (the design and the original Curio page):
  `/Users/souravinsights/Documents/Personal/souravinsights.com`.
  - `/curio` page and the co-reader: `apps/site/src/components/curio/`,
    `apps/site/src/app/insights/components/reader/CoReader.tsx`.
  - The suggestion generator: `apps/site/scripts/kb-suggestions.ts`.
- **The Vercel personal-agent template** (personal-agent engineering):
  `/Users/souravinsights/Documents/Personal/personal-agents/personal-agent-template`.

## Deployment

Live: web on Vercel (`heycurio.app`), API + agent on Cloud Run,
Neon for Postgres. Cloud Scheduler calls `/internal/plan` hourly and
`/internal/inbox` every five minutes.

```bash
# API: build, push, new revision
bash deploy/cloudrun/deploy.sh

# Web: Vercel builds from the repo; see deploy/cloudrun/README.md
vercel --prod
```

See `docs/deployment.md` for the environment and `deploy/cloudrun/README.md`
for secrets, the scheduler, and the Vercel project settings.
