import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { documents } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";

/**
 * The library: the reader's reading, as a list and a browse index. What the
 * reader's own fields change (read state, favorite) is here too.
 */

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
      publisher: documents.publisher,
      publishedYear: documents.publishedYear,
      language: documents.language,
      hasCover: documents.hasCover,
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

/** How many documents sit in each reading state, and how many are starred. */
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
