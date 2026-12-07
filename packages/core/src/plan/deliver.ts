import { eq } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { libraries, user, type ReadingPlan } from "@curio/core/db/schema";
import { emailConfigured, sendEmail } from "@curio/core/adapters/email";
import { renderPlanEmail } from "./email";
import { buildPlan, PLAN_FRESH_MS } from "./plan";

/**
 * Delivery: render the plan, email it, and run the schedule that decides when
 * each reader gets theirs.
 */

/** The hour it is right now in a reader's zone. Falls back to UTC on a bad zone. */
function localHour(timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone,
    }).formatToParts(new Date());
    const hour = parts.find((part) => part.type === "hour")?.value;
    return hour === undefined ? new Date().getUTCHours() : Number(hour);
  } catch {
    return new Date().getUTCHours();
  }
}

/** The plan as plain text: the email's text part, and what the CLI prints. */
export function renderPlan(plan: ReadingPlan): string {
  const lines = [plan.message.trim(), ""];
  if (plan.read) {
    const time = plan.read.minutes ? ` (${plan.read.minutes} min)` : "";
    const at = plan.read.startLine ? `, start at line ${plan.read.startLine}` : "";
    lines.push(`Read: ${plan.read.title}${time}${at}`, plan.read.why);
    if (plan.read.url) lines.push(plan.read.url);
  }
  if (plan.remember) {
    lines.push("", `Remember: "${plan.remember.quote}"`, `${plan.remember.title}. ${plan.remember.why}`);
  }
  return lines.join("\n").trim();
}

/** The subject line: the one thing to read, when there is one. */
function subjectFor(plan: ReadingPlan): string {
  return plan.read ? `Today: ${plan.read.title}` : "Today's reading";
}

/**
 * Email the plan to the reader.
 *
 * Email is the channel because a reader's newsletters already arrive there. No
 * recipient, or no way to send, is not an error: the plan is still written and
 * shown in the Today destination, and a scheduled job should not fail over a
 * missing address.
 */
export async function deliverPlan(
  plan: ReadingPlan,
  to: string | null | undefined,
): Promise<"email" | "none"> {
  if (!to || !emailConfigured()) return "none";
  const sent = await sendEmail({
    to,
    subject: subjectFor(plan),
    text: renderPlan(plan),
    html: await renderPlanEmail(plan, new Date()),
  }).catch(() => false);
  return sent ? "email" : "none";
}

/**
 * The scheduled run, across every reader.
 *
 * One plan a day each, at the hour they chose in their own zone. The freshness
 * check is what keeps it to one, however often this is called: a plan younger
 * than a day is skipped before any model call happens.
 */
export async function runScheduledPlans(deliver: boolean): Promise<number> {
  const rows = await db
    .select({
      libraryId: libraries.id,
      planAt: libraries.planAt,
      planHour: libraries.planHour,
      planTimezone: libraries.planTimezone,
      planEmail: libraries.planEmail,
      email: user.email,
    })
    .from(libraries)
    .innerJoin(user, eq(user.id, libraries.userId))
    .where(eq(libraries.planEnabled, true));

  let written = 0;
  for (const row of rows) {
    const stale = !row.planAt || Date.now() - row.planAt.getTime() >= PLAN_FRESH_MS;
    if (!stale || localHour(row.planTimezone) < row.planHour) continue;
    const plan = await buildPlan({ libraryId: row.libraryId }, { force: true });
    if (!plan) continue;
    if (deliver) await deliverPlan(plan, row.planEmail ?? row.email);
    written++;
  }
  return written;
}
