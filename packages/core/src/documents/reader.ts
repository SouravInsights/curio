import { and, eq, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { annotations, documents } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";

/**
 * What the reader renders: a document with its text and its live marks, and the
 * one span a citation opens.
 */

/** A document with its markdown and live marks — exactly what the reader renders. */
export async function getDocumentForReader(scope: Scope, documentId: number) {
  // Both queries need only the id, so they run together. On a database that is
  // a network hop away, that is one round trip instead of two — and the hop is
  // the whole cost here.
  const [rows, marks] = await Promise.all([
    db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.id, documentId),
          eq(documents.libraryId, scope.libraryId),
          eq(documents.visibility, "library"),
        ),
      )
      .limit(1),
    db
      .select()
      .from(annotations)
      .where(
        and(
          eq(annotations.documentId, documentId),
          eq(annotations.libraryId, scope.libraryId),
          eq(annotations.stale, false),
          sql`${annotations.deletedAt} is null`,
        ),
      )
      .orderBy(annotations.createdAt),
  ]);

  const row = rows[0];
  if (!row) return null;
  return { ...row, annotations: marks };
}

/** Just the stored text, for the reader's content cache. */
export async function getDocumentMarkdown(scope: Scope, documentId: number) {
  const [row] = await db
    .select({ markdown: documents.markdown })
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.libraryId, scope.libraryId),
        eq(documents.visibility, "library"),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Read a span of a document by line numbers. This is the reading harness's
 * `read_file`: a citation points at a span, and this opens it.
 */
export async function readPassage(
  scope: Scope,
  documentId: number,
  startLine?: number,
  endLine?: number,
) {
  const [row] = await db
    .select({ title: documents.title, url: documents.url, markdown: documents.markdown })
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.libraryId, scope.libraryId)))
    .limit(1);
  if (!row?.markdown) return null;

  const lines = row.markdown.split("\n");
  const from = Math.max(1, startLine ?? 1);
  const to = Math.min(lines.length, endLine ?? from + 40);
  return {
    documentId,
    title: row.title,
    url: row.url,
    startLine: from,
    endLine: to,
    text: lines.slice(from - 1, to).join("\n"),
  };
}
