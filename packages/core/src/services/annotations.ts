import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { annotations, connections, documents, libraries } from "@curio/core/db/schema";
import { webExternalId } from "@curio/core/lib/identity";
import type { Scope } from "./scope";
import { afterCursor, cursorTimestamp, formatCursor, parseCursor } from "./cursor";

/**
 * Marks, and the two ways they are written.
 *
 * The app writes through the outbox — the browser already holds the row, and
 * this module only has to make the server agree (`upsertAnnotation`,
 * `deleteAnnotation` by `client_id`). The agent and the harness write straight
 * through `saveAnnotation`, which mints the `client_id` server-side.
 *
 * A mark is never hard-deleted: `deleteAnnotation` writes a tombstone, so a
 * client that was asleep still learns the mark is gone on its next pull.
 */

/** Which documents a mark search reaches: the library, the archive, or both. */
export type MarkScope = "library" | "archived" | "all";

/**
 * The reader's marks. With a `query`, match on quote or body; with a
 * `documentId`, all of one document's marks; with neither, the most recent
 * marks in the library. A tool call can combine them.
 *
 * `archived` decides whether marks on archived documents are reached. The
 * default is the library, the same as the reading list — an archived document's
 * marks are still the reader's, but they do not come back unless asked for.
 * Hidden (deleted) documents are never reached.
 */
export async function searchAnnotations(
  scope: Scope,
  opts: {
    query?: string;
    documentId?: number;
    limit?: number;
    archived?: MarkScope;
  } = {},
) {
  const limit = opts.limit ?? 20;
  const where = [
    eq(annotations.libraryId, scope.libraryId),
    sql`${annotations.deletedAt} is null`,
    isNull(documents.hiddenAt),
  ];
  const archived = opts.archived ?? "library";
  if (archived === "library") where.push(ne(documents.readState, "archived"));
  else if (archived === "archived") where.push(eq(documents.readState, "archived"));
  if (opts.documentId) where.push(eq(annotations.documentId, opts.documentId));
  const q = opts.query?.trim();
  if (q) {
    const like = `%${q}%`;
    where.push(or(ilike(annotations.quote, like), ilike(annotations.body, like))!);
  }
  return db
    .select({
      clientId: annotations.clientId,
      documentId: annotations.documentId,
      title: documents.title,
      url: documents.url,
      kind: annotations.kind,
      quote: annotations.quote,
      body: annotations.body,
      hue: annotations.hue,
      startLine: annotations.startLine,
      endLine: annotations.endLine,
    })
    .from(annotations)
    .innerJoin(documents, eq(documents.id, annotations.documentId))
    .where(and(...where))
    .orderBy(desc(annotations.createdAt))
    .limit(limit);
}

/**
 * Write a highlight or a note onto a document span, minting the identity here.
 * The agent and the harness path — the app supplies its own `client_id`.
 */
export async function saveAnnotation(
  scope: Scope,
  input: {
    documentId: number;
    quote?: string;
    body?: string;
    startLine?: number;
    endLine?: number;
    hue?: number;
    kind?: "highlight" | "note";
  },
) {
  const [row] = await db
    .insert(annotations)
    .values({
      documentId: input.documentId,
      libraryId: scope.libraryId,
      kind: input.kind ?? (input.body ? "note" : "highlight"),
      quote: input.quote ?? "",
      body: input.body ?? "",
      startLine: input.startLine,
      endLine: input.endLine,
      hue: input.hue ?? 3,
    })
    .returning({ id: annotations.id, clientId: annotations.clientId });
  return row!;
}

export interface AnnotationInput {
  clientId: string;
  documentId: number;
  kind?: "highlight" | "note";
  quote?: string;
  prefix?: string;
  suffix?: string;
  occurrence?: number;
  hue?: number;
  body?: string;
  startLine?: number;
  endLine?: number;
  stale?: boolean;
}

/**
 * The app's write: idempotent on `client_id`.
 *
 * A retried push must not create a second mark, so this is an upsert, not an
 * insert. `setWhere` pins the update to the caller's own library — a `client_id`
 * minted by someone else can never be rewritten through this path.
 */
export async function upsertAnnotation(scope: Scope, input: AnnotationInput) {
  const [row] = await db
    .insert(annotations)
    .values({
      clientId: input.clientId,
      documentId: input.documentId,
      libraryId: scope.libraryId,
      kind: input.kind ?? (input.body ? "note" : "highlight"),
      quote: input.quote ?? "",
      prefix: input.prefix ?? "",
      suffix: input.suffix ?? "",
      occurrence: input.occurrence ?? 0,
      body: input.body ?? "",
      startLine: input.startLine,
      endLine: input.endLine,
      hue: input.hue ?? 3,
      stale: input.stale ?? false,
    })
    .onConflictDoUpdate({
      target: annotations.clientId,
      set: {
        kind: sql`excluded.kind`,
        quote: sql`excluded.quote`,
        prefix: sql`excluded.prefix`,
        suffix: sql`excluded.suffix`,
        occurrence: sql`excluded.occurrence`,
        body: sql`excluded.body`,
        startLine: sql`excluded.start_line`,
        endLine: sql`excluded.end_line`,
        hue: sql`excluded.hue`,
        stale: sql`excluded.stale`,
        deletedAt: sql`null`,
        updatedAt: sql`now()`,
      },
      setWhere: eq(annotations.libraryId, scope.libraryId),
    })
    .returning({ id: annotations.id, clientId: annotations.clientId });
  return row ?? null;
}

/** Recolour a mark, by its client identity. */
export async function recolorAnnotation(scope: Scope, clientId: string, hue: number) {
  await db
    .update(annotations)
    .set({ hue, updatedAt: new Date() })
    .where(and(eq(annotations.clientId, clientId), eq(annotations.libraryId, scope.libraryId)));
}

/** Erase a mark — a tombstone, never a row delete. */
export async function deleteAnnotation(scope: Scope, clientId: string) {
  await db
    .update(annotations)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(annotations.clientId, clientId), eq(annotations.libraryId, scope.libraryId)));
}

/**
 * Draw an edge between two documents — the agent's "these two connect".
 *
 * Annotation endpoints of an edge name a mark by its client id; they are
 * resolved to the server row here so the FK stays a bigint.
 */
export async function connectDocuments(
  scope: Scope,
  input: {
    fromDocumentId: number;
    toDocumentId: number;
    kind?: string;
    note?: string;
    fromAnnotationId?: string;
    toAnnotationId?: string;
  },
) {
  const resolved = await resolveAnnotationIds(scope, [
    input.fromAnnotationId,
    input.toAnnotationId,
  ]);
  const [row] = await db
    .insert(connections)
    .values({
      libraryId: scope.libraryId,
      fromDocumentId: input.fromDocumentId,
      toDocumentId: input.toDocumentId,
      kind: input.kind ?? "related",
      note: input.note ?? "",
      fromAnnotationId: input.fromAnnotationId ? (resolved.get(input.fromAnnotationId) ?? null) : null,
      toAnnotationId: input.toAnnotationId ? (resolved.get(input.toAnnotationId) ?? null) : null,
    })
    .returning({ id: connections.id });
  return row!;
}

async function resolveAnnotationIds(scope: Scope, clientIds: (string | undefined)[]) {
  const wanted = clientIds.filter((id): id is string => Boolean(id));
  const out = new Map<string, number>();
  if (!wanted.length) return out;
  const rows = await db
    .select({ id: annotations.id, clientId: annotations.clientId })
    .from(annotations)
    .where(and(eq(annotations.libraryId, scope.libraryId), inArray(annotations.clientId, wanted)));
  for (const row of rows) out.set(row.clientId, row.id);
  return out;
}

/** Documents that cite or are cited by a document, for the connect tool. */
export async function connectionsFor(scope: Scope, documentId: number) {
  const rows = await db
    .select({
      id: connections.id,
      fromDocumentId: connections.fromDocumentId,
      toDocumentId: connections.toDocumentId,
      kind: connections.kind,
      note: connections.note,
    })
    .from(connections)
    .where(
      and(
        eq(connections.libraryId, scope.libraryId),
        or(eq(connections.fromDocumentId, documentId), eq(connections.toDocumentId, documentId)),
      ),
    )
    .limit(50);

  const ids = new Set<number>();
  for (const row of rows) {
    if (row.fromDocumentId !== documentId) ids.add(row.fromDocumentId);
    if (row.toDocumentId !== documentId) ids.add(row.toDocumentId);
  }
  const others = ids.size
    ? await db
        .select({ id: documents.id, title: documents.title, url: documents.url })
        .from(documents)
        .where(inArray(documents.id, [...ids]))
    : [];

  return { edges: rows, documents: others };
}

/** Turn this reader's highlights off (or on) for every aggregate. */
export async function setShareHighlights(scope: Scope, share: boolean): Promise<void> {
  await db
    .update(libraries)
    .set({ shareHighlights: share })
    .where(eq(libraries.id, scope.libraryId));
}

/** Whether this reader's highlights join the public counts. */
export async function getShareHighlights(scope: Scope): Promise<boolean> {
  const [row] = await db
    .select({ share: libraries.shareHighlights })
    .from(libraries)
    .where(eq(libraries.id, scope.libraryId))
    .limit(1);
  return row?.share ?? true;
}

// ── reader highlights ────────────────────────────────────────────────────────

/**
 * A span other readers marked, in the shape the reader layer draws it.
 *
 * The anchor is the same `(quote, occurrence)` a mark stores, so the engine
 * places it with the machinery it already has. `readers` counts libraries, not
 * rows: one reader who marked a line twice is one reader.
 */
export interface ReaderHighlight {
  quote: string;
  occurrence: number;
  /** How many other readers marked this span. The viewer is not counted. */
  readers: number;
  /** Their handles, for readers who already publish. Capped; often empty. */
  handles: string[];
  /**
   * How many of those readers have a handle at all. `handles` is capped, so this
   * is what tells the reader whether the list they see is all of them.
   */
  named: number;
}

/** A marked line in the public feed: the span, and the piece it came from. */
export interface FeedHighlight {
  externalId: string;
  quote: string;
  occurrence: number;
  readers: number;
  title: string;
  url: string | null;
  site: string;
  author: string;
}

/** Handles shown per span before the list is cut. */
const HANDLES_PER_SPAN = 3;

/** Who is behind one span: the handles to show, and how many readers have one. */
interface Contributors {
  handles: string[];
  named: number;
}

/**
 * What may enter any aggregate.
 *
 * A plain highlight, alive, on a document that is not hidden, by a reader who
 * has not turned sharing off. A note fails on `kind` and on `body`: the reader's
 * own words are never part of a count.
 */
function shareable() {
  return [
    eq(annotations.kind, "highlight"),
    eq(annotations.body, ""),
    isNull(annotations.deletedAt),
    isNull(documents.hiddenAt),
    eq(libraries.shareHighlights, true),
  ];
}

/**
 * The aggregate over one article's copies: the spans, with their readers.
 *
 * `excludeLibraryId` leaves out the reader who is looking at it, whose own marks
 * are already drawn in their own colours. `contentHash` narrows to one
 * extraction, which is what makes a returned quote a literal substring of the
 * text on screen. A caller with no copy of its own passes null and the client
 * drops whatever does not land.
 */
async function aggregateSpans(opts: {
  externalId: string;
  contentHash: string | null;
  excludeLibraryId: number | null;
  limit: number;
}): Promise<ReaderHighlight[]> {
  const where = [...shareable(), eq(documents.externalId, opts.externalId)];
  if (opts.excludeLibraryId !== null) where.push(ne(annotations.libraryId, opts.excludeLibraryId));
  if (opts.contentHash) where.push(eq(documents.contentHash, opts.contentHash));

  const rows = await db
    .select({
      anchorKey: annotations.anchorKey,
      occurrence: annotations.occurrence,
      quote: sql<string>`min(${annotations.quote})`,
      readers: sql<number>`count(distinct ${annotations.libraryId})::int`,
    })
    .from(annotations)
    .innerJoin(documents, eq(documents.id, annotations.documentId))
    .innerJoin(libraries, eq(libraries.id, annotations.libraryId))
    .where(and(...where))
    .groupBy(annotations.anchorKey, annotations.occurrence)
    .orderBy(asc(annotations.occurrence), asc(annotations.anchorKey))
    .limit(opts.limit);

  if (!rows.length) return [];
  const contributors = await contributorHandles(
    opts.externalId,
    opts.excludeLibraryId,
    opts.contentHash,
  );
  return rows.map((row) => {
    const who = contributors.get(`${row.anchorKey}|${row.occurrence}`);
    return {
      quote: row.quote,
      occurrence: row.occurrence,
      readers: row.readers,
      handles: who?.handles ?? [],
      named: who?.named ?? 0,
    };
  });
}

/**
 * The reader layer for one document: every span another reader marked.
 *
 * Scoped by the viewer's own copy, because that copy names both keys the
 * aggregate needs — the article (`external_id`) and the extraction
 * (`content_hash`). The hash is what makes a returned quote a literal substring
 * of the text on screen; a quote from a different extraction of the same URL
 * would be dropped by the engine's exact-match placement.
 */
export async function readerHighlights(
  scope: Scope,
  documentId: number,
  limit = 200,
): Promise<ReaderHighlight[]> {
  const [doc] = await db
    .select({ externalId: documents.externalId, contentHash: documents.contentHash })
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.libraryId, scope.libraryId)))
    .limit(1);
  if (!doc) return [];
  return aggregateSpans({
    externalId: doc.externalId,
    contentHash: doc.contentHash,
    excludeLibraryId: scope.libraryId,
    limit,
  });
}

/**
 * The same aggregate for a reader with no library copy — a guest.
 *
 * The URL is the only identity a guest has: their reading never reaches the
 * server, so there is no document row and no extraction to match on. Spans from
 * a different extraction of the same page may not land in their text, and the
 * engine drops those, which is what it already does with a lost mark.
 */
export async function readerHighlightsByUrl(
  url: string,
  limit = 200,
): Promise<ReaderHighlight[]> {
  return aggregateSpans({
    externalId: webExternalId(url),
    contentHash: null,
    excludeLibraryId: null,
    limit,
  });
}

/**
 * The handles behind a document's spans, keyed the way the spans are.
 *
 * `named` counts every reader with a handle, while `handles` stops at
 * `HANDLES_PER_SPAN`. Both are needed: the count is what lets the reader say
 * "and two more" truthfully, and it cannot be derived from a capped list. A
 * reader who marked the same span twice counts once.
 */
async function contributorHandles(
  externalId: string,
  excludeLibraryId: number | null,
  contentHash: string | null,
): Promise<Map<string, Contributors>> {
  const where = [...shareable(), eq(documents.externalId, externalId), isNotNull(libraries.handle)];
  if (excludeLibraryId !== null) where.push(ne(annotations.libraryId, excludeLibraryId));
  if (contentHash) where.push(eq(documents.contentHash, contentHash));

  const rows = await db
    .select({
      anchorKey: annotations.anchorKey,
      occurrence: annotations.occurrence,
      handle: libraries.handle,
    })
    .from(annotations)
    .innerJoin(documents, eq(documents.id, annotations.documentId))
    .innerJoin(libraries, eq(libraries.id, annotations.libraryId))
    .where(and(...where));

  const bySpan = new Map<string, { seen: Set<string>; handles: string[] }>();
  for (const row of rows) {
    if (!row.handle) continue;
    const key = `${row.anchorKey}|${row.occurrence}`;
    const entry = bySpan.get(key) ?? { seen: new Set<string>(), handles: [] };
    if (entry.seen.has(row.handle)) continue;
    entry.seen.add(row.handle);
    if (entry.handles.length < HANDLES_PER_SPAN) entry.handles.push(row.handle);
    bySpan.set(key, entry);
  }

  const out = new Map<string, Contributors>();
  for (const [key, entry] of bySpan) {
    out.set(key, { handles: entry.handles, named: entry.seen.size });
  }
  return out;
}

/**
 * The public feed: the marked lines across everything, most-marked first.
 *
 * Not scoped to a reader and not filtered by extraction — a feed groups by the
 * article, not by one copy of it, so the title and the quote are the most common
 * of the copies rather than any one reader's. Built for Discover; nothing renders
 * it yet.
 */
export async function highlightsFeed(limit = 30): Promise<FeedHighlight[]> {
  const rows = await db
    .select({
      externalId: documents.externalId,
      quote: sql<string>`min(${annotations.quote})`,
      occurrence: annotations.occurrence,
      readers: sql<number>`count(distinct ${annotations.libraryId})::int`,
      title: sql<string>`min(${documents.title})`,
      url: sql<string | null>`min(${documents.url})`,
      site: sql<string>`min(${documents.site})`,
      author: sql<string>`min(${documents.author})`,
    })
    .from(annotations)
    .innerJoin(documents, eq(documents.id, annotations.documentId))
    .innerJoin(libraries, eq(libraries.id, annotations.libraryId))
    .where(and(...shareable()))
    .groupBy(documents.externalId, annotations.anchorKey, annotations.occurrence)
    .orderBy(
      desc(sql`count(distinct ${annotations.libraryId})`),
      desc(sql`max(${annotations.updatedAt})`),
    )
    .limit(limit);
  return rows;
}

// ── the sync feed ─────────────────────────────────────────────────────────────

/** One row of the pull, plus the precise cursor built from it. */
export interface AnnotationChange {
  clientId: string;
  documentId: number;
  kind: "highlight" | "note";
  quote: string;
  prefix: string;
  suffix: string;
  occurrence: number;
  hue: number;
  body: string;
  startLine: number | null;
  endLine: number | null;
  stale: boolean;
  deleted: boolean;
  updatedAt: number;
}

/**
 * Changes in a library, ordered by `(updated_at, id)`.
 *
 * The cursor is opaque and carries Postgres's own microsecond timestamp, so two
 * rows written in the same millisecond can never be skipped or replayed
 * forever. Row comparison keeps it on the `(library_id, updated_at, id)` index.
 */
export async function pullAnnotations(
  scope: Scope,
  cursor: string | null,
  limit = 500,
): Promise<{ changes: AnnotationChange[]; cursor: string | null; hasMore: boolean }> {
  const parsed = parseCursor(cursor);
  const rows = await db
    .select({
      id: annotations.id,
      clientId: annotations.clientId,
      documentId: annotations.documentId,
      kind: annotations.kind,
      quote: annotations.quote,
      prefix: annotations.prefix,
      suffix: annotations.suffix,
      occurrence: annotations.occurrence,
      hue: annotations.hue,
      body: annotations.body,
      startLine: annotations.startLine,
      endLine: annotations.endLine,
      stale: annotations.stale,
      deletedAt: annotations.deletedAt,
      updatedAt: annotations.updatedAt,
      cursorTs: cursorTimestamp(annotations.updatedAt),
    })
    .from(annotations)
    .where(and(eq(annotations.libraryId, scope.libraryId), afterCursor(annotations.updatedAt, annotations.id, parsed)))
    .orderBy(asc(annotations.updatedAt), asc(annotations.id))
    .limit(limit);

  let next = cursor;
  const changes: AnnotationChange[] = rows.map((row) => {
    next = formatCursor(row.cursorTs, row.id);
    return {
    clientId: row.clientId,
    documentId: row.documentId,
    kind: row.kind as "highlight" | "note",
    quote: row.quote,
    prefix: row.prefix,
    suffix: row.suffix,
    occurrence: row.occurrence,
    hue: row.hue,
    body: row.body,
    startLine: row.startLine,
    endLine: row.endLine,
    stale: row.stale,
    deleted: row.deletedAt !== null,
    updatedAt: row.updatedAt.getTime(),
    };
  });

  return { changes, cursor: next, hasMore: rows.length === limit };
}
