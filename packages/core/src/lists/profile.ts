import { eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { libraries, user, type AvatarLook } from "@curio/core/db/schema";
import { slugify } from "@curio/core/platform/text";
import { userIdOf } from "@curio/core/account/users";
import type { Scope } from "@curio/core/account/scope";

/**
 * The reader's public identity: handle, display name, bio, avatar. Separate from
 * the agent's persona (`account/persona.ts`), which is the model-written
 * portrait. One is for the reader in the world; the other is for the agent.
 */

/** The public handle: `@sourav`, stored without the `@`. */
export function normalizeHandle(input: string): string {
  return slugify(input.replace(/^@+/, "")).slice(0, 24);
}

const HANDLE_RE = /^[a-z0-9][a-z0-9-]{1,23}$/;

/** Whether a normalized handle is usable at all. */
export function isValidHandle(handle: string): boolean {
  return HANDLE_RE.test(handle);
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
 * The reader's handle, derived once from their email when they first publish.
 * Publishing never stops to ask for it: the profile is not a prerequisite for a
 * list, and the handle can be changed on the profile page.
 *
 * A collision is resolved by suffixing, not by failing, so the first publish
 * always succeeds.
 */
export async function ensureHandle(userId: string, scope: Scope): Promise<string> {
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
