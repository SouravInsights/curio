# Local-first

How Curio reads and writes data so the UI never waits on the network.

The shape is one decision: **the server is a sync target, not the source of
truth for the UI.** A read answers from the device; a write lands on the device
and reconciles in the background. Curio is a single-user reading app, so this
needs no CRDTs, no WebSocket deltas, and no per-field observables — a durable
outbox and a cursor feed are enough.

## The one idea

Split the data by **who owns it**, and give each half its own store:

| Class | Examples | Owner | Local strategy |
| :--- | :--- | :--- | :--- |
| **Derived content** — heavy, server-produced, immutable | `markdown`, `passages`, summary, topics, embeddings | server pipeline | cache per document, lazy, evictable |
| **User state** — small, mutable, hand-authored | annotations, `readState`, `favorite` | the client | local truth + outbox |
| **Read model** — a projection for lists and counts | library rows, counts | derived | IndexedDB indexes, built locally |

Today all three are one thing: a TanStack Query cache serialized to a single
`cache` row (`curio` DB). That is why the DevTools tree is empty and every
filter is a network round trip wrapped in optimistic paint. One owner per datum
removes the confusion and most of the code.

```mermaid
flowchart TB
    subgraph W["Web (browser)"]
        UI["React"] --> LR["local read<br/>Dexie useLiveQuery"]
        UI --> SR["server read<br/>TanStack Query (search · ask · topics)"]
        MUT["mutation"] --> LDB[("curio-&lt;uid&gt;<br/>items · annotations · outbox · meta")]
        LDB --> SYNC["sync loop"]
    end
    SYNC -->|push outbox| API["Fastify /api/v1/sync"]
    API -->|pull since cursor| SYNC
    API --> PG[("Postgres<br/>source of truth")]
    LR --> LDB
    LR --> CDB[("curio-content-&lt;uid&gt;<br/>bodies")]
    CDB -.->|miss| API
```

## Two databases

Two `--background` lifecycles, so two databases: the library must never be
evicted, content should be.

### `curio-<userId>` — the library, local truth

```
items        keyPath id          readState, favorite, kind, addedAt,
                                 lastReadAt, tags* , topics*        (* multiEntry)
annotations  keyPath id          documentId, createdAt
outbox       keyPath ++seq       entityType, entityId
meta         keyPath key         userId · cursor · schemaVersion
```

`items` is the denormalized row the list and every filter read: one row per
document, carrying both server fields (title, author, summary) and user fields
(`readState`, `favorite`). Every view is an index scan; counts come from
`store.count()`, not the server.

Per-user DB name over clear-on-sign-out: the data literally cannot belong to the
wrong identity.

### `curio-content-<uid>` — derived content, cache

```
bodies       keyPath documentId   indexes: lastAccess
meta         keyPath key          (the running byte total)
```

A document's stored markdown, fetched lazily when it is opened and evicted
oldest-opened-first against a byte budget. A document opened once is readable
offline; one never opened falls back to the API.

Rules that keep it working with a large library:

- **One row at a time.** A body is read by id, never by loading the store.
- **A small in-memory set** (five bodies) makes navigating back synchronous — no
  loading frame on a reopen.
- **A byte budget, not a count.** Eviction runs in a transaction so two writers
  cannot race the counter; a `QuotaExceededError` drops to half and retries once.
- **Concurrent reads of one body share a fetch.**
- **An empty body is not cached.** An unfinished pipeline returns nothing; caching
  it would freeze "no text" forever. It is re-fetched next open.
- **A failed fetch is not cached either,** and is reported as offline rather than
  as an empty article.

### The offline shell

`apps/web/public/sw.js` caches the app itself, so the reader opens with no
network.

- **Install** fetches `/`, pulls every `/_next/static/*` the document points at,
  and caches them. The whole bundle is a handful of chunks, so the *first* visit
  is enough — no precache manifest, no build step.
- **Navigations** are network-first, falling back to the cached shell.
- **Hashed assets** are cache-first; they are content-addressed and immutable.
- **The API is never cached.** The app's own data layer owns it; a second cache
  underneath the sync engine would only serve it stale data.
- The worker script is served `no-cache`, so a deploy is picked up; the cache is
  versioned, and old versions are deleted on activate.

Registered in production only (`ServiceWorker.tsx`); in dev any leftover worker
is unregistered, so HMR is never shadowed by a cache.

Updates are announced, not forced: the worker ships without `skipWaiting`, and
the page offers a Reload once a new version is waiting — an installed window has
no reload button of its own.

### Installable

The app installs to the home screen. `app/manifest.ts` is the manifest; the mark
is one transparent SVG (`app/icon.svg`) extracted from the React mascot, and
`bun run pwa:assets` renders every launcher icon and splash screen from it. The
splash files are the app's own `--background` surface, rendered for both themes
and selected with `prefers-color-scheme`. Icons live on the dark surface, which
is the app's default.

## Documents are server-created; marks are client-created

This is the simplification that keeps the engine small. A document cannot be
created offline — reading the page needs the server pipeline (`get → read →
understand → embed`). Annotations can, and that is the only thing the user
authors by hand.

So `documents.id` stays a Postgres `bigint`, and an annotation keeps its row
`id` as the target of `connections`' foreign keys. Alongside it, an annotation
carries **`client_id uuid`** (`crypto.randomUUID()`), and *that* is the name
every surface outside the table uses — the reader, the outbox, the pull feed,
the harness. A mark has a stable identity before the server has ever seen it,
which is what makes an offline create durable and its push idempotent.

The deviation from the first draft, recorded: marks were to *become* the uuid
table key. They did not. Keeping `id bigint` left `connections`' FKs untouched
and avoided a destructive rewrite for existing rows; `client_id` is the sync
identity and `id` is internal. If `connections` ever needs to be addressed by
client id (it does not today), the FKs move then.

## The outbox

Every local mutation writes the store and appends one row. The store is the
truth; the outbox is the retry log.

```ts
interface OutboxRow {
  seq?: number;                 // autoIncrement — the local order
  id: string;                   // client uuid — the idempotency key
  entityType: "annotation" | "document";
  entityId: string;
  op: "create" | "patch" | "delete";
  payload: Record<string, unknown>;
  createdAt: number;
  attempts: number;
}
```

Flush: batch (≤100) → `POST /api/v1/sync/push` → server applies idempotently by
`id` → returns applied ids and the new cursor → delete those rows. On failure,
increment `attempts` and retry on the next trigger; the row survives reload,
which is the whole point. Triggers: on mutation, on `online`, on focus, on a 30s
interval.

The one rule, and the thing that keeps two devices from fighting: **a row
carries the change, never a snapshot of the row.** A progress tick queues
`readProgress` alone, so it cannot drag `readState` along and overwrite an
archive made on another device. One mutation, one row — the same as marks.
Reconstructing a full row at flush time is what made a stray tick both block
and clobber an archive, and it is gone.

On the pull side the rule holds field by field: a server row replaces the local
one in full, except for the fields this device has an unsent change for. That is
what lets an archive from another device land even while a progress tick is
still queued here.

Idempotency is the robustness property. A retried push must not double-create,
so the server upserts on the client id. A per-mutation rejection the server will
never accept is dropped after a few attempts with a loud log; a transient
failure throws and the whole step retries on the next trigger. The reader is
never asked to act — the only status shown is whether the browser is offline.

## The pull

Single user, thousands of documents — a cursor feed is enough; no WebSocket.

```
GET /api/v1/sync/pull?since=<cursor>
→ { cursor, changed: { items, annotations }, deleted: [...] }
```

Cursor is `(updatedAt, id)`, monotonic per row. Every table needs `updatedAt`;
deletes need a marker (`deletedAt`) so the client learns about them — the one
for documents is `hiddenAt`: a soft-hide rides the change feed as `hidden`, and
every client drops the row.

**The contract, three rules.** Together they are why a device cannot keep a row
the server no longer has:

1. **Never hard-delete a synced row.** A hard SQL delete is invisible to the
   feed and leaves the row on every device that already pulled it. A row is
   marked (`hiddenAt`, `deletedAt`) instead, and the feed reports the removal.
2. **Every update moves `updated_at`.** The feed is the only way a device learns
   about a change, so a write that leaves the column alone is invisible to every
   device that pulled past it. The app sets it; a trigger
   (`0022_sync_touch_updated_at`) sets it on every update to `documents` and
   `annotations` too, so the rule holds even for a write that forgets, a manual
   edit, or a future endpoint.
3. **A device reconciles on open, and again whenever it returns to the
   foreground.** The first two rules keep the feed complete; this is the
   backstop for when they are broken anyway — a restore, a row removed by hand,
   a bug. Opening the app pulls everything from the beginning and deletes any
   local row the server did not return, so a stale row repairs itself the moment
   the reader opens the app: no one is asked to do anything, and there is no
   window in which the library is quietly wrong. A full pull is a page of
   metadata, not a page of text, so it is cheap enough on open. Two
   things keep it safe: it walks from the beginning and not from the cursor,
   because pruning against a prefix deletes live rows; and it prunes only after
   a walk that reached the end, for the same reason. A cursor pull cannot report
   a deleted row, and an installed app can stay open for days, so the open is
   not enough on its own. A foreground return reconciles too, at most once an
   hour, and the same hourly clock runs in a long-lived window. Between those, a
   return to the app is a cheap cursor pull, which covers edits. A failed pass
   retries on the next trigger, so the reader is never asked to do anything; the
   only status the app shows is `offline`, which says the browser has no network
   and clears itself when it comes back.

Boot order is "render from disk, verify in the background", not the conventional
"authenticate, then fetch, then render":

1. Read `items` from IndexedDB → render the library. No spinner.
2. Kick off `pull?since=cursor` in the background → apply deltas.
3. The first sync that 401s → sign out. Auth is assumed from local state and
   verified by the request that follows, never by a blocking `/me`.

## Guest to account

A visitor's library lives in `curio-guest`, the same shape as a signed-in one.
Sign-up moves it into the account in `apps/web/src/lib/local/migrate.ts`.

```mermaid
flowchart LR
    G[("curio-guest")] --> L["saved lists<br/>re-read by slug"]
    G --> P["pasted links<br/>POST /library/import"]
    G --> M["marks<br/>remapped by URL"]
    L --> A[("curio-&lt;uid&gt;")]
    P --> A
    M --> A
```

Three rules make it durable rather than a best-effort spinner:

- **The run's state is a row** (`meta` key `guest.migration`) written as work
  lands. A reload, a crash or a closed tab resumes; it does not restart blind.
- **Every step is idempotent.** Lists by slug, links by URL, marks by client id.
  A resumed run finds what is already there and moves only the rest.
- **The guest stores are dropped only on a clean finish.** Anything that could
  not be moved keeps them, the row says `partial`, and the reader is offered a
  retry. "Still on this device" is then true, not a toast line contradicted by
  the drop that follows it.

Speed is concurrency: `saveList` runs its pieces three at a time, and
`POST /api/v1/library/import` runs pasted links server-side, so a library of
thirty is a handful of round trips rather than one per article.

## What we keep versus retire

| Keep | Retire |
| :--- | :--- |
| TanStack Query for **server-only** reads: search, topics, ask, connections | `@tanstack/react-query-persist-client` and `apps/web/src/lib/persist.ts` |
| Radix, the design system, the shell | the single serialized `cache` row |
| Postgres as source of truth | the four hand-written optimistic `onMutate`/`onError`/`onSettled` triples |

Local entities are read with Dexie's `useLiveQuery`, so a write repaints the
component without an `invalidateQueries` dance. Server-only reads stay in Query
and stay unpersisted.

## Deliberately not built

- **CRDTs / Yjs / WebSocket deltas.** Multi-client realtime is for a shared
  workspace; Curio has one reader. `pull` on focus is enough.
- **Per-property observables.** Re-rendering a single field of a single row is
  for a live collaborative list. A reading list is coarse-grained; a React
  re-render is fine.
- **A second store library.** Dexie is already the dependency and already the
  IndexedDB base.

## Migration

Each step ships alone.

| # | Step | State |
| :-- | :--- | :--- |
| 1 | **Spec** — this file; link it from `ARCHITECTURE.md`. | in review |
| 2 | **Schema** — `client_id uuid unique` + `updated_at` on annotations; `deletedAt` marks deletes on annotations. | **done** |
| 3 | **API** — `POST /api/v1/sync/push` (batch, idempotent), `GET /api/v1/sync/pull`; in `packages/api-client`. | **done** |
| 4a | **Web store, marks** — the `curio-<uid>` DB, the outbox, the sync loop; the reader's marks read from IDB and write through the outbox. | **done** |
| 4b | **Web store, items** — the library list, counts, read state and star read from IDB. | **done** |
| 4c | **Content cache** — `curio-content-<uid>` holds document bodies, LRU-evicted; cache-first reads and lazy prefetch. | **done** |
| 5 | **Retire** `apps/web/src/lib/persist.ts` and the persist providers. | **done** |
| 6 | **Offline shell** — a service worker caches the shell and the hashed build assets. | **done** |

Where the build stands: the library list, read state, star, and marks are local
truth — written to IndexedDB, durable offline, pushed idempotently on reconnect,
and pulled with deletes from another device. An opened document's body is
cached, so it reads offline and reopens without a request. Identity is seeded
from the last successful answer, so an offline cold start renders the app
instead of the sign-in screen. TanStack Query keeps only what has no local copy
(search, the agent, topics, connections). The service worker caches the shell, so
the app boots with no network at all; the theme is set by an inline script
before paint, so the offline shell is already the right colour.

One honesty note: the list filters are an in-memory scan over the `items` store,
not an index seek. It is already local (no request, no network), which is the
win; the store carries the indexes (`readState`, `favorite`, `kind`, `addedAt`)
to move the common filters onto them when the library is large enough
for it to matter.
