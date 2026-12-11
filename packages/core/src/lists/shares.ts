import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { readingLists } from "@curio/core/db/schema";
import { userIdOf } from "@curio/core/account/users";
import { rawItems, rawListByToken } from "@curio/core/lists/lists";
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
 * The token is the capability. Whoever holds it may read, and the owner can
 * revoke it by clearing the token, which is the whole of the access rule. The
 * recipient still gets nothing in their library on send; accepting runs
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
 * Mint the list's token, or return the one it already has. Idempotent: sharing
 * twice does not move the link a reader already sent.
 *
 * The list's visibility is left alone. A draft becomes shared by gaining a
 * token; a public list gains one too, and is reachable both ways.
 */
export async function shareList(
  scope: Scope,
  id: number,
): Promise<{ ok: true; token: string; url: string } | { ok: false; reason: string }> {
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
  return { ok: true, token, url: shareUrl(token) };
}

/** Revoke the link. The list, its pieces and its public address all stay. */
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

export interface AcceptOutcome {
  handle: string;
  title: string;
  added: number;
  skipped: number;
  pieces: AcceptedPiece[];
}

/**
 * Accept a shared list: every piece into the reader's library. The same
 * idempotence, provenance and book clone as a public save, by the same function.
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
