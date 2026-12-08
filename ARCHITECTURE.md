# Architecture

What Curio is, how the pieces fit, and where the hard-won design lives. Read
[`README.md`](README.md) first for the product.

## One library, three surfaces

Every surface reads and writes the same tables. There is one retrieval path, one
agent prompt, one set of tools — the difference between the app, the in-app
agent, and the harness is only *who calls them*.

```mermaid
flowchart TB
    subgraph S["Surfaces"]
        APP["Reader app (HTTP, session auth)"]
        AGENT["In-app agent"]
        HARNESS["Harness: MCP + CLI (bearer auth)"]
    end
    subgraph CORE["Core (no host, no vendor)"]
        ACTIONS["services — the one set of operations"]
        KB["kb — pipeline + retrieval"]
    end
    DB[("Postgres<br/>documents · passages · annotations<br/>pgvector + tsvector")]
    LLM{{"llm port<br/>OpenRouter"}}
    APP --> ACTIONS
    AGENT --> ACTIONS
    HARNESS --> ACTIONS
    ACTIONS --> KB --> DB
    KB --> LLM
```

## The knowledge base

The pipeline is four verbs:

```mermaid
flowchart LR
    G["get<br/>fetch HTML"] --> R["read<br/>defuddle → markdown"]
    R --> U["understand<br/>classify → describe"]
    U --> E["embed<br/>summary always · chunks if full"]
    E --> P[("passages<br/>+ offsets + lines + vector + tsv")]
```

What each verb does, and where it lives:

| Verb | File | State |
| :--- | :--- | :--- |
| **get** | `ingest/get.ts` | fetch, 5 redirects, 5MB cap, browser UA. No SSRF guard — inputs are chosen by the reader. |
| **read** | `ingest/read.ts` (+ `ingest/render.ts` fallback) | defuddle → markdown + metadata. Same seam reads imported HTML. |
| **understand** | `ingest/understand.ts`, `ingest/prompts.ts` | one model call: describe the document in its own voice + its topics. |
| **chunk** | `ingest/chunk.ts` | **offset-aware** — the one real change. Every passage carries its char offset and line range. |
| **embed** | `ingest/embed.ts`, `adapters/model.ts` | `text-embedding-3-small`, 1536 dims, batched 100, retries. Summary always; full chunks by mode. |

### Embedding design

Three decisions carry it:

- **What is embedded is not what is stored.** The stored `content` is the bare
  passage; the text sent to the model is `title › heading: content`. A bare
  passage like "it also handles soft deletes well" is unfindable without the
  subject in front of it.
- **Every document gets exactly one summary vector.** The summary is a written
  passage, model-authored. That single vector per document is what makes the
  fair comparison race possible.
- **How much is embedded is a per-document decision.** The reading **kind**
  decides: `full` (article, book, pdf, newsletter, note) chunks the whole text;
  `summary` keeps one vector. The things you read end to end get their whole
  text, whatever the landing page looked like.
- **The dimension is fixed in schema and config.** `vector(1536)` matches
  `EMBEDDING_DIM` matches the model. Changing the model is a migration and a
  full re-embed; that is stated where it bites.

What changed for a reading harness:

- **Line-level spans.** `chunk.ts` records `startOffset/endOffset` and derives
  `startLine/endLine`. `content` is a literal slice of the stored markdown, so a
  citation and the source text are the same span.
- **Hybrid retrieval.** Vectors alone miss rare proper nouns. See below.

## AI tracing

Model calls only: this is tracing for the AI SDK, not the app's logs or metrics. Every model call goes through `packages/core/src/platform/observability.ts`, not
`"ai"` directly. There Neatlogs wraps the AI SDK once, so a call site keeps its
shape and also records the run: workflow, model, messages, tool calls, usage and
errors. The API and CLI start the tracer in their bootstraps; the web makes no
model calls. `docs/ai-tracing.md` has the lifecycle, the per-capability
labels, the readback commands and the verified traces.

## Retrieval

`documents/search.ts` runs four ranked lists and fuses them with Reciprocal Rank Fusion.
RRF needs no tuning — one constant, `k = 60`.

```mermaid
flowchart TB
    Q([query]) --> SEM1["semantic · all passages<br/>top 200, ≤3/doc"]
    Q --> SEM2["semantic · summaries only<br/>top 120 (fair per-document)"]
    Q --> FTS1["full-text · passages<br/>websearch_to_tsquery"]
    Q --> FTS2["full-text · whole markdown<br/>so summary-mode docs are searchable"]
    SEM1 --> RRF["RRF fuse<br/>Σ 1/(k + rank)"]
    SEM2 --> RRF
    FTS1 --> RRF
    FTS2 --> RRF
    RRF --> H["hits with line spans"]
```

Two rules, both learned the hard way:

- **The flood guard.** One long document may contribute at most three passages
  per list. Without it, two 12-chunk articles filled a 60-passage pool and a
  gallery could not surface no matter how relevant.
- **Summaries get their own race.** Every document has exactly one summary, so a
  ranking over summaries alone compares every document on equal footing.

`mode`: `hybrid` (default), `semantic` (vectors only), `exact` (full-text only —
a literal phrase or a rare noun).

## The agent and the tools

`agent/tools.ts` is the reading tool set. Where a coding harness has
`read_file`/`edit_file`, Curio has `read_passage`/`save_annotation`: the unit is a
span, and every read tool returns `{ documentId, startLine, endLine }` the reader
can open.

| Tool | Job |
| :--- | :--- |
| `search_library` | hybrid / semantic / exact, optional kind |
| `read_passage` | open an exact span |
| `list_library` | recent reading, by kind or state |
| `search_annotations` | over your highlights and notes |
| `get_document` | metadata, summary, topics |
| `save_annotation` | write a highlight or note |
| `connect` | an edge between two documents |
| `set_read_state` | unread · reading · read · archived |
| `save_document` · `save_note` | add a link, or write a note into the library |
| `scout_web` | taste-driven or topic search: Hacker News, the reader's own sources, the open web |
| `list_topics` | topics with counts |
| `get_persona` · `save_persona` | the reader's profile |
| `plan_reading` | today's plan: one to read, one to remember; `deliver` emails it |
| `use_skill` | load a reading playbook |

The agent may only cite what a tool returned — the UI renders citations from tool
output, never by scanning the model's prose. That is a structural guarantee, not
a prompt request.

### The library is the reader's, by construction

A document has a `visibility`: `library` or `agent`. The reader's list, the
counts, the filters, topics, search, the plan and the suggestions all read
`visibility = 'library'` only. `agent` rows — a filed email exchange, a system
notice — are the agent's own: kept, searchable to it, never a library item,
whatever their read state. A briefing or a bounce therefore cannot appear in any
filter, and a new read path that forgets the flag is the only way one could.

The inbox is the one writer that uses it: a newsletter arriving at the agent's
address is `agent`; a forward from the reader is `library`, because that is the
reader adding it. Machine mail (bounces, daemon senders, platform notices) is
never filed at all.

### The scout reads taste first, and only proposes

`scout_web` is not a keyword search, and it does not write. With no topic it
reads the reader's taste — the topics they read, the **hosts** they have added
(so a saved Paul Graham piece leads to his other essays), their authors — and
searches **Hacker News** (Algolia, scored by points and comments) and the
reader's own sources via `site:` before the open web. With a topic, the same
sources aim the search. It returns **candidates**: a URL, a title, a line of
description, and where it came from.

A candidate is a guess. Nothing is fetched, read, understood, embedded or
stored until the reader chooses one and `save_document` runs the pipeline.
Dedupe is by normalized URL against the library, so a candidate the reader
already has is never proposed. This is the rule that keeps a scout run from
spending credits and shelf space on something the reader may never want.

Two rules keep the loop short, because every extra search is another model round
trip the reader waits through. `search_tool` carries a **per-question budget**
(`SEARCH_BUDGET`) and returns a note telling the model to write from what came
back once it is spent. Chat reasoning defaults to **off** (`CHAT_REASONING_EFFORT`),
since the job is retrieval and citation, not deduction.

The assistant turn is stored with its text **and a trace of its tool calls**. The
model never sees the trace again (`convertToModelMessages` ignores data parts);
the transcript reads it on load to rebuild the citations, the activity list and
the undo buttons, so a reloaded turn reads the same as when it arrived. The
reader sees each call as it happens: a running spinner, then the result.

### The agent speaks first

Every other tool waits to be called. `plan_reading` does not: a scheduled job
runs it once a day, and it writes **one piece to read and one highlight to
remember** onto the library row, each with the reason and the line to open at.
It is the **Today** destination: a sidebar pane like Review, so it is one tap
away whether or not something is open, and it stays on screen while the piece it
points at is read in the column beside it. Email carries the same plan to a
phone. The controls live on the library row (`planEnabled`, `planHour`,
`planTimezone`, `planEmail`) and are the reader's to set in **Settings ›
Briefing**, so one deploy serves every reader at their own hour in their own
zone.

The rule is the one that shapes the whole agent: it never reads for the reader.
The plan routes attention and never summarizes an unread piece, which is why a
pick carries a document id and a line rather than a description. `plan/plan.ts`
prepares the ground (the unread pile with lead passages, what was just finished,
the marks due) and verifies the choice; a pick that names a document the reader
does not have is dropped.

### Reading skills

A coding harness has skills for editing and testing. Curio has skills for
reading. A skill is a named playbook, authored as `skills/<name>/SKILL.md` with
YAML frontmatter (`name`, `description`) and a markdown body — the portable
agent-skills convention, the same directory any agent installs.

`agent/skills.ts` is the loader. The index (name + description) rides in the
system prompt; the body loads only when the model calls `use_skill`. So a dozen
skills cost a dozen lines until one is used. The directory is `skills/` at the
repo root, or `CURIO_SKILLS_DIR` when the library lives elsewhere.

| Skill | What it does |
| :--- | :--- |
| `build-persona` | read the library, write the reader's profile the others use |
| `triage` | walk what you started — unread and half-read — one at a time |
| `quiz` | graded recall, one question at a time |
| `brief` | the argument of one piece, with line citations |
| `connect` | place a piece against the library; record the edges |
| `book-review` | a long-form review synthesized with the wider library |
| `reader-recap` · `surprise-me` | recent reading, and its hidden patterns |
| `curio-mcp` · `curio-cli` | the tool surface, for any agent |

Two homes, one source of truth. The in-app agent loads the files through
`use_skill`; an MCP client sees each as a prompt (`skill_triage`, …) and can
install the directory as a plugin (`.claude-plugin/`). A CLI verb runs one
(`curio ask --skill triage`).

## Auth

better-auth owns identity (`src/auth/index.ts`). It writes `user`, `session`,
`account`, `verification`; `src/db/auth-schema.ts` mirrors what its CLI emits.
Nothing hand-rolls a password hash or a session token.

Two credential shapes onto one library:

- the **app** uses the session cookie (`auth.api.getSession`), 
- the **harness** uses a bearer token (the `bearer` plugin), for the CLI and any
  MCP client.

Every app route resolves session → user → library, so no route trusts a client
id. `apiKey` (long-lived, revocable, rate-limited tokens) and OAuth providers
plug in without schema surgery; regenerate `auth-schema.ts` when they do.

## Data model

Full definitions and the reasoning for each column are in
[`src/db/schema.ts`](src/db/schema.ts). The shape:

```mermaid
erDiagram
    user ||--o{ libraries : owns
    libraries ||--o{ documents : holds
    libraries ||--o{ annotations : owns
    documents ||--o{ passages : chunked_into
    documents ||--o{ annotations : marked
    documents ||--o{ reading_events : tracked
    documents ||--o{ connections : linked
    documents ||--o{ threads : discussed_in
    threads ||--o{ thread_messages : contains
```

The one decision that makes this a product: a **document** is any reading item,
identified by `(library_id, external_id)` — a normalized URL for a web page,
`<source>:<id>` for an import. A URL is one kind of id, not the identity. That is
what lets a bookmark, a Kindle highlight, a newsletter issue and an essay be the
same shape.

## Local-first

The browser is the database for what the reader authors. Marks and the library
list live in IndexedDB first, a write appends to a durable outbox, and a sync
loop pushes the outbox and pulls changes back. Server-derived content — the
markdown, the passages, the embeddings — is a cache, not a source of truth, and
is evicted by budget. A service worker caches the shell itself, so the app boots
with no network. The full design is in
[`docs/local-first.md`](docs/local-first.md).

```mermaid
flowchart LR
    UI["reader"] --> IDB[("curio-&lt;uid&gt;<br/>items · marks · outbox")]
    UI --> CACHE[("curio-content-&lt;uid&gt;<br/>bodies · evictable")]
    IDB -->|push| API["/api/v1/sync"]
    API -->|pull| IDB
    API --> PG[("Postgres")]
```

## Layout

A Turborepo. The engine is one package; the two runtimes that use it are apps.

```
apps/
  web/                 Next 16 — the reader UI (app/ + src/, see below)
  api/                 Fastify — the API, the agent host, MCP over HTTP
packages/
  core/                the framework-agnostic engine
    documents/         the document: passages, reading state, search, topics
    ingest/            a source into a stored document: get · read · understand · chunk · embed · store
    sources/           parsers for what a reader brings in: bookmarks, readwise, kindle
    agent/             actions (the operations) + AI SDK tools + prompt + loop
    lists/  plan/      reading lists, the daily briefing
    annotations/       marks, connections, reader highlights
    inbox.ts  scout.ts  reviews.ts  threads.ts
    surfaces/          MCP server, CLI
    adapters/          outside services: model, email, web search
    platform/          config, env, logging, identity
    db/                schema (every table + the reasoning), auth tables, one client
    auth/              better-auth instance
deploy/cloudrun/      secrets, image, revision, scheduler
```

Nothing in `packages/core` imports a host or a vendor. `apps/api` and
`deploy/cloudrun/` are where the environment shows up.

## The app (`apps/web`)

A Next.js app. `app/` is the framework's: a route folder holds its `page.tsx`
and any component only that route uses. Everything else is ours, under `src/`.

Two rules hold the whole layout:

**A directory is a domain. One word, lowercase.** `shell`, `reader`, `library`,
`agent`, `social`, `settings`, `data`, `local`.

**A file is named after what it exports.** `ReaderPane.tsx` exports
`ReaderPane`; `read-passage.ts` exports `readPassage`. Components are
`PascalCase.tsx`, everything else is `kebab-case.ts`.

Everything else follows from those:

```
apps/web/
  app/            routes (Next.js). Route-only components sit with the route.
  src/
    shell/        the frame: nav, command palette, theme, boot, gates, PWA
    reader/       the reading surface: pane, appearance, markdown, undo
    library/      the list, topics, and the reading side panels
    agent/        the co-reader panel and its parts
    social/       discover, publishing, profiles
    settings/     settings, shortcuts, connected agents
    landing/      the marketing page
    docs/         the docs source and layout
    data/         how the app reads and writes the server
    local/        the browser database: IndexedDB, outbox, sync
```

- A component lives in the domain it serves. A leaf several domains need is
  imported, not copied: `Markdown`, `Loading` and `ReaderAvatar` live where they
  are most central.
- A component never calls `fetch`. Server access goes through `data/`; nothing
  but `local/` opens IndexedDB.
- `data/` is one file per concern, not one big client: `api.ts` the calls,
  `queries.ts` the query hooks, `agent.ts` the agent's stream and its parsing.
- `@/` for a cross-domain import, relative only within one domain.
- Past roughly 300 lines, split by the jobs inside.

### The component

The app is React, so components carry most of the conventions.

**One component per file, named after it.** `ReaderPane.tsx` exports
`ReaderPane`. Named exports only; Next.js `page` and `layout` are the sole
default exports.

**`"use client"` is a boundary, not a default.** A component is a server
component unless it has state, an effect, an event handler or a browser API. Add
the directive for that reason, not by habit.

**A component renders; it does not fetch.** Data is a prop, or a hook from `data/`
or `local/`. No `fetch`, no IndexedDB, no direct API call.

**Type the props once, above the component.** A named type when there is more
than one prop: `ReaderPaneProps`. Not an inline object at the call site.

**The name says the kind.** `onClose` is a callback prop and `handleClose` the
local function; `isOpen` and `hasItems` are booleans; a type is the noun
(`Plugin`), never `PluginType`.

**A helper is private until a second file needs it.** A sub-component only the
parent renders lives in the same file, unexported. A hook is `useX`, and lives in
the domain that owns the behaviour.

### Names

**A component is named for what it shows, in one to three words.** Not for where
it sits (`RightPane`), not for the block it lives in (`ListPane`), not with the
product's name (`CurioChat`). If a name only makes sense with the file path
beside it, it is wrong.

**Nothing is a "Pane".** Say what it holds: `Conversations`, `Highlights`,
`LibraryList`, `Reader`, `Discover`, `DocumentPanel`.

**The file carries the component's name.** `Conversations.tsx` exports
`Conversations`. When the two disagree, one of them is wrong.

**A value two domains need is its own module.** Not an export from a component
file.

## The API (`apps/api`)

A Fastify 5 server, structured the way the rest of the stack is: one concern per
plugin, one resource per route module, and an app factory so tests drive it with
`inject()`.

```
apps/api/src/
  app.ts               buildApp(): plugins in load order, TypeBox type provider
  server.ts            listen + close-with-grace (no logic)
  config/env.ts        the environment, parsed by zod once at boot
  plugins/
    config.ts          fastify.config
    db.ts              fastify.db (the shared pool, closed on shutdown)
    auth.ts            onRequest → request.auth; requireAuth preHandler
    error-handler.ts   one failure shape for every route
    security.ts        helmet · CORS allow-list · global rate limit
    swagger.ts         OpenAPI + Scalar + Swagger UI
  routes/
    index.ts           the tree: /health, /mcp, then /api/v1
    health/  mcp/
    v1/                me · library · search · documents · annotations · ask
  schemas/response.ts  the shared error schema
  types/fastify.d.ts   the instance's shape (config, db, requireAuth, request.auth)
```

Rules the API follows:

- **Schemas are the contract.** Request and response schemas are TypeBox; they
  validate, serialize, *and* generate the OpenAPI document, so docs cannot drift.
- **One failure shape.** `{ error: { code, message, details?, why?, fix? } }`.
  Validation becomes a 400 with per-field details; an evlog `createError` keeps
  its `why`/`fix`.
- **Routes are thin.** Identity comes from `request.auth`; the engine does the
  work; the handler's job is to add context to the request's wide event.
- **Logging is wide events.** `evlog` emits one context-rich event per request
  (user, library, search, duration) — see `apps/api/AGENTS.md`.

### Docs

| URL | What |
| :--- | :--- |
| `/docs` | Scalar reference |
| `/swagger` | Swagger UI |
| `/docs/openapi.json` | the raw OpenAPI 3.1 document |

Both renderers read the one document `@fastify/swagger` builds from the route
schemas.
