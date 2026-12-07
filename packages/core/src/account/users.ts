import { eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { user } from "@curio/core/db/schema";

/**
 * The identity behind a request.
 *
 * The session carries it when a browser is asking. A request with an API key
 * carries only the key, so the key resolves to an id and the id resolves here.
 */
export async function userIdentity(
  userId: string,
): Promise<{ id: string; email: string; name: string } | null> {
  const [row] = await db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row ?? null;
}
