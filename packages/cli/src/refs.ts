import { api } from "./client";
import { fail } from "./ui";

/**
 * A document, addressed the way a person thinks about it.
 *
 * An id is an implementation detail, so `read` and `open` also take a URL or a
 * phrase. A URL is looked up exactly; anything else is a search, and the top hit
 * is used. This is the `gh repo view owner/name` idea: address the thing, not
 * its row.
 */
export interface DocRef {
  id: number;
  title: string;
  url: string | null;
}

export async function resolveDocument(ref: string): Promise<DocRef> {
  const value = ref.trim();

  if (/^\d+$/.test(value)) {
    const doc = await api().documents.get(Number(value));
    return { id: doc.id, title: doc.title, url: doc.url };
  }

  const isUrl = /^https?:\/\//i.test(value);
  const hits = await api().search.query({
    q: value,
    mode: isUrl ? "exact" : "hybrid",
    limit: 1,
  });
  const hit = hits[0];
  if (!hit) {
    fail(
      isUrl
        ? `That URL is not in your library. Save it first with \`curio save ${value}\`.`
        : `Nothing in your library matches "${value}".`,
    );
  }
  return { id: hit.documentId, title: hit.title, url: hit.url };
}
