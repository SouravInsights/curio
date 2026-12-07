import { asc, eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { annotations, documents } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";

/**
 * Everything the reader owns, in one object, for a download.
 *
 * Documents carry their full markdown, so the export stands alone: the reading
 * text, the notes, the marks and the reading state. It is the reader's data, and
 * leaving should not have to mean losing it.
 */
export async function exportLibrary(scope: Scope) {
  const docs = await db
    .select({
      id: documents.id,
      title: documents.title,
      url: documents.url,
      site: documents.site,
      author: documents.author,
      kind: documents.kind,
      summary: documents.summary,
      wordCount: documents.wordCount,
      readState: documents.readState,
      favorite: documents.favorite,
      addedAt: documents.addedAt,
      markdown: documents.markdown,
    })
    .from(documents)
    .where(eq(documents.libraryId, scope.libraryId))
    .orderBy(asc(documents.addedAt));

  const marks = await db
    .select({
      documentId: annotations.documentId,
      kind: annotations.kind,
      quote: annotations.quote,
      body: annotations.body,
      hue: annotations.hue,
      startLine: annotations.startLine,
      endLine: annotations.endLine,
      updatedAt: annotations.updatedAt,
    })
    .from(annotations)
    .where(eq(annotations.libraryId, scope.libraryId))
    .orderBy(asc(annotations.updatedAt));

  return { exportedAt: new Date().toISOString(), documents: docs, annotations: marks };
}
