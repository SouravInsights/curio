import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { documents } from "@curio/core/db/schema";
import { createAITelemetry, generateText, Output } from "@curio/core/platform/observability";
import { pipelineModel } from "@curio/core/adapters/model";
import type { Scope } from "@curio/core/account/scope";

/**
 * The two lines above a list, written for the reader.
 *
 * This is the quiet model call: it runs while the composer is open, from the
 * pieces already picked, and fills the title and description the reader would
 * otherwise have to write. Nothing is asked for and nothing is blocked on it —
 * the topic-derived title is there first, and the answer replaces it only if the
 * field is still untouched.
 *
 * The context is already on the row: each piece carries the title, the site, the
 * topics and the summary the pipeline wrote. So the prompt is the picked set,
 * nothing else, and it stays small however big the library is.
 */

const SYSTEM = `You write the two lines above a reading list: its title and its one-line description. One reader picked these pieces from their own library, and they are shown in reading order.

Title: two to four words, title case, plain. Say what the list actually holds — the subject the pieces share, named simply, the way a good reading-list title reads. "Attention and reading", "Notes on typography", "The SQLite papers", "Designing for speed". No metaphor, no essay-title flourish, no subtitle, no colon, no quotes, no trailing period. Never "A reading list about…".
Description: one sentence, at most 160 characters, in the reader's first person ("What I have read about…", "Notes toward…", "Everything I keep returning to about…"). Say what the list is about, and how it reads when the pieces have a shape: an argument, a set of counterpoints, a how-to, a tour.

Write only from what the pieces say. No marketing, no "curated", no "dive into", no emoji, no exclamation. If the pieces share no obvious subject, name the honest through-line instead of inventing one. Never mention that a model wrote this.`;

const copySchema = z.object({
  title: z.string(),
  description: z.string(),
});

export interface ListCopy {
  title: string;
  description: string;
  /**
   * Where it came from. `model` is the suggestion; `fallback` is the topic-based
   * default when the model is unavailable or shrugs. The fields fill either way
   * — a reader should never see an empty title because a model was down.
   */
  source: "model" | "fallback";
}

/** One line of context per piece, bounded so a long list cannot blow the prompt. */
function pieceLine(row: {
  title: string;
  site: string;
  topics: string[] | null;
  summary: string | null;
}): string {
  const meta = [row.site, row.topics?.length ? `topics: ${row.topics.join(", ")}` : null]
    .filter(Boolean)
    .join(" · ");
  const summary = row.summary ? `\n   ${row.summary.replace(/\s+/g, " ").slice(0, 280)}` : "";
  return `${row.title || "(untitled)"}${meta ? ` — ${meta}` : ""}${summary}`;
}

const MAX_PIECES = 24;

/**
 * A title, not a headline. Drop a subtitle, then hold it to five words — the
 * prompt asks for four, and this is the guard when a model ignores that.
 */
function cleanTitle(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["“'‘]+|["”'’]+$/g, "")
    .replace(/\s+/g, " ");
  const head = cleaned
    .split(/\s*[:—–|]\s*/)[0]!
    .replace(/\.+$/, "")
    .trim();
  return head.split(" ").filter(Boolean).slice(0, 5).join(" ").slice(0, 48).trim();
}

function cleanDescription(raw: string): string {
  return raw
    .trim()
    .replace(/^["“'‘]+|["”'’]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 200)
    .trim();
}

/** A small model occasionally shrugs. These are the shapes a shrug takes. */
const SHRUG = new Set([
  "hmm",
  "hmmm",
  "n/a",
  "na",
  "none",
  "untitled",
  "title",
  "list",
  "reading list",
  "misc",
  "unknown",
  "...",
]);

/**
 * Whether an answer is worth putting in the reader's fields. A title of one
 * filler word, or a description that just echoes the title, is not: the topic
 * fallback is better than a shrug, so this returns null instead.
 */
function isUsable(title: string, description: string): boolean {
  const lower = title.toLowerCase();
  if (lower.length < 3 || SHRUG.has(lower)) return false;
  if (title.split(" ").filter(Boolean).length > 5) return false;
  if (description.length < 24) return false;
  if (description.toLowerCase() === lower) return false;
  return true;
}

/**
 * The default when the model is not there: the pieces' most common topic, titled,
 * and one plain sentence about it. Worse than a good model title, better than an
 * empty field, and honest — it only claims what the topics already say.
 */
function fallbackCopy(pieces: { topics: string[] | null }[]): ListCopy | null {
  const counts = new Map<string, number>();
  for (const piece of pieces) {
    for (const topic of piece.topics ?? []) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) return null;
  const title = best[0].replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    title,
    description:
      pieces.length === 1
        ? `What I have read about ${best[0]}.`
        : `${pieces.length} pieces I have read about ${best[0]}.`,
    source: "fallback",
  };
}

/**
 * A title and a description for the picked pieces, or null when there is nothing
 * to write from or no model is wired. A missing key is not an error here — the
 * composer has its own fallback and the reader never sees a failure.
 */
export async function suggestListCopy(
  scope: Scope,
  documentIds: number[],
): Promise<ListCopy | null> {
  // Keep the reader's order, drop repeats, and bound the prompt.
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const id of documentIds) {
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_PIECES) break;
  }
  if (ids.length === 0) return null;

  const rows = await db
    .select({
      id: documents.id,
      title: documents.title,
      site: documents.site,
      topics: documents.topics,
      summary: documents.summary,
    })
    .from(documents)
    .where(and(eq(documents.libraryId, scope.libraryId), inArray(documents.id, ids)));
  if (rows.length === 0) return null;

  const byId = new Map(rows.map((row) => [row.id, row]));
  const pieces = ids
    .map((id) => byId.get(id))
    .filter((row): row is (typeof rows)[number] => Boolean(row));
  const body = pieces.map((row, index) => `${index + 1}. ${pieceLine(row)}`).join("\n\n");

  try {
    // Two attempts: a small model shrugs occasionally, and a second ask costs a
    // second and usually lands. A shrug is never written into the fields.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { output } = await generateText({
        model: pipelineModel(),
        telemetry: createAITelemetry({ functionId: "curio.lists.copy" }),
        abortSignal: AbortSignal.timeout(60_000),
        output: Output.object({ schema: copySchema }),
        prompt: `${SYSTEM}\n\nPieces, in reading order:\n\n${body}`,
      });
      if (!output) continue;
      const title = cleanTitle(output.title);
      const description = cleanDescription(output.description);
      if (isUsable(title, description)) return { title, description, source: "model" };
    }
  } catch {
    // No model key, a timeout, a malformed answer: fall through to the default
    // rather than leave the reader with an empty field.
  }
  return fallbackCopy(pieces);
}
