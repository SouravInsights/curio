import { and, asc, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { annotations, documents } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";
import { afterCursor, cursorTimestamp, formatCursor, parseCursor } from "@curio/core/documents/cursor";

/**
 * The reader's marks, and the two ways they are written.
 *
 * The app writes through the outbox — the browser already holds the row, and
 * this file only has to make the server agree (`upsertAnnotation`,
 * `deleteAnnotation` by `client_id`). The agent and the harness write straight
 * through `saveAnnotation`, which mints the `client_id` server-side.
 *
 * A mark is never hard-deleted: `deleteAnnotation` only sets `deletedAt`, so a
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
    eq(documents.visibility, "library"),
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

/** Erase a mark — it is marked deleted, never removed from the table. */
export async function deleteAnnotation(scope: Scope, clientId: string) {
  await db
    .update(annotations)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(annotations.clientId, clientId), eq(annotations.libraryId, scope.libraryId)));
}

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
