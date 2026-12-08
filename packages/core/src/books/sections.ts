import { asc, eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { bookSections } from "@curio/core/db/schema";
import { countWords } from "@curio/core/platform/text";
import type { Chapter } from "@curio/core/books/chapters";

/**
 * A book's chapters, stored and read.
 *
 * A row holds a chapter's title, its order, and the lines it covers. The text is
 * not here; it is part of the book's markdown, and the row says which lines are
 * the chapter.
 */

export interface BookSection {
  idx: number;
  title: string;
  startLine: number;
  endLine: number;
  wordCount: number;
}

/** Replace a book's chapters with the given ones. Returns how many were written. */
export async function saveSections(documentId: number, chapters: Chapter[]): Promise<number> {
  await db.delete(bookSections).where(eq(bookSections.documentId, documentId));
  if (!chapters.length) return 0;
  await db.insert(bookSections).values(
    chapters.map((chapter, idx) => ({
      documentId,
      idx,
      title: chapter.title,
      startLine: chapter.startLine,
      endLine: chapter.endLine,
      wordCount: countWords(chapter.markdown),
    })),
  );
  return chapters.length;
}

/** A book's chapters, in reading order. */
export async function listSections(documentId: number): Promise<BookSection[]> {
  return db
    .select({
      idx: bookSections.idx,
      title: bookSections.title,
      startLine: bookSections.startLine,
      endLine: bookSections.endLine,
      wordCount: bookSections.wordCount,
    })
    .from(bookSections)
    .where(eq(bookSections.documentId, documentId))
    .orderBy(asc(bookSections.idx));
}
