import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { annotations, connections, documents } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";

/**
 * Edges between documents — the agent's "these two connect".
 *
 * An edge may name a mark at either end. The app and the agent address a mark by
 * its client id; the column is a bigint FK, so the id is resolved to the server
 * row here.
 */

/** Draw an edge between two documents — the agent's "these two connect". */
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
