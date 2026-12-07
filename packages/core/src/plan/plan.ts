import { and, desc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@curio/core/db/index";
import { documents, libraries, passages, user, type ReadingPlan } from "@curio/core/db/schema";
import { generateObject } from "@curio/core/platform/observability";
import { pipelineModel } from "@curio/core/adapters/model";
import { emailConfigured, sendEmail } from "@curio/core/adapters/email";
import { renderPlanEmail } from "./email";
import { getProfile } from "@curio/core/account/profile";
import { reviewQueue } from "@curio/core/reviews";
import type { Scope } from "@curio/core/account/scope";

/**
 * The reading plan — the agent's own job, done on a schedule.
 *
 * Every other surface waits to be asked. This one does not. Once a day it looks
 * at what the reader has open and unfinished, at what they just finished, and at
 * the marks they are about to forget, and it puts exactly two things in front of
 * them: one to read, one to remember. Each with the reason *this* reader is
 * getting it, and each pointing at a line so the tap lands on the sentence that
 * matters.
 *
 * The rule that shapes it: the agent never reads for the reader. The plan routes
 * attention — a reason to open a piece — and never summarizes an unread one.
 * That is why `why` is a pointer and not a précis, and why the picks carry a
 * document id, a line and a mark id rather than a description.
 *
 * The model chooses; this file prepares the ground and verifies the choice. A
 * pick that names a document or a mark the reader does not have is dropped, not
 * repaired.
 */

/** A plan older than this is yesterday's. The scheduled run replaces it. */
export const PLAN_FRESH_MS = 20 * 60 * 60 * 1000;
/** Pieces offered to the model: what they have not started, and what they have. */
const CANDIDATES = 15;
/** Recently finished pieces, so the plan can connect to them. */
const FINISHED_CANDIDATES = 8;
/** Marks due for recall, offered as the "remember" half. */
const RECALL_CANDIDATES = 8;
/** Lead passages shown per candidate, so the model can name a line. */
const LEAD_PASSAGES = 2;
/** Characters of a passage the model sees. Enough for the shape, not the essay. */
const PASSAGE_CHARS = 260;
/** Words per minute, for the reading time shown on the pick. */
const WORDS_PER_MINUTE = 220;

const SYSTEM = [
  "You write one reader's plan for today, from their own library. Two picks and",
  "a nudge. Not a digest, not a report.",
  "",
  "The rule: never summarize an unread piece. You are giving a reason to open",
  "it, never a summary of what is inside.",
  "",
  "How it should sound. A person telling a friend what to read next, not a",
  "copywriter:",
  "- Plain words. Short sentences. One idea each.",
  "- The concrete thing, never the idea of it. \"There are ninety seconds left in",
  "  this one\" beats \"this is the shortest path to a finished thing\".",
  "- Say what to read and why. Never tell the reader what today is for.",
  "- Never state how many pieces there are, or how many are unfinished. You",
  "  will get it wrong, and a wrong number makes the rest of the note noise.",
  "- Banned, because every one of them reads as machine-written:",
  "  - the \"not X, but Y\" turnaround, in any form, including \"X is for A, not B\".",
  "  - abstract nouns: attention, friction, intention, momentum, clarity.",
  "  - balanced clauses, as in \"close enough that X, far enough that Y\".",
  "  - em dashes, semicolons, and lists of three.",
  "- Machine-written, do not write this: \"Every piece on this list is unfinished,",
  "  so none of them have stopped costing you attention. Today is for closing,",
  "  not opening.\"",
  "- A person, write like this: \"Four of these are half-read. This one has ninety",
  "  seconds left.\"",
  "",
  "What to write:",
  "- ONE piece to read, and why. Pick the piece that continues what they are",
  "  already thinking about, or that argues with something they just finished.",
  "- ONE of their own highlights to remember, and why it matters now.",
  "- A nudge: one or two sentences. No headings, no labels, and do not restate",
  "  the two picks. It is the line above them.",
  "",
  "The why is the whole value. One sentence, twenty-five words at most. It must",
  "do one of these:",
  "- Name the connection. \"This is the counter-argument to the piece you finished",
  "  Tuesday\" beats \"this will interest you\". Name the other piece.",
  "- Give a concrete handle: a length, a number, a name, a claim it makes.",
  "- Say why now. \"You saved this three weeks ago and it is the last thing on the",
  "  subject you have not read\" beats \"a good read\".",
  "Never praise the piece. Never describe its contents. Never put a line number in",
  "the why, the line travels with the pick already.",
  "",
  "How to choose:",
  "- Write to the person described below, not to a generic reader.",
  "- Something they already started and left at 60% is the strongest pick there",
  "  is. Finishing beats starting.",
  "- A connection to something they just finished is the next strongest.",
  "- For the read pick, set startLine to the line where they should begin, using",
  "  the line spans you are given. Pick the line that carries the reason.",
  "- If nothing in the pile is worth their time, return null for read. If no",
  "  highlight is worth returning today, return null for remember. An empty half",
  "  is honest; a filler pick is not.",
].join("\n");

const PlanSchema = z.object({
  message: z
    .string()
    .describe(
      "One or two sentences to the reader: the nudge above the two picks. No headings, no labels, do not restate the picks.",
    ),
  read: z
    .object({
      documentId: z.number().int().describe("The id of the piece to read"),
      why: z
        .string()
        .describe("The reason to open it: the connection, the concrete handle, or why now."),
      startLine: z
        .number()
        .int()
        .nullable()
        .describe("The line to open at, from the spans given"),
    })
    .nullable()
    .describe("The one thing to read, or null when nothing is worth it"),
  remember: z
    .object({
      clientId: z.string().describe("The client id of the highlight to remember"),
      why: z.string().describe("Why it matters now, for this reader"),
    })
    .nullable()
    .describe("The one highlight to remember, or null when none is worth it"),
});

/** One generation. Called twice at most, when the first message is unusable. */
async function generatePlan(prompt: string) {
  const { object } = await generateObject({
    model: pipelineModel(),
    schema: PlanSchema,
    system: SYSTEM,
    prompt,
  });
  return object;
}

/**
 * A nudge, or the model acknowledging its instructions.
 *
 * The two are told apart by shape, not by meaning: "Understood!" is eleven
 * characters with no space in it, and a nudge is a sentence. The picks are
 * unaffected when this happens, which is what makes it worth catching here
 * rather than trusting the whole object.
 */
function usableMessage(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 20 || !trimmed.includes(" ")) return false;
  return !/^(understood|ok(ay)?|sure|got it|certainly|absolutely|done)[.!\s]*$/i.test(trimmed);
}

/** When the model will not write the nudge, say the plain thing instead. */
function fallbackMessage(read: ReadingPlan["read"]): string {
  if (read?.progress) return "Pick up where you left off.";
  if (read) return "One thing to read today.";
  return "One thing to remember today.";
}

/** The stored plan, with when it was written. */
export async function getPlan(
  scope: Scope,
): Promise<{ plan: ReadingPlan; at: Date } | null> {
  const [row] = await db
    .select({ plan: libraries.plan, at: libraries.planAt })
    .from(libraries)
    .where(eq(libraries.id, scope.libraryId))
    .limit(1);
  if (!row?.plan || !row.at) return null;
  return { plan: row.plan, at: row.at };
}

/**
 * The plan for today, written if it is missing or yesterday's.
 *
 * `force` writes a new one regardless. Both the scheduled job and the in-app
 * agent come through here, so the reader sees the same pick whichever door they
 * open.
 */
export async function buildPlan(
  scope: Scope,
  opts: { force?: boolean } = {},
): Promise<ReadingPlan | null> {
  if (!opts.force) {
    const existing = await getPlan(scope);
    if (existing && Date.now() - existing.at.getTime() < PLAN_FRESH_MS) return existing.plan;
  }

  const [candidates, finished, dueCards, profile] = await Promise.all([
    db
      .select({
        id: documents.id,
        title: documents.title,
        kind: documents.kind,
        site: documents.site,
        url: documents.url,
        topics: documents.topics,
        summary: documents.summary,
        wordCount: documents.wordCount,
        readState: documents.readState,
        readProgress: documents.readProgress,
      })
      .from(documents)
      .where(
        and(
          eq(documents.libraryId, scope.libraryId),
          isNull(documents.hiddenAt),
          eq(documents.visibility, "library"),
          inArray(documents.readState, ["unread", "reading"]),
          ne(documents.readStatus, "failed"),
        ),
      )
      .orderBy(sql`${documents.lastReadAt} desc nulls last`, desc(documents.addedAt))
      .limit(CANDIDATES),
    db
      .select({
        id: documents.id,
        title: documents.title,
        topics: documents.topics,
        summary: documents.summary,
      })
      .from(documents)
      .where(
        and(
          eq(documents.libraryId, scope.libraryId),
          isNull(documents.hiddenAt),
          eq(documents.visibility, "library"),
          eq(documents.readState, "read"),
        ),
      )
      .orderBy(sql`${documents.lastReadAt} desc nulls last`)
      .limit(FINISHED_CANDIDATES),
    reviewQueue(scope, RECALL_CANDIDATES),
    getProfile(scope),
  ]);

  // Nothing to route. An empty plan is not worth storing or sending.
  if (candidates.length === 0 && dueCards.length === 0) return null;

  // The opening lines of each candidate, so the pick can name a line to start
  // at rather than a whole document. idx 0 is the summary; the prose starts at 1.
  const leads = candidates.length
    ? await db
        .select({
          documentId: passages.documentId,
          startLine: passages.startLine,
          endLine: passages.endLine,
          content: passages.content,
        })
        .from(passages)
        .where(
          and(
            inArray(
              passages.documentId,
              candidates.map((row) => row.id),
            ),
            gte(passages.idx, 1),
            lte(passages.idx, LEAD_PASSAGES),
          ),
        )
        .orderBy(passages.documentId, passages.idx)
    : [];
  const leadsByDocument = new Map<number, typeof leads>();
  for (const lead of leads) {
    const list = leadsByDocument.get(lead.documentId) ?? [];
    list.push(lead);
    leadsByDocument.set(lead.documentId, list);
  }

  const context = [
      profile ? `The reader:\n${profile}` : "The reader: no profile written yet.",
      "",
      candidates.length
        ? [
            "What they have not finished, most recently opened first:",
            ...candidates.map((row) => {
              const state =
                row.readState === "reading" && row.readProgress > 0
                  ? ` — started, ${row.readProgress}% in`
                  : "";
              const time = row.wordCount
                ? `, ~${Math.max(1, Math.round(row.wordCount / WORDS_PER_MINUTE))} min`
                : "";
              const lead = (leadsByDocument.get(row.id) ?? [])
                .map(
                  (p) =>
                    `  lines ${p.startLine}-${p.endLine}: ${p.content.replace(/\s+/g, " ").slice(0, PASSAGE_CHARS)}`,
                )
                .join("\n");
              return [
                `- [${row.id}] ${row.title || "(untitled)"} (${row.kind}${row.site ? `, ${row.site}` : ""}${time})${state}`,
                row.topics?.length ? `  topics: ${row.topics.join(", ")}` : null,
                row.summary ? `  summary: ${row.summary}` : "  (not read into the library yet)",
                lead || null,
              ]
                .filter(Boolean)
                .join("\n");
            }),
          ].join("\n")
        : "They have nothing unread and nothing in progress.",
      "",
      finished.length
        ? [
            "Recently finished, so the pick can connect to them:",
            ...finished.map(
              (row) =>
                `- ${row.title || "(untitled)"}${row.topics?.length ? ` (${row.topics.join(", ")})` : ""}`,
            ),
          ].join("\n")
        : "They have finished nothing recently.",
      "",
      dueCards.length
        ? [
            "Their own highlights due for recall. Choose at most one as the remember pick:",
            ...dueCards.map(
              (card) =>
                `- [${card.clientId}] "${card.quote.slice(0, 200)}" — from ${card.title}`,
            ),
          ].join("\n")
        : "No highlights are due for recall.",
  ].join("\n");

  // The closing line earns its place: without a task sitting last, the model
  // sometimes answers the instructions ("Understood!") instead of writing the
  // nudge, and the picks come back fine while the message does not.
  const prompt = `${context}\n\nWrite the plan now: the message, then the two picks. The message is one or two sentences to the reader, not a reply to these instructions.`;

  let object = await generatePlan(prompt);
  if (!usableMessage(object.message)) object = await generatePlan(prompt);

  const read = object.read
    ? (() => {
        const match = candidates.find((row) => row.id === object.read!.documentId);
        if (!match) return null;
        return {
          documentId: match.id,
          title: match.title || "(untitled)",
          url: match.url,
          kind: match.kind,
          why: object.read.why,
          minutes: match.wordCount
            ? Math.max(1, Math.round(match.wordCount / WORDS_PER_MINUTE))
            : null,
          startLine: object.read.startLine,
          progress: match.readState === "reading" && match.readProgress > 0 ? match.readProgress : null,
        };
      })()
    : null;

  const remember = object.remember
    ? (() => {
        const match = dueCards.find((card) => card.clientId === object.remember!.clientId);
        if (!match) return null;
        return {
          clientId: match.clientId,
          documentId: match.documentId,
          title: match.title,
          quote: match.quote,
          why: object.remember.why,
          startLine: match.startLine,
          endLine: match.endLine,
        };
      })()
    : null;

  // A piece they already started resumes where they left off, not at a line the
  // model happened to see. The model's line is for a cold start.
  if (read?.progress) {
    const [span] = await db
      .select({ last: sql<number>`coalesce(max(${passages.endLine}), 0)::int` })
      .from(passages)
      .where(eq(passages.documentId, read.documentId));
    const total = span?.last ?? 0;
    if (total > 0) read.startLine = Math.max(1, Math.round((read.progress / 100) * total));
  }

  if (!read && !remember) return null;

  const plan: ReadingPlan = {
    message: usableMessage(object.message) ? object.message.trim() : fallbackMessage(read),
    read,
    remember,
  };
  await savePlan(scope, plan);
  return plan;
}

/** Write a plan over whatever was there. The new day replaces the old. */
export async function savePlan(scope: Scope, plan: ReadingPlan): Promise<{ at: Date }> {
  const at = new Date();
  await db
    .update(libraries)
    .set({ plan, planAt: at })
    .where(eq(libraries.id, scope.libraryId));
  return { at };
}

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
