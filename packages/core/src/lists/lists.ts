import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import {
  documents,
  follows,
  libraries,
  readingListItems,
  readingLists,
  user,
  type AvatarLook,
} from "@curio/core/db/schema";
import { webExternalId } from "@curio/core/platform/identity";
import { slugify } from "@curio/core/platform/text";
import { acceptItems, type AcceptedPiece } from "@curio/core/lists/accept";
import { userIdOf } from "@curio/core/account/users";
import { ensureHandle, normalizeHandle } from "@curio/core/lists/profile";
import type { Kind } from "@curio/core/documents/kinds";
import type { Scope } from "@curio/core/account/scope";

/**
 * Reading lists — the one thing in Curio another reader can see.
 *
 * The rule that shapes every function here: *nothing arrives that the reader did
 * not choose.* A list is a finished thing a person made. There is no feed, no
 * ranking, and nothing that grows on its own. The public page is a snapshot, so
 * it can never leak the owner's highlights, notes, reading state or persona —
 * that is structural, not a promise about which columns a query selects.
 */

/** A reader's public identity: the handle, the display name, the avatar look. */
export interface ListAuthor {
  handle: string;
  name: string;
  look: AvatarLook | null;
}

/** One piece, as the public page renders it. Never the owner's library row. */
export interface PublicListItem {
  position: number;
  title: string;
  url: string | null;
  site: string;
  author: string;
  kind: string;
  note: string;
}

export interface PublicList {
  slug: string;
  title: string;
  description: string;
  publishedAt: string | null;
  author: ListAuthor;
  items: PublicListItem[];
}

/** One of the reader's own lists, published or not. */
export interface MyList {
  id: number;
  slug: string;
  title: string;
  description: string;
  published: boolean;
  /** Whether a private link exists. Never exposed on someone else's profile. */
  shared: boolean;
  publishedAt: string | null;
  itemCount: number;
  updatedAt: string;
}

export interface ListItemInput {
  documentId?: number | null;
  externalId?: string;
  kind?: string;
  title: string;
  url?: string | null;
  site?: string;
  author?: string;
  note?: string;
}

export interface PublishListInput {
  /** Present when editing an existing list; absent when publishing a new one. */
  id?: number;
  title: string;
  description?: string;
  items: ListItemInput[];
  /**
   * Whether the saved list is public. Defaults to true, so every existing caller
   * keeps publishing. A share saves the same list private instead.
   */
  published?: boolean;
}

function toMyList(row: {
  id: number;
  slug: string;
  title: string;
  description: string;
  visibility: string;
  /** Absent on a public profile read, where a private link is not the viewer's business. */
  shareToken?: string | null;
  publishedAt: Date | null;
  updatedAt: Date;
  itemCount: number;
}): MyList {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    published: row.visibility === "public",
    shared: Boolean(row.shareToken),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    itemCount: row.itemCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The profile row plus the lists behind it. Null when the handle is unknown.
 *
 * `viewer` is optional: the public page renders signed out, and then `following`
 * is simply false. The counts are public — they are about published lists, not
 * about anything inside a library.
 */
export async function getPublicProfile(
  handle: string,
  viewer?: Scope | null,
): Promise<{
  handle: string;
  name: string;
  bio: string | null;
  look: AvatarLook | null;
  followers: number;
  followingCount: number;
  following: boolean;
  lists: MyList[];
} | null> {
  const normalized = normalizeHandle(handle);
  const [row] = await db
    .select({
      userId: libraries.userId,
      handle: libraries.handle,
      bio: libraries.bio,
      look: libraries.look,
      name: user.name,
    })
    .from(libraries)
    .innerJoin(user, eq(user.id, libraries.userId))
    .where(eq(libraries.handle, normalized))
    .limit(1);
  if (!row?.handle) return null;

  const lists = await db
    .select({
      id: readingLists.id,
      slug: readingLists.slug,
      title: readingLists.title,
      description: readingLists.description,
      visibility: readingLists.visibility,
      publishedAt: readingLists.publishedAt,
      updatedAt: readingLists.updatedAt,
      itemCount: sql<number>`(select count(*)::int from ${readingListItems} where ${readingListItems.listId} = ${readingLists.id})`,
    })
    .from(readingLists)
    .where(and(eq(readingLists.userId, row.userId), eq(readingLists.visibility, "public")))
    .orderBy(asc(readingLists.publishedAt));

  const [counts] = await db
    .select({
      followers: sql<number>`(select count(*)::int from ${follows} where ${follows.followedUserId} = ${row.userId})`,
      followingCount: sql<number>`(select count(*)::int from ${follows} where ${follows.followerUserId} = ${row.userId})`,
    })
    .from(libraries)
    .where(eq(libraries.userId, row.userId))
    .limit(1);

  const viewerId = viewer ? await userIdOf(viewer) : null;
  const following = viewerId
    ? (
        await db
          .select({ id: follows.id })
          .from(follows)
          .where(
            and(eq(follows.followerUserId, viewerId), eq(follows.followedUserId, row.userId)),
          )
          .limit(1)
      ).length > 0
    : false;

  return {
    handle: row.handle,
    name: row.name,
    bio: row.bio,
    look: row.look,
    followers: counts?.followers ?? 0,
    followingCount: counts?.followingCount ?? 0,
    following,
    lists: lists.map(toMyList),
  };
}

/** The reader's own lists, newest activity first. */
export async function myLists(scope: Scope): Promise<MyList[]> {
  const userId = await userIdOf(scope);
  if (!userId) return [];
  const rows = await db
    .select({
      id: readingLists.id,
      slug: readingLists.slug,
      title: readingLists.title,
      description: readingLists.description,
      visibility: readingLists.visibility,
      shareToken: readingLists.shareToken,
      publishedAt: readingLists.publishedAt,
      updatedAt: readingLists.updatedAt,
      itemCount: sql<number>`(select count(*)::int from ${readingListItems} where ${readingListItems.listId} = ${readingLists.id})`,
    })
    .from(readingLists)
    .where(eq(readingLists.userId, userId))
    .orderBy(asc(readingLists.updatedAt));
  return rows.map(toMyList);
}

/**
 * One of the reader's own lists with its pieces, for the edit screen. Unlike
 * the public page this reads the owner's own rows, so it works for an
 * unpublished list too.
 */
export async function myListWithItems(
  scope: Scope,
  id: number,
): Promise<{ list: MyList; items: ListItemInput[] } | null> {
  const userId = await userIdOf(scope);
  if (!userId) return null;
  const list = await myListById(userId, id);
  if (!list) return null;
  const rows = await rawItems(id);
  return {
    list,
    items: rows.map((row) => ({
      documentId: row.documentId,
      externalId: row.externalId,
      kind: row.kind,
      title: row.title,
      url: row.url,
      site: row.site,
      author: row.author,
      note: row.note,
    })),
  };
}

/** A unique slug from a title: readable, and never a collision. */
async function uniqueSlug(title: string): Promise<string> {
  const base = slugify(title).slice(0, 48) || "list";
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = `${base}-${Math.random().toString(36).slice(2, 6)}`;
    const [taken] = await db
      .select({ id: readingLists.id })
      .from(readingLists)
      .where(eq(readingLists.slug, candidate))
      .limit(1);
    if (!taken) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function toPublicList(
  raw: {
    list: { slug: string; title: string; description: string; publishedAt: Date | null };
    author: ListAuthor;
  },
  items: Awaited<ReturnType<typeof rawItems>>,
): PublicList {
  return {
    slug: raw.list.slug,
    title: raw.list.title,
    description: raw.list.description,
    publishedAt: raw.list.publishedAt ? raw.list.publishedAt.toISOString() : null,
    author: raw.author,
    items: items.map((item) => ({
      position: item.position,
      title: item.title,
      url: item.url,
      site: item.site,
      author: item.author,
      kind: item.kind,
      note: item.note,
    })),
  };
}

/** The public shape of a list, or null when it is unpublished or unknown. */
export async function getPublicList(slug: string): Promise<PublicList | null> {
  const raw = await rawListBySlug(slug);
  if (!raw) return null;
  return toPublicList(raw, await rawItems(raw.list.id));
}

/**
 * The same shape, reached by the share token instead of the public slug.
 *
 * The token is the capability: whoever holds it may read. A list that is also
 * public is reachable both ways; a private one only here.
 */
export async function getSharedList(token: string): Promise<PublicList | null> {
  const raw = await rawListByToken(token);
  if (!raw) return null;
  return toPublicList(raw, await rawItems(raw.list.id));
}

async function rawListBySlug(slug: string) {
  const [row] = await db
    .select({
      id: readingLists.id,
      userId: readingLists.userId,
      slug: readingLists.slug,
      title: readingLists.title,
      description: readingLists.description,
      visibility: readingLists.visibility,
      publishedAt: readingLists.publishedAt,
      handle: libraries.handle,
      name: user.name,
      look: libraries.look,
    })
    .from(readingLists)
    .innerJoin(libraries, eq(libraries.userId, readingLists.userId))
    .innerJoin(user, eq(user.id, readingLists.userId))
    .where(and(eq(readingLists.slug, slug), eq(readingLists.visibility, "public")))
    .limit(1);
  if (!row?.handle) return null;
  return {
    list: row,
    author: { handle: row.handle, name: row.name, look: row.look } satisfies ListAuthor,
  };
}

export async function rawItems(listId: number) {
  return db
    .select()
    .from(readingListItems)
    .where(eq(readingListItems.listId, listId))
    .orderBy(asc(readingListItems.position), asc(readingListItems.id));
}

/** One list by its share token, whatever its visibility. */
export async function rawListByToken(token: string) {
  const [row] = await db
    .select({
      id: readingLists.id,
      userId: readingLists.userId,
      slug: readingLists.slug,
      title: readingLists.title,
      description: readingLists.description,
      visibility: readingLists.visibility,
      publishedAt: readingLists.publishedAt,
      handle: libraries.handle,
      name: user.name,
      look: libraries.look,
    })
    .from(readingLists)
    .innerJoin(libraries, eq(libraries.userId, readingLists.userId))
    .innerJoin(user, eq(user.id, readingLists.userId))
    .where(eq(readingLists.shareToken, token))
    .limit(1);
  if (!row?.handle) return null;
  return {
    list: row,
    author: { handle: row.handle, name: row.name, look: row.look } satisfies ListAuthor,
  };
}

/** Publish a new list, or edit one the reader owns. */
export async function publishList(
  scope: Scope,
  input: PublishListInput,
): Promise<{ ok: true; list: MyList; handle: string } | { ok: false; reason: string }> {
  const userId = await userIdOf(scope);
  if (!userId) return { ok: false, reason: "No library for this reader." };

  // The handle is derived, never asked for here. A reader who already chose one
  // in Settings keeps it.
  const handle = await ensureHandle(userId, scope);

  const title = input.title.trim() || "Untitled list";
  const description = (input.description ?? "").trim();
  // Public unless the caller says otherwise. A share builds the same artifact and
  // saves it private, so the two audiences differ by one flag and nothing else.
  const isPublic = input.published !== false;
  const now = new Date();

  let listId: number;
  if (input.id) {
    const [owned] = await db
      .select({ id: readingLists.id })
      .from(readingLists)
      .where(and(eq(readingLists.id, input.id), eq(readingLists.userId, userId)))
      .limit(1);
    if (!owned) return { ok: false, reason: "No list with that id." };
    listId = owned.id;
    await db
      .update(readingLists)
      .set({
        title,
        description,
        visibility: isPublic ? "public" : "private",
        ...(isPublic
          ? { publishedAt: sql`coalesce(${readingLists.publishedAt}, ${now})` }
          : {}),
        updatedAt: now,
      })
      .where(eq(readingLists.id, listId));
  } else {
    const [row] = await db
      .insert(readingLists)
      .values({
        userId,
        slug: await uniqueSlug(title),
        title,
        description,
        visibility: isPublic ? "public" : "private",
        publishedAt: isPublic ? now : null,
        updatedAt: now,
      })
      .returning({ id: readingLists.id });
    listId = row!.id;
  }

  const values = await Promise.all(
    input.items.map(async (item, index) => {
      const kind = (item.kind ?? "article") as Kind;
      let externalId = item.externalId;
      let url = item.url ?? null;
      let site = item.site ?? "";
      let author = item.author ?? "";
      if (item.documentId) {
        const [doc] = await db
          .select({
            externalId: documents.externalId,
            url: documents.url,
            site: documents.site,
            author: documents.author,
          })
          .from(documents)
          .where(and(eq(documents.id, item.documentId), eq(documents.libraryId, scope.libraryId)))
          .limit(1);
        if (doc) {
          externalId = externalId ?? doc.externalId;
          url = url ?? doc.url;
          site = site || doc.site;
          author = author || doc.author;
        }
      }
      if (!externalId && url) externalId = webExternalId(url);
      return {
        listId,
        position: index,
        externalId: externalId ?? `list:${crypto.randomUUID()}`,
        kind,
        title: item.title.trim() || url || "Untitled",
        url,
        site,
        author,
        note: (item.note ?? "").trim(),
        documentId: item.documentId ?? null,
      };
    }),
  );

  await db.transaction(async (tx) => {
    await tx.delete(readingListItems).where(eq(readingListItems.listId, listId));
    if (values.length) await tx.insert(readingListItems).values(values);
  });

  const saved = await myListById(userId, listId);
  return saved
    ? { ok: true, list: saved, handle }
    : { ok: false, reason: "The list could not be read back." };
}

/** One of the reader's own lists by id, in the same shape as the list screen. */
async function myListById(userId: string, id: number): Promise<MyList | null> {
  const [row] = await db
    .select({
      id: readingLists.id,
      slug: readingLists.slug,
      title: readingLists.title,
      description: readingLists.description,
      visibility: readingLists.visibility,
      shareToken: readingLists.shareToken,
      publishedAt: readingLists.publishedAt,
      updatedAt: readingLists.updatedAt,
      itemCount: sql<number>`(select count(*)::int from ${readingListItems} where ${readingListItems.listId} = ${readingLists.id})`,
    })
    .from(readingLists)
    .where(and(eq(readingLists.id, id), eq(readingLists.userId, userId)))
    .limit(1);
  return row ? toMyList(row) : null;
}

/** Take the page down. The row, the slug and the pieces all stay. */
export async function unpublishList(scope: Scope, id: number): Promise<{ ok: boolean }> {
  const userId = await userIdOf(scope);
  if (!userId) return { ok: false };
  const result = await db
    .update(readingLists)
    .set({ visibility: "private", updatedAt: new Date() })
    .where(and(eq(readingLists.id, id), eq(readingLists.userId, userId)))
    .returning({ id: readingLists.id });
  return { ok: result.length > 0 };
}

/**
 * Add every piece in a public list to the reader's library, through the normal
 * pipeline. Idempotent by identity: a piece already here is a no-op. The
 * provenance column records the handle, so a saved list reads as a
 * recommendation rather than an import.
 *
 * Small and bounded (a list is a handful of pieces), so it runs inline with a
 * little concurrency rather than as a job with a progress bar. The work itself
 * is `acceptItems`, shared with a private share.
 */
export async function saveList(
  scope: Scope,
  slug: string,
): Promise<
  | {
      ok: true;
      handle: string;
      title: string;
      added: number;
      skipped: number;
      pieces: AcceptedPiece[];
    }
  | { ok: false; reason: string }
> {
  const raw = await rawListBySlug(slug);
  if (!raw) return { ok: false, reason: "That list is not published." };
  const items = await rawItems(raw.list.id);
  const { added, skipped, pieces } = await acceptItems(scope, raw.author.handle, items, {
    origin: "list",
  });
  return { ok: true, handle: raw.author.handle, title: raw.list.title, added, skipped, pieces };
}
