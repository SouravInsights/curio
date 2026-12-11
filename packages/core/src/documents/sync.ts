import { and, asc, eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { documents } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";
import { afterCursor, cursorTimestamp, formatCursor, parseCursor } from "@curio/core/documents/cursor";

/**
 * The pull feed: what changed in a library since a cursor, and the one patch the
 * client is allowed to write back.
 */

/**
 * The list-row projection the client keeps locally.
 *
 * A change is one of two things. A **row** is a document the client should hold.
 * A **removal** is a document it must delete: either the row was hidden, or it
 * stopped being a library item (the agent's own rows, `visibility = 'agent'`).
 * A removal carries no content — the client only deletes the row, and an agent
 * row's content has no business travelling to the browser.
 *
 * The feed reports the removal for a row that leaves the library, which is what
 * makes a device that already had it delete it. Filtering those rows out instead
 * is the bug that strands a copy on one device forever.
 */
export type DocumentChange =
  | { id: number; hidden: true; updatedAt: number }
  | {
      id: number;
      hidden: false;
      externalId: string;
      title: string;
      url: string | null;
      site: string;
      author: string;
      /** The bibliographic fields a book carries; null on everything else. */
      publisher: string | null;
      publishedYear: number | null;
      language: string | null;
      /** Whether a cover image is stored; the bytes are fetched from its route. */
      hasCover: boolean;
      kind: string;
      readState: string;
      favorite: boolean;
      readProgress: number;
      lastReadAt: number | null;
      summary: string | null;
      topics: string[] | null;
      questions: string[] | null;
      wordCount: number | null;
      /** The handle a saved list came from, for the row's provenance line. */
      sourceHandle: string | null;
      addedAt: number;
      updatedAt: number;
    };

/** Documents changed since a cursor — the library list's pull feed. */
export async function pullDocuments(
  scope: Scope,
  cursor: string | null,
  limit = 500,
): Promise<{ changes: DocumentChange[]; cursor: string | null; hasMore: boolean }> {
  const parsed = parseCursor(cursor);
  // Every row in the library, not only the ones still shown. A row that stopped
  // being a library item has to appear here as a removal, or the device that
  // already had it never learns. `visibility` is read below, not filtered here.
  const rows = await db
    .select({
      id: documents.id,
      externalId: documents.externalId,
      title: documents.title,
      url: documents.url,
      site: documents.site,
      author: documents.author,
      publisher: documents.publisher,
      publishedYear: documents.publishedYear,
      language: documents.language,
      hasCover: documents.hasCover,
      kind: documents.kind,
      readState: documents.readState,
      favorite: documents.favorite,
      readProgress: documents.readProgress,
      lastReadAt: documents.lastReadAt,
      summary: documents.summary,
      topics: documents.topics,
      questions: documents.questions,
      wordCount: documents.wordCount,
      sourceHandle: documents.sourceHandle,
      addedAt: documents.addedAt,
      hiddenAt: documents.hiddenAt,
      visibility: documents.visibility,
      updatedAt: documents.updatedAt,
      cursorTs: cursorTimestamp(documents.updatedAt),
    })
    .from(documents)
    .where(
      and(
        eq(documents.libraryId, scope.libraryId),
        afterCursor(documents.updatedAt, documents.id, parsed),
      ),
    )
    .orderBy(asc(documents.updatedAt), asc(documents.id))
    .limit(limit);

  let next = cursor;
  const changes: DocumentChange[] = rows.map((row) => {
    next = formatCursor(row.cursorTs, row.id);
    const updatedAt = row.updatedAt.getTime();
    if (row.hiddenAt !== null || row.visibility !== "library") {
      return { id: row.id, hidden: true, updatedAt };
    }
    return {
      id: row.id,
      hidden: false,
      externalId: row.externalId,
      title: row.title,
      url: row.url,
      site: row.site,
      author: row.author,
      publisher: row.publisher,
      publishedYear: row.publishedYear,
      language: row.language,
      hasCover: row.hasCover,
      kind: row.kind,
      readState: row.readState,
      favorite: row.favorite,
      readProgress: row.readProgress,
      lastReadAt: row.lastReadAt ? row.lastReadAt.getTime() : null,
      summary: row.summary,
      topics: row.topics,
      questions: row.questions,
      wordCount: row.wordCount,
      sourceHandle: row.sourceHandle,
      addedAt: row.addedAt.getTime(),
      updatedAt,
    };
  });

  return { changes, cursor: next, hasMore: rows.length === limit };
}

/** Apply the reader's own fields — the only document columns the client writes. */
export async function applyDocumentPatch(
  scope: Scope,
  id: number,
  patch: { readState?: string; favorite?: boolean; readProgress?: number },
): Promise<boolean> {
  const set: {
    readState?: string;
    favorite?: boolean;
    readProgress?: number;
    lastReadAt?: Date;
    updatedAt: Date;
  } = { updatedAt: new Date() };
  if (patch.readState !== undefined) set.readState = patch.readState;
  if (patch.favorite !== undefined) set.favorite = patch.favorite;
  // Progress is written as the reader scrolls; the server stamps the time, so
  // "continue reading" never trusts a device clock.
  if (patch.readProgress !== undefined) {
    set.readProgress = Math.max(0, Math.min(100, Math.round(patch.readProgress)));
    set.lastReadAt = new Date();
  }
  const updated = await db
    .update(documents)
    .set(set)
    .where(and(eq(documents.id, id), eq(documents.libraryId, scope.libraryId)))
    .returning({ id: documents.id });
  // False means no row matched: the id is not in this library. The caller must
  // report that as a failure, or the outbox keeps a patch the server will never
  // accept and the row it names never exists.
  return updated.length > 0;
}
