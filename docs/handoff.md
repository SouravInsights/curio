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

## Where things live

```
packages/core/src/
  kb/         pipeline: get · read · understand · chunk · embed · store · search
  agent/      skills.ts (loader) · tools.ts · prompt.ts · agent.ts
  services/   the operations: library, annotations, reviews, threads, profile,
              suggestions, search
  harness/    mcp.ts · cli.ts · scope.ts
  imports/    parsers + ingest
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

## The essentials that remain

### 1. The suggestion chips need the truth/substance check

**Where:** `packages/core/src/services/suggestions.ts`, the `generate` function.

**What:** every chip is checked by **retrieval** today (it must pull a passage
within 0.35 cosine). That proves a chip has *a* home, not that it is *good*. The
personal site's own note says retrieval alone "never caught vague, unsupported,
or misstated chips".

**How:** after retrieval passes, add a second model call that reads each chip
against the passages it retrieved and drops anything vague, unsupported or
misstated. Reference implementation (a different data model, same idea):
`/Users/souravinsights/Documents/Personal/souravinsights.com/apps/site/scripts/kb-suggestions.ts`,
the `CheckSchema` / `SubstanceSchema` and the prompts around lines 307–370.

**Acceptance:** a chip that retrieves but is vague does not appear.

### 2. Group the chips by kind

**Where:** `services/suggestions.ts` returns a flat `string[]`; `SuggestionRows`
deals it round-robin into three lanes.

**What:** the chips are now two kinds — **subjects** (from the library's map) and
**actions** (the reading skills). A flat list can stack three subjects in one
lane. The personal site grouped per category so the lanes had variety.

**How:** either return `{ kind, question }[]` and have the web place them, or
interleave deliberately so each lane gets a mix. The web surface is
`apps/web/src/components/curio/SuggestionRows.tsx`.

### 3. Live counts in the action chips

**Where:** `actionChips()` in `services/suggestions.ts` already reads
`libraryCounts` and `reviewStats`.

**What:** "Triage my unread pile" could read "Triage 23 unread". A count is a
reason to click.

### 4. Local env: a model key

The generation needs a model. `.env.local` has **no** `OPENROUTER_API_KEY`, so
locally you see the **fallback** (templates + actions), not the model-written
set. `SPRITES_GATEWAY_URL` does **not** work locally; the gateway only accepts
calls that originate inside a Sprite.

**To see the real set locally:** put an `OPENROUTER_API_KEY` in `.env.local`.
Model config is read in `packages/core/src/kb/model.ts`, one file.

## Deferred (larger, not started)

- **The citation rail in the agent panel** — done in the co-reader; the Ask
  destination's transcript renders sources but the chips are not line-linkable
  from the destination. Low priority.
- **Spaced recall surface** — `Review` exists and works. `reading_events` records
  every grade. No streaks, no "due today" count in the nav.
- **The reading plan** — a scheduled nudge that routes attention (what to read,
  what is due for recall, what connects). Needs a Sprite service + cron. Never a
  summary of unread text.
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

Live: web on Fly (`curio`, `curio.souravinsights.com`), API + agent on a Sprite
(`curio-agent`, `https://curio-agent-boyyn.sprites.app`), Neon for Postgres.

```bash
# API on the Sprite
sprite exec -s curio-agent --no-stdin -- bash -lc \
  "cd /srv/curio && git pull --ff-only && bun install && bun run db:migrate && sprite-env services restart curio-api"

# Web on Fly
fly deploy -c fly.web.toml
```

See `docs/deployment.md` for the connector (the Sprites gateway to OpenRouter)
and the service setup.
