import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { annotations, documents } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";
import { afterCursor, cursorTimestamp, formatCursor, parseCursor } from "@curio/core/documents/cursor";

export async function getDocument(scope: Scope, documentId: number) {
  const [row] = await db
    .select({
      id: documents.id,
      externalId: documents.externalId,
      url: documents.url,
      title: documents.title,
      author: documents.author,
      kind: documents.kind,
      summary: documents.summary,
      topics: documents.topics,
      questions: documents.questions,
      wordCount: documents.wordCount,
      readState: documents.readState,
      readStatus: documents.readStatus,
    })
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.libraryId, scope.libraryId),
        sql`${documents.hiddenAt} is null`,
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Read a span of a document by line numbers. This is the reading harness's
 * `read_file`: a citation points at a span, and this opens it.
 */

export async function listLibrary(
  scope: Scope,
  opts: {
    kind?: string;
    readState?: string;
    limit?: number;
    sort?: "newest" | "oldest";
    favorite?: boolean;
    topic?: string;
  } = {},
) {
  const limit = opts.limit ?? 20;
  const where = [
    eq(documents.libraryId, scope.libraryId),
    sql`${documents.hiddenAt} is null`,
    // The library is the reader's reading. The agent's own rows (a filed email
    // exchange, a system notice) are never library items, whatever their state.
    eq(documents.visibility, "library"),
  ];
  if (opts.kind) where.push(eq(documents.kind, opts.kind));
  // Archived rows leave the list; they are only returned when asked for by name.
  if (opts.readState) where.push(eq(documents.readState, opts.readState));
  else where.push(ne(documents.readState, "archived"));
  if (opts.favorite) where.push(eq(documents.favorite, true));
  // A topic is one member of the `topics` array; `@>` tests membership.
  if (opts.topic) where.push(sql`${documents.topics} @> array[${opts.topic}]::text[]`);

  return db
    .select({
      id: documents.id,
      externalId: documents.externalId,
      title: documents.title,
      url: documents.url,
      site: documents.site,
      author: documents.author,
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
    })
    .from(documents)
    .where(and(...where))
    .orderBy(opts.sort === "oldest" ? asc(documents.addedAt) : desc(documents.addedAt))
    .limit(limit);
}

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
) {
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
  await db
    .update(documents)
    .set(set)
    .where(and(eq(documents.id, id), eq(documents.libraryId, scope.libraryId)));
}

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

/** What you wrote in the margins: highlights and notes. */

export async function libraryCounts(scope: Scope) {
  const rows = await db
    .select({ readState: documents.readState, n: sql<number>`count(*)::int` })
    .from(documents)
    .where(
      and(
        eq(documents.libraryId, scope.libraryId),
        sql`${documents.hiddenAt} is null`,
        eq(documents.visibility, "library"),
      ),
    )
    .groupBy(documents.readState);

  const starred = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(documents)
    .where(
      and(
        eq(documents.libraryId, scope.libraryId),
        sql`${documents.hiddenAt} is null`,
        eq(documents.visibility, "library"),
        eq(documents.favorite, true),
      ),
    );

  const counts = {
    all: 0,
    unread: 0,
    reading: 0,
    read: 0,
    archived: 0,
    starred: starred[0]?.n ?? 0,
  };
  for (const row of rows) {
    if (row.readState !== "archived") counts.all += row.n;
    if (row.readState in counts) counts[row.readState as keyof typeof counts] = row.n;
  }
  return counts;
}

export async function setReadState(scope: Scope, documentId: number, readState: string) {
  await db
    .update(documents)
    .set({ readState, updatedAt: new Date() })
    .where(and(eq(documents.id, documentId), eq(documents.libraryId, scope.libraryId)));
}

/** Star a document, or unstar it. */

export async function setFavorite(scope: Scope, documentId: number, favorite: boolean) {
  await db
    .update(documents)
    .set({ favorite, updatedAt: new Date() })
    .where(and(eq(documents.id, documentId), eq(documents.libraryId, scope.libraryId)));
}

/**
 * How much of each kind of reading the library holds — books, newsletters,
 * articles, PDFs. The reader's own vocabulary, not a link page's.
 */
export async function listKinds(scope: Scope): Promise<{ name: string; count: number }[]> {
  const rows = await db
    .select({ name: documents.kind, count: sql<number>`count(*)::int` })
    .from(documents)
    .where(
      and(
        eq(documents.libraryId, scope.libraryId),
        sql`${documents.hiddenAt} is null`,
        eq(documents.visibility, "library"),
        ne(documents.readState, "archived"),
      ),
    )
    .groupBy(documents.kind)
    .orderBy(desc(sql`count(*)`), asc(documents.kind));
  return rows as { name: string; count: number }[];
}

/**
 * The browse index: the subjects the library is made of.
 *
 * One level, already on the document row — the freeform `topics` the describe
 * step writes. A topic is a subject that can sit on many documents, which is
 * what makes it worth browsing. Counts come from one grouped query.
 */
export async function listTopics(scope: Scope): Promise<{ name: string; count: number }[]> {
  // Archived rows leave the library list, so they leave the browse index too —
  // a count you can click through to and find nothing behind is a bug.
  const rows = await db.execute<{ name: string; count: number }>(sql`
    select t as name, count(*)::int as count
    from ${documents}, unnest(${documents.topics}) as t
    where ${documents.libraryId} = ${scope.libraryId}
      and ${documents.hiddenAt} is null
      and ${documents.visibility} = 'library'
      and ${documents.readState} <> 'archived'
    group by t
    order by count desc, t asc
    limit 60
  `);
  return Array.from(rows);
}

/** How many documents sit in each reading state — the "what next" number. */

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

/** The most recently added documents, optionally filtered. */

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
