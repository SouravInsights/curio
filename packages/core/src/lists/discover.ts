import { and, eq, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { follows, libraries, type AvatarLook } from "@curio/core/db/schema";
import { userIdOf } from "@curio/core/account/users";
import { normalizeHandle } from "@curio/core/lists/profile";
import type { ListAuthor } from "@curio/core/lists/lists";
import type { Scope } from "@curio/core/account/scope";

/**
 * Discover: the published lists of everyone, and the readers behind them. The
 * only way another reader's reading reaches this one, and only because they
 * chose to publish it.
 */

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
    where l.visibility = 'public' and lib.handle is not null ${filter}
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
    join reading_lists l on l.user_id = lib.user_id and l.visibility = 'public'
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
