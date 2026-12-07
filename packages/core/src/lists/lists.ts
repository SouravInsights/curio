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
import { addDocument, documentRow } from "@curio/core/ingest/add";
import { buildDocument } from "@curio/core/documents/store";
import { webExternalId } from "@curio/core/platform/identity";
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

/** A card in Discover: the list, its author, and the first three titles. */
export interface DiscoverList {
  slug: string;
  title: string;
  description: string;
  publishedAt: string | null;
  itemCount: number;
  preview: string[];
  author: ListAuthor;
}

/** A reader in Discover's people list: identity, output, and the viewer's edge. */
export interface ReaderCard {
  handle: string;
  name: string;
  bio: string | null;
  look: AvatarLook | null;
  /** Published lists. A reader is only here because there is at least one. */
  listCount: number;
  followers: number;
  /** Whether the viewer follows them. False for a signed-out visitor. */
  following: boolean;
  /** When they last published, so an active reader sorts up. */
  latestAt: string | null;
}

/** One of the reader's own lists, published or not. */
export interface MyList {
  id: number;
  slug: string;
  title: string;
  description: string;
  published: boolean;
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
}

/** URL- and handle-safe: lowercase, alphanumerics and single dashes. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The public handle: `@sourav`, stored without the `@`. */
export function normalizeHandle(input: string): string {
  return slugify(input.replace(/^@+/, "")).slice(0, 24);
}

const HANDLE_RE = /^[a-z0-9][a-z0-9-]{1,23}$/;

/** Whether a normalized handle is usable at all. */
export function isValidHandle(handle: string): boolean {
  return HANDLE_RE.test(handle);
}

async function userIdOf(scope: Scope): Promise<string | null> {
  const [row] = await db
    .select({ userId: libraries.userId })
    .from(libraries)
    .where(eq(libraries.id, scope.libraryId))
    .limit(1);
  return row?.userId ?? null;
}

/** The reader's own profile, for Settings and the publish screen. */
export async function getProfileForLibrary(scope: Scope): Promise<{
  handle: string | null;
  bio: string | null;
  look: AvatarLook | null;
} | null> {
  const [row] = await db
    .select({ handle: libraries.handle, bio: libraries.bio, look: libraries.look })
    .from(libraries)
    .where(eq(libraries.id, scope.libraryId))
    .limit(1);
  return row ?? null;
}

/**
 * Set (or change) the handle. Unique, so a second reader cannot claim one that
 * is taken; the caller sees a clear error rather than a constraint violation.
 */
export async function setHandle(
  scope: Scope,
  raw: string,
): Promise<{ ok: true; handle: string } | { ok: false; reason: string }> {
  const handle = normalizeHandle(raw);
  if (!isValidHandle(handle)) {
    return {
      ok: false,
      reason: "Use 2–24 characters: lowercase letters, numbers and dashes.",
    };
  }
  const [taken] = await db
    .select({ libraryId: libraries.id })
    .from(libraries)
    .where(eq(libraries.handle, handle))
    .limit(1);
  if (taken && taken.libraryId !== scope.libraryId) {
    return { ok: false, reason: `@${handle} is taken.` };
  }
  await db.update(libraries).set({ handle }).where(eq(libraries.id, scope.libraryId));
  return { ok: true, handle };
}

/**
 * The reader's own public identity: display name, handle, bio, avatar look.
 * Unset fields are left alone; the handle is unique and may fail.
 */
export async function updatePublicProfile(
  scope: Scope,
  patch: { name?: string; handle?: string; bio?: string | null; look?: AvatarLook | null },
): Promise<
  | {
      ok: true;
      profile: { name: string; handle: string | null; bio: string | null; look: AvatarLook | null };
    }
  | { ok: false; reason: string }
> {
  const userId = await userIdOf(scope);
  if (!userId) return { ok: false, reason: "No library for this reader." };

  if (patch.handle !== undefined) {
    const result = await setHandle(scope, patch.handle);
    if (!result.ok) return result;
  }
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name) await db.update(user).set({ name }).where(eq(user.id, userId));
  }
  if (patch.bio !== undefined || patch.look !== undefined) {
    await db
      .update(libraries)
      .set({
        ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
        ...(patch.look !== undefined ? { look: patch.look } : {}),
      })
      .where(eq(libraries.id, scope.libraryId));
  }

  const profile = await getProfileForLibrary(scope);
  const [row] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1);
  return {
    ok: true,
    profile: {
      name: row?.name ?? "",
      handle: profile?.handle ?? null,
      bio: profile?.bio ?? null,
      look: profile?.look ?? null,
    },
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
      published: readingLists.published,
      publishedAt: readingLists.publishedAt,
      updatedAt: readingLists.updatedAt,
      itemCount: sql<number>`(select count(*)::int from ${readingListItems} where ${readingListItems.listId} = ${readingLists.id})`,
    })
    .from(readingLists)
    .where(and(eq(readingLists.userId, row.userId), eq(readingLists.published, true)))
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

function toMyList(row: {
  id: number;
  slug: string;
  title: string;
  description: string;
  published: boolean;
  publishedAt: Date | null;
  updatedAt: Date;
  itemCount: number;
}): MyList {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    published: row.published,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    itemCount: row.itemCount,
    updatedAt: row.updatedAt.toISOString(),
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
      published: readingLists.published,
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

/** The public shape of a list, or null when it is unpublished or unknown. */
export async function getPublicList(slug: string): Promise<PublicList | null> {
  const raw = await rawListBySlug(slug);
  if (!raw) return null;
  const items = await rawItems(raw.list.id);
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

async function rawListBySlug(slug: string) {
  const [row] = await db
    .select({
      id: readingLists.id,
      userId: readingLists.userId,
      slug: readingLists.slug,
      title: readingLists.title,
      description: readingLists.description,
      published: readingLists.published,
      publishedAt: readingLists.publishedAt,
      handle: libraries.handle,
      name: user.name,
      look: libraries.look,
    })
    .from(readingLists)
    .innerJoin(libraries, eq(libraries.userId, readingLists.userId))
    .innerJoin(user, eq(user.id, readingLists.userId))
    .where(and(eq(readingLists.slug, slug), eq(readingLists.published, true)))
    .limit(1);
  if (!row?.handle) return null;
  return {
    list: row,
    author: { handle: row.handle, name: row.name, look: row.look } satisfies ListAuthor,
  };
}

async function rawItems(listId: number) {
  return db
    .select()
    .from(readingListItems)
    .where(eq(readingListItems.listId, listId))
    .orderBy(asc(readingListItems.position), asc(readingListItems.id));
}

/**
 * Published lists, newest first. The one query the feed and Following share;
 * the caller supplies the extra predicate, so the shape of a card cannot drift
 * between the two.
 */
async function publishedLists(filter: ReturnType<typeof sql>, limit: number): Promise<DiscoverList[]> {
  const rows = await db.execute<{
    slug: string;
    title: string;
    description: string;
    published_at: Date | null;
    handle: string;
    name: string;
    look: AvatarLook | null;
    item_count: number;
    preview: string[] | null;
  }>(sql`
    select
      l.slug,
      l.title,
      l.description,
      l.published_at,
      lib.handle,
      u.name,
      lib.look,
      (select count(*)::int from reading_list_items i where i.list_id = l.id) as item_count,
      (
        select coalesce(array_agg(t.title order by t.position), '{}')
        from (
          select title, position
          from reading_list_items
          where list_id = l.id
          order by position
          limit 3
        ) t
      ) as preview
    from reading_lists l
    join libraries lib on lib.user_id = l.user_id
    join "user" u on u.id = l.user_id
    where l.published = true and lib.handle is not null ${filter}
    order by l.published_at desc nulls last
    limit ${limit}
  `);

  return Array.from(rows).map((row) => ({
    slug: row.slug,
    title: row.title,
    description: row.description,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    itemCount: row.item_count,
    preview: row.preview ?? [],
    author: { handle: row.handle, name: row.name, look: row.look },
  }));
}

/**
 * Discover: published lists, newest first. No ranking and no infinite scroll —
 * a list is a finished thing, and if this grows past a screen it grows by lists
 * being published.
 *
 * Your own lists stay in: a published list is a thing you made, and seeing it
 * among the others is how you know it is live. Only **People** leaves you out,
 * because a directory of readers to follow is not where you belong.
 */
export async function discoverLists(limit = 30): Promise<DiscoverList[]> {
  return publishedLists(sql``, limit);
}

/**
 * The lists of the readers this reader follows, newest first. This is the whole
 * of what following does: it filters the same feed. Nothing is pushed, and a
 * reader's library is never readable — only the lists they published.
 */
export async function followingLists(scope: Scope, limit = 30): Promise<DiscoverList[]> {
  const userId = await userIdOf(scope);
  if (!userId) return [];
  return publishedLists(
    sql`and l.user_id in (select followed_user_id from ${follows} where follower_user_id = ${userId})`,
    limit,
  );
}

/**
 * Readers to follow: everyone who has published at least one list, most recent
 * first. A reader is here because of something they made, not because they
 * signed up, so an empty directory stays empty rather than filling with
 * inactive accounts.
 */
export async function discoverReaders(
  viewer: Scope | null,
  limit = 50,
): Promise<ReaderCard[]> {
  const viewerId = viewer ? await userIdOf(viewer) : null;
  // You are not a person to discover. The directory is other readers.
  const excludeSelf = viewerId ? sql`and lib.user_id <> ${viewerId}` : sql``;
  const rows = await db.execute<{
    handle: string;
    name: string;
    bio: string | null;
    look: AvatarLook | null;
    list_count: number;
    followers: number;
    following: boolean;
    latest_at: Date | null;
  }>(sql`
    select
      lib.handle,
      u.name,
      lib.bio,
      lib.look,
      count(l.id)::int as list_count,
      (select count(*)::int from ${follows} f where f.followed_user_id = lib.user_id) as followers,
      exists(
        select 1 from ${follows} f
        where f.followed_user_id = lib.user_id and f.follower_user_id = ${viewerId}
      ) as following,
      max(l.published_at) as latest_at
    from libraries lib
    join "user" u on u.id = lib.user_id
    join reading_lists l on l.user_id = lib.user_id and l.published = true
    where lib.handle is not null ${excludeSelf}
    group by lib.user_id, lib.handle, u.name, lib.bio, lib.look
    order by max(l.published_at) desc nulls last
    limit ${limit}
  `);

  return Array.from(rows).map((row) => ({
    handle: row.handle,
    name: row.name,
    bio: row.bio,
    look: row.look,
    listCount: row.list_count,
    followers: row.followers,
    following: row.following,
    latestAt: row.latest_at ? new Date(row.latest_at).toISOString() : null,
  }));
}

/**
 * Follow or stop following a reader, by handle. Idempotent: following twice is
 * the same as once, and unfollowing someone you never followed is a no-op. You
 * cannot follow yourself.
 */
export async function setFollow(
  scope: Scope,
  handle: string,
  follow: boolean,
): Promise<{ ok: true; following: boolean } | { ok: false; reason: string }> {
  const viewerId = await userIdOf(scope);
  if (!viewerId) return { ok: false, reason: "No library for this reader." };

  const normalized = normalizeHandle(handle);
  const [target] = await db
    .select({ userId: libraries.userId })
    .from(libraries)
    .where(eq(libraries.handle, normalized))
    .limit(1);
  if (!target?.userId) return { ok: false, reason: `@${normalized} is not a reader here.` };
  if (target.userId === viewerId) return { ok: false, reason: "You cannot follow yourself." };

  if (follow) {
    await db
      .insert(follows)
      .values({ followerUserId: viewerId, followedUserId: target.userId })
      .onConflictDoNothing();
  } else {
    await db
      .delete(follows)
      .where(
        and(eq(follows.followerUserId, viewerId), eq(follows.followedUserId, target.userId)),
      );
  }
  return { ok: true, following: follow };
}

/**
 * The reader's handle, derived once from their email when they first publish.
 * Publishing never stops to ask for it: the profile is not a prerequisite for a
 * list, and the handle can be changed on the profile page.
 *
 * A collision is resolved by suffixing, not by failing, so the first publish
 * always succeeds.
 */
async function ensureHandle(userId: string, scope: Scope): Promise<string> {
  const existing = await getProfileForLibrary(scope);
  if (existing?.handle) return existing.handle;

  const [row] = await db
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  // The email is the default, because it is the one thing every account has and
  // it is already the reader's name in the world. The display name is the
  // fallback; the handle can be changed on the profile page.
  const base = normalizeHandle(row?.email?.split("@")[0] || row?.name || "reader") || "reader";

  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    if (!isValidHandle(candidate)) continue;
    const [taken] = await db
      .select({ id: libraries.id })
      .from(libraries)
      .where(eq(libraries.handle, candidate))
      .limit(1);
    if (!taken) {
      await db
        .update(libraries)
        .set({ handle: candidate })
        .where(eq(libraries.id, scope.libraryId));
      return candidate;
    }
  }
  const fallback = `${base.slice(0, 16)}-${Math.random().toString(36).slice(2, 6)}`;
  await db.update(libraries).set({ handle: fallback }).where(eq(libraries.id, scope.libraryId));
  return fallback;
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
        published: true,
        publishedAt: sql`coalesce(${readingLists.publishedAt}, ${now})`,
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
        published: true,
        publishedAt: now,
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
      published: readingLists.published,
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
    .set({ published: false, updatedAt: new Date() })
    .where(and(eq(readingLists.id, id), eq(readingLists.userId, userId)))
    .returning({ id: readingLists.id });
  return { ok: result.length > 0 };
}

export interface SavedPiece {
  title: string;
  id: number | null;
  created: boolean;
  ok: boolean;
}

/**
 * Add every piece in a public list to the reader's library, through the normal
 * pipeline. Idempotent by identity: a piece already here is a no-op. The
 * provenance column records the handle, so a saved list reads as a
 * recommendation rather than an import.
 *
 * Small and bounded (a list is a handful of pieces), so it runs inline with a
 * little concurrency rather than as a job with a progress bar.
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
      pieces: SavedPiece[];
    }
  | { ok: false; reason: string }
> {
  const raw = await rawListBySlug(slug);
  if (!raw) return { ok: false, reason: "That list is not published." };
  const items = await rawItems(raw.list.id);

  const pieces: SavedPiece[] = [];
  const queue = [...items];
  const worker = async () => {
    for (;;) {
      const item = queue.shift();
      if (!item) return;
      try {
        const { id, created } = await addDocument(scope.libraryId, {
          kind: item.kind as Kind,
          externalId: item.externalId,
          url: item.url ?? undefined,
          title: item.title,
          author: item.author || undefined,
          sourceHandle: raw.author.handle,
          origin: "list",
        });
        if (created) {
          const row = await documentRow(id);
          if (row) await buildDocument(row, {});
        }
        pieces.push({ title: item.title, id, created, ok: true });
      } catch {
        pieces.push({ title: item.title, id: null, created: false, ok: false });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, worker));

  const added = pieces.filter((piece) => piece.created && piece.ok).length;
  const skipped = pieces.filter((piece) => !piece.created && piece.ok).length;
  // Keep the reading order in the response, not the completion order.
  const order = new Map(items.map((item, index) => [item.title, index]));
  pieces.sort((a, b) => (order.get(a.title) ?? 0) - (order.get(b.title) ?? 0));
  return { ok: true, handle: raw.author.handle, title: raw.list.title, added, skipped, pieces };
}
