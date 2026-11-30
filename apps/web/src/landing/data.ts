/**
 * The landing page's copy.
 *
 * Everything is real words about a real product. Nothing is lorem, and the
 * fixtures are the demo library's own — a passage that reads itself, the
 * shelf it sits on, the lines that stay. The one accent on the page is the
 * mark, and it means memory: a line the product kept.
 */

/** The hero: the headline stays, the passage reads itself, three lines keep. */
export const HERO_LINE = "Most of what you read will leave you.";
export const HERO_QUIET = "Curio is where it stays.";

export const HERO_PASSAGE: { text: string; mark?: boolean }[] = [
  { text: "Not because it wasn't worth keeping — because nothing asked it to stay." },
  { text: "The essay moves on, the tab closes, the day fills up." },
  { text: "You are what you let your attention keep.", mark: true },
  { text: "By evening the argument is gone; by next week, the title." },
  { text: "A library you cannot search is a landfill with an index.", mark: true },
  {
    text: "The one line that would answer next month's question sits in a page you will never reopen.",
  },
  { text: "Keep the line, and the line keeps you.", mark: true },
];

/** The shelf: the demo library, as it appears in the app. */
export const SHELF: { title: string; by: string; time: string }[] = [
  { title: "How to Do Great Work", by: "paulgraham.com", time: "52 min" },
  { title: "In defense of simple architectures", by: "danluu.com", time: "9 min" },
  { title: "First Principles Thinking", by: "Farnam Street", time: "16 min" },
  { title: "An app can be a home-cooked meal", by: "Robin Sloan", time: "7 min" },
  { title: "The Value of Things", by: "journal.stuffwithstuff.com", time: "14 min" },
  { title: "Everyone is starting over", by: "Gabriel Valdivia", time: "5 min" },
];

/** The reader: one paragraph, one line kept. */
export const READER_PASSAGE: { text: string; mark?: boolean }[] = [
  {
    text: "The way to figure out what to work on is by working. If you're not sure what to work on, guess. But pick something and get going.",
    mark: true,
  },
  {
    text: "You'll probably guess wrong some of the time, but that's fine. It's good to know about multiple things; some of the biggest discoveries come from noticing connections between different fields.",
  },
  {
    text: "Develop a habit of working on your own projects. Don't let \"work\" mean something other people tell you to do.",
  },
];

/** The briefing: one piece to read, one line to remember. */
export const BRIEF_READ = {
  kind: "read",
  title: "What it feels like building with Stripe Projects",
  why: "You stopped partway and never went back. Six minutes end to end.",
};
export const BRIEF_REMEMBER = {
  kind: "remember",
  line: "Only the engineers who work on a large software system can meaningfully participate in the design process.",
  why: "You have been reading about machines that build and deploy a whole stack.",
};

/** The recall card. */
export const RECALL_QUOTE = "You are what you let your attention keep.";
export const RECALL_ANSWER =
  "From a piece on reading as a filter — attention as the only filter that stays open. Marked because it made the saving habit make sense.";
export const RECALL_GRADES = [
  { key: "1", label: "Again" },
  { key: "2", label: "Hard" },
  { key: "3", label: "Good" },
  { key: "4", label: "Easy" },
];

/** The terminal take in the machine room. */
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
