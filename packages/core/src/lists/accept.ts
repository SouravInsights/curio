import { addDocument, documentRow } from "@curio/core/ingest/add";
import { buildDocument } from "@curio/core/documents/store";
import { copyBook } from "@curio/core/books/copy";
import type { Kind } from "@curio/core/documents/kinds";
import type { Scope } from "@curio/core/account/scope";

/**
 * Bring a list's pieces into a library.
 *
 * The one place a piece becomes a row, shared by a public list save and a
 * private share accept, so the two cannot drift. Every piece is idempotent by
 * identity through `addDocument`.
 *
 * Two paths, chosen by what the piece is. An article or a note has a URL the
 * recipient's own pipeline fetches and reads. A book has none: its reading is
 * already stored, so it is cloned whole. A book share whose source has since
 * gone fails on its own piece without stopping the rest.
 */

export interface AcceptItem {
  /** Set when the piece came from the owner's library. Required for a book. */
  documentId?: number | null;
  kind?: string;
  externalId?: string;
  url?: string | null;
  title: string;
  author?: string;
}

export interface AcceptedPiece {
  title: string;
  id: number | null;
  created: boolean;
  ok: boolean;
}

export interface AcceptResult {
  added: number;
  skipped: number;
  pieces: AcceptedPiece[];
}

export async function acceptItems(
  scope: Scope,
  handle: string,
  items: AcceptItem[],
  opts: { origin?: string; concurrency?: number } = {},
): Promise<AcceptResult> {
  const origin = opts.origin ?? "list";
  const pieces: AcceptedPiece[] = items.map((item) => ({
    title: item.title,
    id: null,
    created: false,
    ok: false,
  }));

  const queue = items.map((item, index) => ({ item, index }));
  const worker = async () => {
    for (;;) {
      const next = queue.shift();
      if (!next) return;
      const { item, index } = next;
      try {
        if (item.kind === "book" && item.documentId) {
          const cloned = await copyBook({
            fromDocumentId: item.documentId,
            toLibraryId: scope.libraryId,
            handle,
          });
          pieces[index] = {
            title: item.title,
            id: cloned?.id ?? null,
            created: cloned?.created ?? false,
            ok: Boolean(cloned),
          };
          continue;
        }

        const { id, created } = await addDocument(scope.libraryId, {
          kind: (item.kind ?? "article") as Kind,
          externalId: item.externalId ?? `share:${crypto.randomUUID()}`,
          url: item.url ?? undefined,
          title: item.title,
          author: item.author || undefined,
          sourceHandle: handle,
          origin,
        });
        if (created) {
          const row = await documentRow(id);
          if (row) await buildDocument(row, {});
        }
        pieces[index] = { title: item.title, id, created, ok: true };
      } catch {
        // Keep the piece's slot, so the reader sees which one failed and the
        // rest of the list still lands.
        pieces[index] = { title: item.title, id: null, created: false, ok: false };
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency ?? 3, items.length) }, worker),
  );

  const added = pieces.filter((piece) => piece.created && piece.ok).length;
  const skipped = pieces.filter((piece) => !piece.created && piece.ok).length;
  return { added, skipped, pieces };
}
