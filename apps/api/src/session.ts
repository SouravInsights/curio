import { fromNodeHeaders } from "better-auth/node";
import type { FastifyRequest } from "fastify";
import { auth } from "@curio/core/auth/index";
import { ensureLibraryForUser } from "@curio/core/account/resolve-scope";
import { resolveKey } from "@curio/core/account/keys";
import { userIdentity } from "@curio/core/account/users";
import type { Scope } from "@curio/core/account/scope";

/**
 * Request → library. Two credentials land here, and they are not the same kind
 * of thing:
 *
 * - the **app** sends a session cookie, which is a browser;
 * - an **agent** sends an API key, which the reader created and can delete
 *   without signing themselves out.
 *
 * Either way the user resolves to their library, created on first use. No route
 * trusts a client-sent id: this is the only place identity becomes a scope, and
 * the auth plugin runs it once per request.
 */
export interface AuthContext {
  user: { id: string; email: string; name: string };
  scope: Scope;
}

/**
 * A user's library id never changes, so the first lookup is kept for the life
 * of the process. The session itself already travels in a signed cookie, which
 * makes this the only query a request costs.
 */
const libraryIds = new Map<string, number>();

async function contextFor(userId: string, email: string, name: string): Promise<AuthContext> {
  let libraryId = libraryIds.get(userId);
  if (libraryId === undefined) {
    libraryId = await ensureLibraryForUser(userId);
    libraryIds.set(userId, libraryId);
  }
  return { user: { id: userId, email, name }, scope: { libraryId } };
}

/** The key on the request, if the header carries one. */
async function keyUserId(request: FastifyRequest): Promise<string | null> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return resolveKey(header.slice("Bearer ".length).trim()).catch(() => null);
}

export async function resolveAuth(request: FastifyRequest): Promise<AuthContext | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (session) return contextFor(session.user.id, session.user.email, session.user.name);

  const userId = await keyUserId(request);
  if (!userId) return null;

  const identity = await userIdentity(userId);
  return identity ? contextFor(identity.id, identity.email, identity.name) : null;
}

/**
 * The scope for a better-auth user id, used when an OAuth access token's `sub`
 * is the identity (web connectors). Kept next to `resolveAuth` so the two
 * identity paths share one cache and one library lookup.
 */
export async function scopeForUserId(userId: string): Promise<AuthContext | null> {
  const identity = await userIdentity(userId);
  return identity ? contextFor(identity.id, identity.email, identity.name) : null;
}
