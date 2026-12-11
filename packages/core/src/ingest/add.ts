import { and, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { documents } from "@curio/core/db/schema";
import type { Kind } from "@curio/core/documents/kinds";
import { buildDocument, type DocumentRow } from "@curio/core/documents/store";
import { webExternalId } from "@curio/core/platform/identity";
import type { ImportedDocument } from "@curio/core/sources/types";

/**
 * Insert or update a document, then run it through the pipeline.
 *
 * Dedupe is by `(library_id, external_id)`: the database rejects a second row
 * for the same reading, so importing a list twice is a no-op and a bookmark that
 * is also an article stays one document. Idempotent by construction.
 */

export async function addDocument(
  libraryId: number,
  input: {
    kind: Kind;
    externalId: string;
    url?: string;
    title?: string;
    author?: string;
    description?: string;
    /** The bibliographic fields a book carries: publisher, year, language, ISBN. */
    publisher?: string;
    publishedYear?: number;
    language?: string;
    isbn?: string;
    markdown?: string;
    /** The handle whose list this piece arrived from, when it came from one. */
    sourceHandle?: string;
    /** Which path added it: web | agent | scout | inbox | import | plan | note. */
    origin?: string;
    /** `library` (shown to the reader) or `agent` (the agent's own material). */
    visibility?: "library" | "agent";
    /**
     * The read stage's outcome, already known when a file's text arrives whole
     * (a book, a note) and the pipeline is skipped. Null leaves it pending.
     */
    readStatus?: string;
    /** Text already measured, so a row that skips the pipeline still has it. */
    wordCount?: number;
    /** The hash of `markdown`, for the change feed and re-anchoring a mark. */
    contentHash?: string;
    /** Which converter produced `markdown`, when it came from a file. */
    converterVersion?: string;
    addedAt?: Date;
    /**
     * Filed but never shown: a dedupe record, not a library row. The change
     * feed still emits it as `hidden`, so every client drops it too.
     */
    hidden?: boolean;
  },
): Promise<{ id: number; created: boolean }> {
  const [existing] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.libraryId, libraryId), eq(documents.externalId, input.externalId)))
    .limit(1);

  if (existing) {
    await db
      .update(documents)
      .set({
        ...(input.title ? { title: input.title } : {}),
        ...(input.url ? { url: input.url } : {}),
        ...(input.author ? { author: input.author } : {}),
        ...(input.description ? { description: input.description } : {}),
        ...(input.publisher ? { publisher: input.publisher } : {}),
        ...(input.publishedYear !== undefined ? { publishedYear: input.publishedYear } : {}),
        ...(input.language ? { language: input.language } : {}),
        ...(input.isbn ? { isbn: input.isbn } : {}),
        ...(input.markdown ? { markdown: input.markdown } : {}),
        ...(input.sourceHandle ? { sourceHandle: input.sourceHandle } : {}),
        ...(input.origin ? { origin: input.origin } : {}),
        ...(input.visibility ? { visibility: input.visibility } : {}),
        ...(input.readStatus ? { readStatus: input.readStatus } : {}),
        ...(input.wordCount !== undefined ? { wordCount: input.wordCount } : {}),
        ...(input.contentHash ? { contentHash: input.contentHash } : {}),
        ...(input.converterVersion ? { converterVersion: input.converterVersion } : {}),
        // Re-adding a row that should be hidden must hide it too, or a dedupe
        // record the client already holds never learns it left the library.
        ...(input.hidden ? { hiddenAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(documents.id, existing.id));
    return { id: existing.id, created: false };
  }

  const [row] = await db
    .insert(documents)
    .values({
      libraryId,
      kind: input.kind,
      externalId: input.externalId,
      url: input.url ?? null,
      title: input.title ?? "",
      author: input.author ?? "",
      description: input.description ?? "",
      publisher: input.publisher ?? null,
      publishedYear: input.publishedYear ?? null,
      language: input.language ?? null,
      isbn: input.isbn ?? null,
      markdown: input.markdown ?? null,
      sourceHandle: input.sourceHandle ?? null,
      origin: input.origin ?? null,
      visibility: input.visibility ?? "library",
      ...(input.readStatus ? { readStatus: input.readStatus } : {}),
      ...(input.wordCount !== undefined ? { wordCount: input.wordCount } : {}),
      ...(input.contentHash ? { contentHash: input.contentHash } : {}),
      ...(input.converterVersion ? { converterVersion: input.converterVersion } : {}),
      addedAt: input.addedAt ?? new Date(),
      ...(input.hidden ? { hiddenAt: new Date() } : {}),
    })
    .returning({ id: documents.id });
  return { id: row!.id, created: true };
}

/** Import many documents, then build each. Returns counts. */
export async function importDocuments(
  libraryId: number,
  docs: ImportedDocument[],
  opts: { build?: boolean; knownTopics?: string[]; winningSpellings?: Record<string, string> } = {},
): Promise<{ added: number; skipped: number; built: number }> {
  let added = 0;
  let skipped = 0;
  let built = 0;

  for (const doc of docs) {
    const { id, created } = await addDocument(libraryId, { ...doc, origin: "import" });
    if (created) added++;
    else skipped++;

    if (opts.build !== false) {
      const row = await documentRow(id);
      if (row) {
        await buildDocument(row, {
          knownTopics: opts.knownTopics,
          winningSpellings: opts.winningSpellings,
        });
        built++;
      }
    }
  }

  return { added, skipped, built };
}

/** The pipeline's view of a document. */
export async function documentRow(id: number): Promise<DocumentRow | null> {
  const [row] = await db
    .select({
      id: documents.id,
      url: documents.url,
      externalId: documents.externalId,
      title: documents.title,
      description: documents.description,
      kind: documents.kind,
      markdown: documents.markdown,
      contentHash: documents.contentHash,
      summary: documents.summary,
      promptVersion: documents.promptVersion,
    })
    .from(documents)
    .where(eq(documents.id, id))
    .limit(1);

  if (!row) return null;
  return row;
}

/**
 * Documents the pipeline still has work for: unread, or never understood.
 *
 * Books are left out. A book's text arrives whole at import, and nothing about
 * it goes to a model until the reader asks; the pipeline the other kinds take is
 * not its path. A book is found by full-text search and read chapter by chapter.
 */
export async function pendingDocuments(limit: number): Promise<DocumentRow[]> {
  const rows = await db
    .select({
      id: documents.id,
      url: documents.url,
      externalId: documents.externalId,
      title: documents.title,
      description: documents.description,
      kind: documents.kind,
      markdown: documents.markdown,
      contentHash: documents.contentHash,
      summary: documents.summary,
      promptVersion: documents.promptVersion,
    })
    .from(documents)
    .where(
      and(
        isNull(documents.hiddenAt),
        ne(documents.kind, "book"),
        or(eq(documents.readStatus, "pending"), isNull(documents.summary)),
      ),
    )
    .limit(limit);

  return rows;
}

/**
 * Add one link and read it.
 *
 * The four verbs run for this single row right away: `get → read` (defuddle)
 * always, then `understand → embed` best-effort. A missing model key must not
 * cost you the article: the markdown is stored and readable either way, and the
 * summary is written when the pipeline next runs with a key.
 */
/**
 * Save a note the reader (or the agent) wrote, as a document in the library.
 *
 * A note is a reading item like any other: it gets an identity, its markdown is
 * stored, and the pipeline understands and embeds it so it is searchable and can
 * be cited. The text is already here, so the read stage is skipped; a missing
 * model key costs the summary, not the note.
 */
export async function saveNote(
  libraryId: number,
  input: { title: string; markdown: string; origin?: string },
): Promise<{ id: number; passages: number }> {
  const { id } = await addDocument(libraryId, {
    kind: "note",
    externalId: `note:${crypto.randomUUID()}`,
    title: input.title,
    markdown: input.markdown,
    origin: input.origin ?? "note",
  });
  const row = await documentRow(id);
  if (!row) return { id, passages: 0 };
  try {
    const outcome = await buildDocument(row, {});
    return { id, passages: outcome.passages };
  } catch {
    // No model key: the note is stored and full-text searchable anyway.
    return { id, passages: 0 };
  }
}

export async function addLink(
  libraryId: number,
  url: string,
  opts: {
    kind?: Kind;
    origin?: string;
    title?: string;
    author?: string;
    sourceHandle?: string;
  } = {},
): Promise<{
  id: number;
  created: boolean;
  read: string;
  understood: boolean;
  passages: number;
  note?: string;
}> {
  const { id, created } = await addDocument(libraryId, {
    kind: opts.kind ?? "article",
    externalId: webExternalId(url),
    url,
    title: opts.title,
    author: opts.author,
    sourceHandle: opts.sourceHandle,
    origin: opts.origin ?? "web",
  });

  const row = await documentRow(id);
  if (!row) return { id, created, read: "failed", understood: false, passages: 0 };

  try {
    const outcome = await buildDocument(row, {});
    return {
      id,
      created,
      read: outcome.read,
      understood: outcome.understood,
      passages: outcome.passages,
    };
  } catch (error) {
    // Understand/embed failed (usually no model key). The read stands.
    return {
      id,
      created,
      read: "ok",
      understood: false,
      passages: 0,
      note: error instanceof Error ? error.message : "understand failed",
    };
  }
}

/** One link in a batch import. */
export interface ImportLink {
  url: string;
  kind?: Kind;
  title?: string;
  author?: string;
  sourceHandle?: string;
}

/** One link's outcome, keyed back to the URL the caller sent. */
export interface ImportLinkResult {
  url: string;
  id: number | null;
  created: boolean;
  ok: boolean;
}

/**
 * Import many links at once, with bounded concurrency.
 *
 * The pipeline is model-bound, so the win over one link per request is running
 * several reads and embeddings at the same time. Idempotent by identity, like
 * `addLink`: a URL already in the library is found, not duplicated. A link that
 * throws is reported `ok: false` and the rest of the batch still runs.
 */
export async function importLinks(
  libraryId: number,
  links: ImportLink[],
  opts: { concurrency?: number; origin?: string } = {},
): Promise<ImportLinkResult[]> {
  const results: ImportLinkResult[] = [];
  const queue = links.map((link, index) => ({ link, index }));
  const worker = async () => {
    for (;;) {
      const next = queue.shift();
      if (!next) return;
      const { link, index } = next;
      try {
        const outcome = await addLink(libraryId, link.url, {
          kind: link.kind,
          title: link.title,
          author: link.author,
          sourceHandle: link.sourceHandle,
          origin: opts.origin ?? "import",
        });
        results[index] = { url: link.url, id: outcome.id, created: outcome.created, ok: true };
      } catch {
        results[index] = { url: link.url, id: null, created: false, ok: false };
      }
    }
  };
  const workers = Math.min(Math.max(1, opts.concurrency ?? 4), links.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}
