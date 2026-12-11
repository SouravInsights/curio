import { and, eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { bookCovers, bookSections, documents, passages } from "@curio/core/db/schema";
import { addDocument } from "@curio/core/ingest/add";
import { saveCover } from "@curio/core/books/covers";

/**
 * A shared book into another library.
 *
 * The EPUB is not kept: `importBook` converts it, hashes it for identity, and
 * discards it. What remains is the reading — the markdown, the chapters, the
 * cover, and the passages once the pipeline has run. So accepting a shared book
 * clones those rows. Nothing is re-uploaded and nothing is re-converted, which
 * is also why the recipient does not need the file, a key, or a second pass
 * through anydoc.
 *
 * Identity is the file's hash (`book:<sha256>`), the same one an import mints,
 * so a clone lands on the row the reader already has rather than beside it.
 */
export async function copyBook(input: {
  fromDocumentId: number;
  toLibraryId: number;
  /** The sharer's handle, recorded as the clone's provenance. */
  handle: string;
}): Promise<{ id: number; created: boolean } | null> {
  const [source] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, input.fromDocumentId), eq(documents.kind, "book")))
    .limit(1);
  if (!source) return null;

  const { id, created } = await addDocument(input.toLibraryId, {
    kind: "book",
    externalId: source.externalId,
    title: source.title,
    author: source.author || undefined,
    description: source.description || undefined,
    publisher: source.publisher ?? undefined,
    publishedYear: source.publishedYear ?? undefined,
    language: source.language ?? undefined,
    isbn: source.isbn ?? undefined,
    markdown: source.markdown ?? undefined,
    readStatus: source.readStatus,
    wordCount: source.wordCount ?? undefined,
    contentHash: source.contentHash ?? undefined,
    converterVersion: source.converterVersion ?? undefined,
    sourceHandle: input.handle,
    origin: "share",
  });

  // A reader who already had the file keeps their own copy: their marks, their
  // summary, their place. A clone only fills a row that did not exist.
  if (!created) return { id, created };

  // The derived fields `addDocument` does not carry, so the clone reads like a
  // book that was here all along rather than one waiting on the pipeline.
  await db
    .update(documents)
    .set({
      summary: source.summary,
      topics: source.topics,
      questions: source.questions,
      promptVersion: source.promptVersion,
    })
    .where(eq(documents.id, id));

  await copySections(source.id, id);
  await copyCover(source.id, id);
  await copyPassages(source.id, id);

  return { id, created };
}

/** A book's chapters, line ranges and all. The text is the markdown, already copied. */
async function copySections(fromId: number, toId: number): Promise<void> {
  const rows = await db
    .select({
      idx: bookSections.idx,
      title: bookSections.title,
      startLine: bookSections.startLine,
      endLine: bookSections.endLine,
      wordCount: bookSections.wordCount,
    })
    .from(bookSections)
    .where(eq(bookSections.documentId, fromId));
  if (!rows.length) return;
  await db.insert(bookSections).values(rows.map((row) => ({ documentId: toId, ...row })));
}

/** The cover bytes. `saveCover` also flips `has_cover` on the new row. */
async function copyCover(fromId: number, toId: number): Promise<void> {
  const [cover] = await db
    .select({ mediaType: bookCovers.mediaType, data: bookCovers.data })
    .from(bookCovers)
    .where(eq(bookCovers.documentId, fromId))
    .limit(1);
  if (!cover) return;
  await saveCover(toId, { mediaType: cover.mediaType, data: cover.data });
}

/**
 * The passages, vectors included, so the clone is searchable and citable at
 * once with no model call. Absent when the sharer never ran help on the book,
 * and then the recipient's own pipeline writes them the way it already does.
 */
async function copyPassages(fromId: number, toId: number): Promise<void> {
  const rows = await db
    .select({
      idx: passages.idx,
      content: passages.content,
      tokenCount: passages.tokenCount,
      unitType: passages.unitType,
      heading: passages.heading,
      startOffset: passages.startOffset,
      endOffset: passages.endOffset,
      startLine: passages.startLine,
      endLine: passages.endLine,
      embedding: passages.embedding,
    })
    .from(passages)
    .where(eq(passages.documentId, fromId));
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += 50) {
    await db
      .insert(passages)
      .values(rows.slice(i, i + 50).map((row) => ({ documentId: toId, ...row })));
  }
}
