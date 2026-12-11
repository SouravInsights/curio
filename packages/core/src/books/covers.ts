import { and, eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { bookCovers, documents } from "@curio/core/db/schema";
import type { BookCover } from "@curio/core/books/metadata";

/**
 * Store and load the cover a book's own file carried.
 *
 * One row per book, the image as it came. Writing also flips `documents.has_cover`,
 * which is the only thing the list feed carries: the bytes are served from their
 * own route so a list pull is never an image transfer.
 */

/** Save a cover, replacing any earlier one for the same book. */
export async function saveCover(documentId: number, cover: BookCover): Promise<void> {
  await db
    .insert(bookCovers)
    .values({ documentId, mediaType: cover.mediaType, data: cover.data })
    .onConflictDoUpdate({
      target: bookCovers.documentId,
      set: { mediaType: cover.mediaType, data: cover.data },
    });
  await db.update(documents).set({ hasCover: true }).where(eq(documents.id, documentId));
}

/** The cover bytes for a document in this library, or null when it has none. */
export async function loadCover(
  libraryId: number,
  documentId: number,
): Promise<{ mediaType: string; data: Uint8Array } | null> {
  const [row] = await db
    .select({ mediaType: bookCovers.mediaType, data: bookCovers.data })
    .from(bookCovers)
    .innerJoin(documents, eq(documents.id, bookCovers.documentId))
    .where(and(eq(bookCovers.documentId, documentId), eq(documents.libraryId, libraryId)))
    .limit(1);
  return row ? { mediaType: row.mediaType, data: row.data } : null;
}
