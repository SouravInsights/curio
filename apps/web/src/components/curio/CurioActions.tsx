"use client";

import {
  Archive,
  Compass,
  Funnel,
  GraduationCap,
  Lightbulb,
  ShareNetwork,
  SunHorizon,
} from "@phosphor-icons/react";
import type { ComponentType } from "react";

/**
 * The agent's capabilities, as doors.
 *
 * The suggestion chips above the composer are written for *this* library and
 * change with the reading; they are the fast path once you know what Curio can
 * do. This grid is the other half: the fixed list of jobs the agent has a
 * playbook for, always on screen, each one a prompt that runs it. It is how a
 * reader discovers triage, the briefing, connections and recall without having
 * to wonder what to ask.
 *
 * Clicking a card sends its prompt into the same agent everyone else uses, so
 * there is no second path to keep honest.
 */
interface Capability {
  Icon: ComponentType<{ className?: string; weight?: "regular" | "fill" }>;
  label: string;
  blurb: string;
  prompt: string;
}

/** The same six jobs the palette and the Ask page offer. One list, one source. */
export const CAPABILITIES: Capability[] = [
  {
    Icon: Funnel,
    label: "Triage",
    blurb: "Sort what you have started, one at a time.",
    prompt: "Triage what I've started",
  },
  {
    Icon: Lightbulb,
    label: "Pitch",
    blurb: "Why a piece you saved is worth the time.",
    prompt: "Pitch me on something I saved",
  },
  {
    Icon: SunHorizon,
    label: "Daily briefing",
    blurb: "One to read, one to remember, by email.",
    prompt: "Email me today's briefing",
  },
  {
    Icon: Archive,
    label: "Archive",
    blurb: "Clear what you are done with.",
    prompt: "Help me archive what I'm done with",
  },
  {
    Icon: ShareNetwork,
    label: "Connections",
    blurb: "Where your reading agrees and disagrees.",
    prompt: "How do the things I have read connect",
  },
  {
    Icon: GraduationCap,
    label: "Quiz",
    blurb: "Test yourself on what you read.",
    prompt: "Quiz me on what I have read",
  },
  {
    Icon: Compass,
    label: "Scout",
    blurb: "Find new reading on a topic.",
    prompt: "Find me something new to read about",
  },
];

/**
 * The six jobs, as buttons.
 *
 * `grid` is the discovery layout for the empty Ask page: icon, name and one line
 * of what it does, all on screen at once. `row` is the same set as compact
 * pills, pinned above the composer so a capability stays one click away once a
 * conversation has started.
 */
export function CurioActions({
  onPick,
  disabled,
  variant = "grid",
}: {
  onPick: (prompt: string) => void;
  disabled?: boolean;
  variant?: "grid" | "row";
}) {
  if (variant === "row") {
    return (
      <div className="no-scrollbar mb-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-0.5">
        {CAPABILITIES.map(({ Icon, label, prompt }) => (
          <button
            key={label}
            type="button"
            onClick={() => onPick(prompt)}
            disabled={disabled}
            className="flex shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] border border-border px-2.5 py-1 type-caption text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
          >
            <Icon className="h-3.5 w-3.5 flex-none" weight="regular" />
            {label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="type-label text-center text-faint-foreground">What Curio can do</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {CAPABILITIES.map(({ Icon, label, blurb, prompt }) => (
          <button
            key={label}
            type="button"
            onClick={() => onPick(prompt)}
            disabled={disabled}
            className="group flex flex-col items-start gap-1 rounded-[var(--radius-card)] border border-border p-3 text-left transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
          >
            <Icon
              className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-foreground"
              weight="regular"
            />
            <span className="type-caption font-medium text-foreground">{label}</span>
            <span className="type-meta leading-snug text-muted-foreground">{blurb}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
