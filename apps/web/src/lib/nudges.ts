"use client";

/**
 * Guest nudges: the note Curio writes in the margin, resolved from context.
 *
 * There is no fixed copy. `resolveNudge` decides the line from *where the guest
 * is* (`surface`) and what they have actually done (`items`, `marks`, `read`).
 * The same guest gets a different note on Discover, in their library, on
 * Highlights and on Topics, and their own numbers are said back to them, so it
 * reads as their situation rather than a slogan. A blocked action is not part
 * of this: that reason belongs to the dialog, which sits on top of the note.
 *
 * Gated surfaces (Today, Search, Review, Ask, Settings) carry their own prompt
 * in the content, so the note stays silent there. One voice at a time.
 *
 * Dismissal is deliberately plain: *Not now* hides it for the rest of the visit,
 * and it is back next time. No escalating schedule, nothing clever. The note is
 * a small, true ask, and it should not disappear on its own.
 */

const DISMISSED = "curio-guest-nudge-dismissed";

export type GuestSurface =
  | "discover"
  | "library"
  | "highlights"
  | "topics"
  | "today"
  | "search"
  | "review"
  | "ask"
  | "settings";

export type GuestIntent = "follow" | "publish";
export type NudgeIntent = GuestIntent | null;

export interface GuestContext {
  surface: GuestSurface;
  items: number;
  marks: number;
  read: number;
  /**
   * The account-only action the guest just reached for. It leads the note, so
   * that when the dialog closes the reason is still on screen. Cleared when the
   * reader moves on, not when the dialog closes.
   */
  intent: NudgeIntent;
  intentAt?: number;
}

export interface Nudge {
  key: string;
  message: string;
  action: string;
}

const plural = (n: number) => (n === 1 ? "" : "s");
/** Where the content is already a prompt, the footer stays quiet. */
const GATED: GuestSurface[] = ["today", "search", "review", "ask", "settings"];
const sign = (action = "Sign up") => action;
/** A reached-for action leads the note this long after it happened. */
const INTENT_TTL_MS = 5 * 60 * 1000;

/**
 * The note the context earns, or null when there is nothing worth saying.
 *
 * A blocked action leads. The dialog opens on top of the note, so a line about
 * the action would not be read while it is up; keeping the action as the note's
 * subject is what makes that reason visible once the dialog closes. The reader
 * moving on is what clears it, not the dialog closing.
 */
export function resolveNudge(ctx: GuestContext): Nudge | null {
  const fresh =
    ctx.intent != null && Date.now() - (ctx.intentAt ?? 0) < INTENT_TTL_MS ? ctx.intent : null;

  if (fresh === "follow") {
    return {
      key: "intent-follow",
      message: "Follow needs an account. Sign up and their next list shows up in your Following.",
      action: sign(),
    };
  }
  if (fresh === "publish") {
    return {
      key: "intent-publish",
      message: "A list you publish gets its own link, under your handle. Sign up to make one.",
      action: sign("Create a handle"),
    };
  }

  const { surface, items, marks, read } = ctx;
  if (GATED.includes(surface)) return null;

  // Said differently, destination by destination, and each one names the
  // reason that is actually true there.
  if (surface === "highlights") {
    if (marks === 0) return null;
    return {
      key: "highlights",
      message: `You have kept ${marks} line${plural(marks)}. They are saved in this browser only. Sign up and Curio keeps them for you.`,
      action: sign(),
    };
  }
  if (surface === "topics") {
    if (items === 0) return null;
    return {
      key: "topics",
      message: "These topics come from what you saved, and they are in this browser only. Sign up and they stay.",
      action: sign(),
    };
  }

  // Discover and the library.
  if (items === 0 && marks === 0) return null;
  if (read > 0) {
    return {
      key: "read",
      message: `${read} piece${plural(read)} finished. Sign up and Curio sends you one worth reading every morning.`,
      action: sign(),
    };
  }
  if (marks > 0) {
    return {
      key: "marks",
      message: `You have kept ${marks} line${plural(marks)}. Sign up and Curio keeps them for you.`,
      action: sign(),
    };
  }
  if (items >= 3) {
    return {
      key: "pile",
      message: `${items} saved, none read yet. Sign up and Curio takes them one at a time instead of all at once.`,
      action: sign(),
    };
  }
  return surface === "discover"
    ? {
        key: "discover",
        message: `${items} saved, in this browser only. Sign up and Curio can answer from it.`,
        action: sign(),
      }
    : {
        key: "library",
        message: "Your library is saved in this browser only. Sign up and it stays.",
        action: sign(),
      };
}

/** The line under the dialog's title, so it answers what they reached for. */
export function reasonFor(intent: NudgeIntent): string {
  if (intent === "follow") return "Sign up to follow readers.";
  if (intent === "publish") return "Sign up to publish a list.";
  return "So Curio can answer from everything you read.";
}

// dismissal: plain, for this visit only
// ---------------------------------------------------------------------------─────────

export function nudgeDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISSED) === "1";
  } catch {
    return false;
  }
}

export function dismissNudge(): void {
  try {
    sessionStorage.setItem(DISMISSED, "1");
  } catch {
    /* private mode */
  }
}

/** The reader has an account: the note is done. */
export function clearNudge(): void {
  try {
    sessionStorage.removeItem(DISMISSED);
  } catch {
    /* private mode */
  }
}
