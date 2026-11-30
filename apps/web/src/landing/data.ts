/**
 * The landing page's fixture data.
 *
 * Everything on the page is real words about a real product: a passage that
 * forgets itself, the lines that survive it, a recall card, a terminal take,
 * the keymap as caps. Nothing is lorem, and nothing pretends to be the
 * visitor's own library — the fixtures are labelled where they could be
 * mistaken for the real thing.
 */

/**
 * The evaporation hero. The opening line is the headline and it stays; the
 * rest of the passage forgets itself, and three lines are kept. The copy is
 * written for this page — it is the argument, not a quote — so no
 * attribution. The unmarked words are what the clock takes; the marked three
 * are what stay.
 */
export const SCENE_HEADLINE = "Most of what you read will leave you.";

export const SCENE_PARAGRAPH: { mark?: boolean; text: string }[] = [
  {
    text: "Not because it wasn't worth keeping — because nothing asked it to stay. The essay moves on, the tab closes, the day fills up. ",
  },
  { mark: true, text: "You are what you let your attention keep." },
  { text: " By evening the argument is gone; by next week, the title. " },
  { mark: true, text: "A library you cannot search is a landfill with an index." },
  { text: " The one line that would answer next month's question sits in a page you will never reopen. " },
  { mark: true, text: "Keep the line, and the line keeps you." },
];

/** The three kept lines, shown as cards right after the hero forgets. */
export const SCENE_CARDS: { text: string; author: string }[] = SCENE_PARAGRAPH.filter(
  (s) => s.mark,
).map((s) => ({ text: s.text.trim(), author: "this page" }));

/** The recall demo in §memory: one mark, its cover and its reveal. */
export const RECALL_QUOTE = "You are what you let your attention keep.";
export const RECALL_ANSWER =
  "From a piece on reading as a filter — attention as the only filter that stays open. Marked because it made the saving habit make sense.";
export const RECALL_GRADES = [
  { key: "1", label: "Again" },
  { key: "2", label: "Hard" },
  { key: "3", label: "Good" },
  { key: "4", label: "Easy" },
];

/**
 * The reader's key strip, lifted from the app's real keymap
 * (apps/web/src/lib/shortcuts.ts). If a key changes there, change it here —
 * the page never advertises a binding the app doesn't have.
 */
export const KEY_STRIP: { keys: string[]; label: string }[] = [
  { keys: ["⌘", "K"], label: "command" },
  { keys: ["A"], label: "ask Curio" },
  { keys: ["J", "K"], label: "next · previous" },
  { keys: ["S"], label: "star" },
  { keys: ["M"], label: "read" },
  { keys: ["E"], label: "archive" },
  { keys: ["P"], label: "publish" },
  { keys: ["F"], label: "focus" },
  { keys: ["?"], label: "every key" },
];

/** The terminal replay for the for-agents section. `curio ask` is the honest test. */
export const TERMINAL_TAKE = [
  { kind: "cmd" as const, text: 'curio ask "when did I read about sqlite WAL mode?"' },
  { kind: "out" as const, text: "You first hit it in “Go's database journey” (Mar 3)," },
  { kind: "out" as const, text: "and again in “SQLite: one file, no excuses” (Jun 18) —" },
  { kind: "out" as const, text: "the second argues it is the default for read-heavy apps." },
  { kind: "cite" as const, text: "  ↳ SQLite: one file, no excuses · lines 112–119" },
];

/** The social rules, written the way the Discover pane says them. */
export const SOCIAL_RULES = [
  "Nothing is ranked.",
  "Nothing is pushed.",
  "Your library stays private — only what you publish is public.",
];

export const SKILLS_LINE =
  "brief · quiz · connect · book-review · reader-recap · surprise-me — playbooks the agent loads; the same folder installs into Claude Code, Cursor or pi.";

/** The marks a visitor kept on this page. One local key, never sent anywhere. */
export const MARKS_KEY = "curio-landing-marks";

export interface VisitMark {
  quote: string;
  at: number;
}

export function readMarks(): VisitMark[] {
  try {
    const raw = localStorage.getItem(MARKS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter(
          (m): m is VisitMark =>
            typeof m === "object" && m !== null && typeof (m as VisitMark).quote === "string",
        )
      : [];
  } catch {
    return [];
  }
}

export function addMark(quote: string): VisitMark[] {
  const marks = [...readMarks(), { quote, at: Date.now() }];
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(marks.slice(-12)));
  } catch {
    // private mode: the mark still counts for this visit's ending
  }
  return marks.slice(-12);
}
