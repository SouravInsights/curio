import { eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { libraries, user } from "@curio/core/db/schema";
import type { Scope } from "@curio/core/account/scope";

/**
 * The reader's controls for the briefing, and where it is sent. Separate from
 * building the plan: these are read and written by Settings, the build is not.
 */

/** The reader's controls for the briefing. */
export interface PlanSettings {
  enabled: boolean;
  /** Local hour, 0-23, in `timezone`. */
  hour: number;
  /** IANA zone, e.g. Asia/Kolkata. */
  timezone: string;
  /** Overrides the account address. Null means "send it to the account email". */
  email: string | null;
}

export async function getPlanSettings(scope: Scope): Promise<PlanSettings> {
  const [row] = await db
    .select({
      enabled: libraries.planEnabled,
      hour: libraries.planHour,
      timezone: libraries.planTimezone,
      email: libraries.planEmail,
    })
    .from(libraries)
    .where(eq(libraries.id, scope.libraryId))
    .limit(1);
  return row ?? { enabled: true, hour: 7, timezone: "UTC", email: null };
}

export async function savePlanSettings(
  scope: Scope,
  patch: Partial<PlanSettings>,
): Promise<PlanSettings> {
  await db
    .update(libraries)
    .set({
      ...(patch.enabled === undefined ? {} : { planEnabled: patch.enabled }),
      ...(patch.hour === undefined ? {} : { planHour: Math.min(23, Math.max(0, patch.hour)) }),
      ...(patch.timezone === undefined ? {} : { planTimezone: patch.timezone }),
      ...(patch.email === undefined ? {} : { planEmail: patch.email?.trim() || null }),
    })
    .where(eq(libraries.id, scope.libraryId));
  return getPlanSettings(scope);
}

/** Where this library's briefing goes: the override, or the account address. */
export async function recipientFor(scope: Scope): Promise<string | null> {
  const [row] = await db
    .select({ override: libraries.planEmail, email: user.email })
    .from(libraries)
    .innerJoin(user, eq(user.id, libraries.userId))
    .where(eq(libraries.id, scope.libraryId))
    .limit(1);
  return row?.override ?? row?.email ?? null;
}
