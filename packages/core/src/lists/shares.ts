import { randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { libraries, listRecipients, readingLists, type AvatarLook } from "@curio/core/db/schema";
import { userIdOf } from "@curio/core/account/users";
import { rawItems, rawListByToken } from "@curio/core/lists/lists";
import { isValidHandle, normalizeHandle } from "@curio/core/lists/profile";
import { acceptItems, type AcceptedPiece } from "@curio/core/lists/accept";
import type { Scope } from "@curio/core/account/scope";

/**
 * Private sharing.
 *
 * A share is a reading list behind an unguessable token, for one reader or a
 * few, instead of the open web. The list is the same artifact either way: the
 * snapshot rows a publish already builds, reached by `/s/<token>` rather than
 * `/l/<slug>`.
 *
 * Two audiences, independent of each other. The token is the link audience:
 * whoever holds it may read. `list_recipients` is the named audience: the list
 * appears in that reader's tray. A share can have either or both, and the owner
 * can revoke the link by clearing the token.
 *
 * The recipient still gets nothing in their library on send. Accepting runs
 * `acceptItems`, so the one rule holds: nothing arrives that the reader did not
 * choose.
 */

/** The private address. One function, so the path lives in one place. */
export function shareUrl(token: string): string {
  return `/s/${token}`;
}

/** 24 bytes, base64url: 32 URL-safe characters, not guessable, short to read aloud. */
function mintToken(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * Mint the list's token, or return the one it already has, and add the named
 * readers. Idempotent on both: sharing twice does not move a link already sent,
 * and a reader already shared with is not added again.
 *
 * The list's visibility is left alone. A draft becomes shared by gaining a
 * token; a public list gains one too, and is reachable both ways.
 */
export async function shareList(
  scope: Scope,
  id: number,
  handles: string[] = [],
): Promise<
  { ok: true; token: string; url: string; shared: number } | { ok: false; reason: string }
> {
  const userId = await userIdOf(scope);
  if (!userId) return { ok: false, reason: "No library for this reader." };

  const [row] = await db
    .select({ id: readingLists.id, shareToken: readingLists.shareToken })
    .from(readingLists)
    .where(and(eq(readingLists.id, id), eq(readingLists.userId, userId)))
    .limit(1);
  if (!row) return { ok: false, reason: "No list with that id." };

  let token = row.shareToken;
  if (!token) {
    token = mintToken();
    await db
      .update(readingLists)
      .set({ shareToken: token, updatedAt: new Date() })
      .where(eq(readingLists.id, id));
  }

  const shared = await addRecipients(scope, id, handles);
  return { ok: true, token, url: shareUrl(token), shared };
}

/**
 * Resolve handles to readers and add them to the tray. Unknown handles are
 * dropped rather than failing the share, and the owner is never a recipient.
 */
async function addRecipients(scope: Scope, listId: number, handles: string[]): Promise<number> {
  const userId = await userIdOf(scope);
  if (!userId || handles.length === 0) return 0;

  const wanted = [
    ...new Set(handles.map((handle) => normalizeHandle(handle)).filter(isValidHandle)),
  ];
  if (wanted.length === 0) return 0;

  const rows = await db
    .select({ userId: libraries.userId, handle: libraries.handle })
    .from(libraries)
    .where(inArray(libraries.handle, wanted));

  const values = rows
    .filter((reader) => reader.userId !== userId)
    .map((reader) => ({ listId, userId: reader.userId }));
  if (values.length === 0) return 0;

  await db.insert(listRecipients).values(values).onConflictDoNothing();
  return values.length;
}

/** Revoke the link. The list, its pieces, its public address and the tray all stay. */
export async function unshareList(scope: Scope, id: number): Promise<{ ok: boolean }> {
  const userId = await userIdOf(scope);
  if (!userId) return { ok: false };
  const result = await db
    .update(readingLists)
    .set({ shareToken: null, updatedAt: new Date() })
    .where(and(eq(readingLists.id, id), eq(readingLists.userId, userId)))
    .returning({ id: readingLists.id });
  return { ok: result.length > 0 };
}

// ── the tray ──────────────────────────────────────────────────────────────────

/** A list waiting in the reader's tray, as the tray renders it. */
export interface ReceivedShare {
  listId: number;
  slug: string;
  title: string;
  description: string;
  handle: string;
  name: string;
  look: AvatarLook | null;
  itemCount: number;
  preview: string[];
  sharedAt: string;
}

/**
 * The lists other readers shared with this one, newest first. A place, not a
 * feed: it only holds shares that were addressed to this reader by name, and a
 * share leaves it once accepted or dismissed.
 */
export async function receivedShares(scope: Scope, limit = 50): Promise<ReceivedShare[]> {
  const userId = await userIdOf(scope);
  if (!userId) return [];

  const rows = await db.execute<{
    list_id: number;
    slug: string;
    title: string;
    description: string;
    handle: string;
    name: string;
    look: AvatarLook | null;
    item_count: number;
    preview: string[] | null;
    created_at: Date;
  }>(sql`
    select
      r.list_id,
      l.slug,
      l.title,
      l.description,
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
      ) as preview,
      r.created_at
    from list_recipients r
    join reading_lists l on l.id = r.list_id
    join libraries lib on lib.user_id = l.user_id
    join "user" u on u.id = l.user_id
    where r.user_id = ${userId} and r.state = 'pending'
    order by r.created_at desc
    limit ${limit}
  `);

  return Array.from(rows).map((row) => ({
    listId: row.list_id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    handle: row.handle,
    name: row.name,
    look: row.look,
    itemCount: row.item_count,
    preview: row.preview ?? [],
    sharedAt: new Date(row.created_at).toISOString(),
  }));
}

/** The recipient row and the sharer's handle, for one list. */
async function recipientOf(listId: number, userId: string) {
  const [row] = await db
    .select({
      state: listRecipients.state,
      handle: libraries.handle,
    })
    .from(listRecipients)
    .innerJoin(readingLists, eq(readingLists.id, listRecipients.listId))
    .innerJoin(libraries, eq(libraries.userId, readingLists.userId))
    .where(and(eq(listRecipients.listId, listId), eq(listRecipients.userId, userId)))
    .limit(1);
  return row ?? null;
}

export interface AcceptOutcome {
  handle: string;
  title: string;
  added: number;
  skipped: number;
  pieces: AcceptedPiece[];
}

/** Accept a named share: every piece into the library, and the tray entry closes. */
export async function acceptReceivedShare(
  scope: Scope,
  listId: number,
): Promise<{ ok: true; outcome: AcceptOutcome } | { ok: false; reason: string }> {
  const userId = await userIdOf(scope);
  if (!userId) return { ok: false, reason: "No library for this reader." };

  const row = await recipientOf(listId, userId);
  if (!row?.handle) return { ok: false, reason: "That list was not shared with you." };

  const items = await rawItems(listId);
  const { added, skipped, pieces } = await acceptItems(scope, row.handle, items, {
    origin: "share",
  });
  await db
    .update(listRecipients)
    .set({ state: "accepted" })
    .where(and(eq(listRecipients.listId, listId), eq(listRecipients.userId, userId)));

  const [list] = await db
    .select({ title: readingLists.title })
    .from(readingLists)
    .where(eq(readingLists.id, listId))
    .limit(1);

  return {
    ok: true,
    outcome: { handle: row.handle, title: list?.title ?? "", added, skipped, pieces },
  };
}

/** Dismiss a named share. It leaves the tray; the list stays where it is. */
export async function dismissReceivedShare(scope: Scope, listId: number): Promise<{ ok: boolean }> {
  const userId = await userIdOf(scope);
  if (!userId) return { ok: false };
  const result = await db
    .update(listRecipients)
    .set({ state: "dismissed" })
    .where(and(eq(listRecipients.listId, listId), eq(listRecipients.userId, userId)))
    .returning({ id: listRecipients.id });
  return { ok: result.length > 0 };
}

/**
 * Accept a shared list by its link token. The same idempotence, provenance and
 * book clone as a named share or a public save, by the same function.
 */
export async function acceptSharedList(
  scope: Scope,
  token: string,
): Promise<{ ok: true; outcome: AcceptOutcome } | { ok: false; reason: string }> {
  const raw = await rawListByToken(token);
  if (!raw) return { ok: false, reason: "That share link is no longer live." };

  const items = await rawItems(raw.list.id);
  const { added, skipped, pieces } = await acceptItems(scope, raw.author.handle, items, {
    origin: "share",
  });
  return {
    ok: true,
    outcome: { handle: raw.author.handle, title: raw.list.title, added, skipped, pieces },
  };
}
