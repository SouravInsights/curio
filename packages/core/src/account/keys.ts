import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { apiKeys } from "@curio/core/db/schema";

/**
 * API keys: what a machine uses instead of a browser session.
 *
 * The session cookie is for a browser, and an agent is not one. Before this, the
 * only way to reach the MCP endpoint was to hand over a session token, which is
 * the same credential the browser holds, lives as long as the browser session,
 * and can only be revoked by signing out.
 *
 * A key is the conventional answer, so it is called one: named, deleted on its
 * own without signing anyone out, and stored as a hash so a leaked row is not a
 * usable key.
 *
 * The key itself exists once, at creation, and is never written down.
 */

const PREFIX = "curio_";
/** A hint of the key, enough to tell two of them apart in a list. */
const HINT = 6;

function hash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export interface ApiKey {
  id: number;
  name: string;
  prefix: string;
  lastUsedAt: Date | null;
  createdAt: Date;
}

/** Create one. The key is returned here and nowhere else, ever. */
export async function createKey(
  userId: string,
  name: string,
): Promise<ApiKey & { key: string }> {
  const secret = randomBytes(32).toString("base64url");
  const key = `${PREFIX}${secret}`;
  const [row] = await db
    .insert(apiKeys)
    .values({
      userId,
      name: name.trim().slice(0, 60),
      keyHash: hash(key),
      prefix: `${PREFIX}${secret.slice(0, HINT)}`,
    })
    .returning({
      id: apiKeys.id,
      name: apiKeys.name,
      prefix: apiKeys.prefix,
      createdAt: apiKeys.createdAt,
    });
  return { ...row!, lastUsedAt: null, key };
}

/** Every live key for this user. Never the key itself, because it is gone. */
export async function listKeys(userId: string): Promise<ApiKey[]> {
  return db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      prefix: apiKeys.prefix,
      lastUsedAt: apiKeys.lastUsedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));
}

/**
 * Delete one.
 *
 * The row stays and is stamped, rather than being removed: a key that was used
 * is worth being able to look up, and `key_hash` is unique, so a stamped row
 * can never be reissued to someone else by accident.
 */
export async function deleteKey(userId: string, id: number): Promise<boolean> {
  const rows = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  return rows.length > 0;
}

/** How stale `last_used_at` is allowed to get before it is written again. */
const TOUCH_MS = 60 * 60 * 1000;

/**
 * The user a key belongs to, or null.
 *
 * An unknown prefix is rejected without a query: a stolen request should not be
 * able to make the database do work. `last_used_at` is written at most hourly,
 * because it is a diagnostic, not a reason to write on every tool call.
 */
export async function resolveKey(key: string): Promise<string | null> {
  if (!key.startsWith(PREFIX)) return null;
  const [row] = await db
    .select({ id: apiKeys.id, userId: apiKeys.userId, lastUsedAt: apiKeys.lastUsedAt })
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, hash(key)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!row) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_MS) {
    await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));
  }
  return row.userId;
}
