import { and, asc, cosineDistance, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@curio/core/db/index";
import { documents, libraries, passages } from "@curio/core/db/schema";
import { createAITelemetry, generateObject } from "@curio/core/platform/observability";
import { embedTexts } from "@curio/core/ingest/embed";
import { pipelineModel } from "@curio/core/adapters/model";
import { readingSkills } from "@curio/core/agent/skills";
import { libraryCounts, listKinds, listTopics } from "@curio/core/documents/library";
import { reviewStats } from "@curio/core/reviews";
import type { Scope } from "@curio/core/account/scope";

/**
 * The questions the Ask tab opens with.
 *
 * The personal site learned this the hard way. A hand-written list drifts into
 * title-echoes; a template ("what have I read about X") produces a door that
 * opens onto nothing when X is one document. So the questions are written for
 * this library — a model reads its formats, subjects and recent titles — and
 * then **checked twice**: it must retrieve a passage, and a model must agree the
 * passages support it. A chip is a promise that there is something behind it.
 *
 * The set is cached on the library, because it changes only when the reading
 * does. Without a model key the deterministic templates stand in, so the tab is
 * never empty.
 */

/**
 * A chip is one of two kinds. An **action** comes from the reading skills, a
 * door the reader opens now. A **subject** comes from the library's own map, a
 * thread to pull. The web places them so a row is never three subjects deep.
 */
export type SuggestionKind = "action" | "subject";

export interface Suggestion {
  kind: SuggestionKind;
  question: string;
}

const FRESH_MS = 24 * 60 * 60 * 1000;
/** A question must pull a passage at least this close to be worth showing. */
const MIN_SIMILARITY = 0.35;
/** Recent titles handed to the model, as the map of the library. */
const MAP_DOCS = 60;
/** Asked for beyond the cap, so a rejected question leaves no hole. */
const ASKED = 18;
const WANTED = 12;
/** Passages handed to the truth check as the evidence behind a chip. */
const EVIDENCE_PASSAGES = 3;
/** Questions one truth-check call reads. */
const CHECK_BATCH = 10;

const SYSTEM = [
  "You write the questions a reader sees on their own reading library, before",
  "they know what to search for. Three jobs: remember what the library holds,",
  "meet connected ideas, and follow curiosity.",
  "",
  "Voice:",
  "- Short. 3 to 8 words. A question or a subject label.",
  "- Plain, the way a curious person asks out loud. Nothing clever.",
  "- No hooks, no clickbait, no marketing language, no suspense.",
  "",
  "Kinds, mixed:",
  "- A subject the library keeps returning to. Most of them.",
  "- A question about one piece, naming its subject.",
  "- A question that only works by crossing two or three pieces.",
  "- A request for a set of reading of one kind, such as 'what to read on X'.",
  "",
  "Rules:",
  "- Every question must be answerable from the library below. Invent nothing.",
  "- Name the subjects this reader actually reads about.",
  "- Sentence case. No trailing question mark. One clause.",
  "- Never these empty shapes: 'updates on X', 'where to find X', 'best X',",
  "  'how to improve X', 'what is trending in X'.",
  "- Spread out: at most two questions may share a subject.",
].join("\n");

/**
 * The truth check. Retrieval only proves a chip has *a* home in the library; it
 * says nothing about whether the chip is true, specific, or worth a doorway.
 * So every survivor is read against the passages it retrieved and dropped when
 * it states something the passages do not say, or when it is vague enough to
 * mean anything. This is the stage that catches a chip that retrieves but says
 * nothing.
 */
const CHECK_SYSTEM = [
  "You check suggestion questions for a reader's own library before they",
  "appear. Each question comes with the passages it retrieved.",
  "",
  "Drop the question when any of these is true:",
  "- The passages do not say what the question states: a number, a name, a",
  "  frequency, a claim.",
  "- It is vague: no concrete subject, or a phrase that could mean anything.",
  "- It reads like copy or marketing rather than a question.",
  "- It asks who someone is, or asks for an audience, rather than about their",
  "  work.",
  "Keep it when the passages support a plain, specific question. A short",
  "subject label is fine when it names a concrete subject the passages cover.",
  "Answer for every question, in the order given, with a short reason.",
].join("\n");

const CheckSchema = z.object({
  verdicts: z.array(
    z.object({
      question: z.string(),
      verdict: z.enum(["keep", "drop"]),
      reason: z.string(),
    }),
  ),
});

export async function suggestions(scope: Scope, limit = WANTED): Promise<Suggestion[]> {
  const [actions, subjects] = await Promise.all([actionChips(scope), subjectSuggestions(scope)]);
  // Actions first: they are the shortest path to using the app. The web places
  // the two kinds, so the rows mix rather than stacking subjects.
  return [...actions, ...subjects].slice(0, limit);
}

/**
 * The things the reader can ask Curio to do. Each chip is bound to a skill
 * that ships on disk, so the tab can never offer a job the agent has no
 * playbook for. The gate reads the library, so it can never offer a job the
 * library cannot fill, and the wording carries the live count: a pile with a
 * number on it is a pile the reader can imagine finishing.
 *
 * The six claims the agent makes have a chip each: triage, pitch, the daily
 * briefing, archive (through triage), connection, and recall/quiz. A chip that
 * is missing for a reader is missing because the library has nothing behind it,
 * never because the capability was hidden.
 */
async function actionChips(scope: Scope): Promise<Suggestion[]> {
  const [counts, review] = await Promise.all([libraryCounts(scope), reviewStats(scope)]);
  const installed = new Set(readingSkills().map((skill) => skill.name));
  const chips: Suggestion[] = [];
  const add = (skill: string, question: string) => {
    if (installed.has(skill)) chips.push({ kind: "action", question });
  };

  // "What you have started" is both piles: unread and half-read. Triage now
  // walks them together, so the count and the chip say so.
  const waiting = counts.unread + counts.reading;
  if (waiting > 0) add("triage", `Triage ${waiting} waiting`);
  if (review.total > 0) {
    add("recall", `Review ${review.total} highlight${review.total === 1 ? "" : "s"}`);
  }
  if (counts.read > 0) add("quiz", "Quiz me on something I read");
  if (counts.read > 0) add("reader-recap", `Recap my ${counts.read} recent reads`);
  if (counts.all >= 4) add("connect", "What do the things I have read disagree about");
  if (counts.all >= 8) add("surprise-me", "Surprise me with something in my library");
  // The daily briefing is a tool, not a skill on disk, so it is not gated on
  // one. It is offered whenever there is something to plan.
  if (waiting > 0 || review.due > 0) {
    chips.push({ kind: "action", question: "What is my plan today" });
  }
  return chips;
}

/** The questions written for the library itself, cached; templates without a key. */
async function subjectSuggestions(scope: Scope): Promise<Suggestion[]> {
  const cached = await readCache(scope);
  if (cached && Date.now() - cached.at < FRESH_MS) return asSubjects(cached.questions);

  const generated = await generate(scope).catch(() => null);
  if (generated?.length) {
    await writeCache(scope, generated).catch(() => undefined);
    return asSubjects(generated);
  }
  return asSubjects(await fallback(scope));
}

const asSubjects = (questions: string[]): Suggestion[] =>
  questions.map((question) => ({ kind: "subject", question }));

/** The map of the library, then the model, then a check on every question. */
async function generate(scope: Scope): Promise<string[]> {
  const [topics, kinds, rows] = await Promise.all([
    listTopics(scope),
    listKinds(scope),
    db
      .select({ title: documents.title })
      .from(documents)
      .where(
        and(
          eq(documents.libraryId, scope.libraryId),
          isNull(documents.hiddenAt),
          eq(documents.visibility, "library"),
          ne(documents.readState, "archived"),
        ),
      )
      .orderBy(desc(documents.addedAt))
      .limit(MAP_DOCS),
  ]);

  const map = [
    "Formats in this library:",
    ...kinds.map((kind) => `- ${kind.name} (${kind.count})`),
    "",
    "Subjects the reader keeps returning to:",
    ...topics.slice(0, 40).map((topic) => `- ${topic.name} (${topic.count})`),
    "",
    "Recent reading:",
    ...rows.map((row) => `- ${row.title || "(untitled)"}`),
  ].join("\n");

  const { object } = await generateObject({
    model: pipelineModel(),
    telemetry: createAITelemetry({ functionId: "curio.suggestions.questions" }),
    schema: z.object({ questions: z.array(z.string()) }),
    prompt: `${SYSTEM}\n\nWrite ${ASKED} questions for this library.\n\n${map}`,
  });

  // Embed every candidate in one call. A query embedding is a network round
  // trip; one per candidate made this path slow.
  const questions: string[] = [];
  const seen = new Set<string>();
  for (const raw of object.questions) {
    const question = raw.trim().replace(/\?+$/, "");
    const key = question.toLowerCase();
    if (!question || seen.has(key)) continue;
    seen.add(key);
    questions.push(question);
  }
  if (!questions.length) return [];
  const vectors = await embedTexts(questions);

  // First check, retrieval: a chip must pull a passage that is genuinely close.
  // The passages are kept, because they are the evidence the truth check reads.
  const candidates: { question: string; evidence: string }[] = [];
  for (let index = 0; index < questions.length; index++) {
    const hits = await topPassages(vectors[index]!, scope.libraryId);
    if (!hits.length || hits[0]!.similarity < MIN_SIMILARITY) continue;
    candidates.push({
      question: questions[index]!,
      evidence: hits
        .map((hit) => `${hit.title || "(untitled)"}: ${hit.content.slice(0, 240)}`)
        .join("\n   "),
    });
    if (candidates.length >= ASKED) break;
  }

  return truthCheck(candidates);
}

/**
 * Second check, truth and substance. Retrieval proves a chip has a home; this
 * proves the home is good. A model reads each chip against the passages it
 * pulled and drops anything vague, unsupported or misstated.
 */
async function truthCheck(
  candidates: { question: string; evidence: string }[],
): Promise<string[]> {
  const kept: string[] = [];
  for (let start = 0; start < candidates.length; start += CHECK_BATCH) {
    const batch = candidates.slice(start, start + CHECK_BATCH);
    const { object } = await generateObject({
      model: pipelineModel(),
      telemetry: createAITelemetry({ functionId: "curio.suggestions.check" }),
      schema: CheckSchema,
      system: CHECK_SYSTEM,
      prompt: batch
        .map(
          (candidate, index) =>
            `${index + 1}. ${candidate.question}\n   evidence: ${candidate.evidence}`,
        )
        .join("\n\n"),
    });
    // Match on the question. A verdict with no candidate is ignored; a
    // candidate with no verdict is dropped, because silence is not a keep.
    const verdicts = new Map(
      object.verdicts.map((verdict) => [verdict.question.trim().toLowerCase(), verdict.verdict]),
    );
    for (const candidate of batch) {
      if (verdicts.get(candidate.question.toLowerCase()) === "keep") kept.push(candidate.question);
      if (kept.length >= WANTED) return kept;
    }
  }
  return kept;
}

/** The nearest passages to a question vector, with how close each one is. */
async function topPassages(
  vector: number[],
  libraryId: number,
  limit = EVIDENCE_PASSAGES,
): Promise<{ similarity: number; content: string; title: string }[]> {
  const distance = sql<number>`${cosineDistance(passages.embedding, vector)}`;
  const rows = await db
    .select({ distance, content: passages.content, title: documents.title })
    .from(passages)
    .innerJoin(documents, eq(documents.id, passages.documentId))
    .where(
      and(
        eq(documents.libraryId, libraryId),
        isNull(documents.hiddenAt),
        eq(documents.visibility, "library"),
        ne(documents.readState, "archived"),
      ),
    )
    .orderBy(asc(distance))
    .limit(limit);
  return rows.map((row) => ({
    similarity: 1 - row.distance,
    content: row.content,
    title: row.title,
  }));
}

async function readCache(scope: Scope): Promise<{ questions: string[]; at: number } | null> {
  const [row] = await db
    .select({
      questions: libraries.suggestions,
      updatedAt: libraries.suggestionsUpdatedAt,
    })
    .from(libraries)
    .where(eq(libraries.id, scope.libraryId))
    .limit(1);
  if (!row?.questions?.length || !row.updatedAt) return null;
  return { questions: row.questions, at: row.updatedAt.getTime() };
}

async function writeCache(scope: Scope, questions: string[]): Promise<void> {
  await db
    .update(libraries)
    .set({ suggestions: questions, suggestionsUpdatedAt: new Date() })
    .where(eq(libraries.id, scope.libraryId));
}

/** A question per reading format. Only the formats a reader actually reads. */
const KIND_CHIPS: Record<string, string> = {
  book: "what are the main ideas in the books I have read",
  article: "what are the best articles I have saved",
  newsletter: "what did the newsletters I read say",
  pdf: "what is in the PDFs I have saved",
  note: "what have I written in my own notes",
};

const TOPIC_TEMPLATES = [
  (topic: string) => `what have I read about ${topic}`,
  (topic: string) => `what did I highlight about ${topic}`,
  (topic: string) => `what should I read next on ${topic}`,
  (topic: string) => `how does my reading on ${topic} connect`,
];

/**
 * What the tab shows when no model is wired. Derived from the reader's own
 * topics and formats, so the first screen is still about this library; only the
 * subjects with more than one document behind them, so a chip has something to
 * open onto.
 */
async function fallback(scope: Scope): Promise<string[]> {
  const [topics, kinds] = await Promise.all([listTopics(scope), listKinds(scope)]);

  const chips: string[] = [];
  const topTopics = topics
    .filter((topic) => topic.count >= 2)
    .slice(0, 6)
    .map((topic) => topic.name);
  for (let template = 0; template < TOPIC_TEMPLATES.length; template++) {
    for (const topic of topTopics) {
      chips.push(TOPIC_TEMPLATES[template]!(topic));
    }
  }
  for (const kind of kinds) {
    const chip = KIND_CHIPS[kind.name];
    if (chip && kind.count >= 3) chips.push(chip);
  }

  return [...new Set(chips)];
}
