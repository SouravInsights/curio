import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { annotations, documents, libraries } from "@curio/core/db/schema";
import { webExternalId } from "@curio/core/platform/identity";
import type { Scope } from "@curio/core/account/scope";

/**
 * The cross-reader aggregate: which spans other readers marked, and the public
 * feed over them.
 *
 * Reads only. Nothing here writes a mark; it counts the marks that already
 * exist, for a reader who shared them.
 */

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
    eq(documents.visibility, "library"),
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
  const handles = await contributorHandles(
    opts.externalId,
    opts.excludeLibraryId,
    opts.contentHash,
  );
  return rows.map((row) => ({
    quote: row.quote,
    occurrence: row.occurrence,
    readers: row.readers,
    handles: handles.get(`${row.anchorKey}|${row.occurrence}`) ?? [],
  }));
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

/** The handles behind a document's spans, keyed the way the spans are. */
async function contributorHandles(
  externalId: string,
  excludeLibraryId: number | null,
  contentHash: string | null,
): Promise<Map<string, string[]>> {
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

  const out = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.handle) continue;
    const key = `${row.anchorKey}|${row.occurrence}`;
    const list = out.get(key) ?? [];
    if (list.length < HANDLES_PER_SPAN && !list.includes(row.handle)) list.push(row.handle);
    out.set(key, list);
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
