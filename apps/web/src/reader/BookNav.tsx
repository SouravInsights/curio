"use client";

import { ArrowLeft, ArrowRight } from "@phosphor-icons/react";
import { cn } from "@curio/ui/lib/utils";
import type { BookSection } from "@/data/api";

/**
 * The chapters either side of this one, at the end of it.
 *
 * A reader who has just finished a chapter is reaching for the next, so the next
 * one is a large target with its name on it rather than a small arrow.
 */
export function BookNav({
  sections,
  index,
  onPick,
}: {
  sections: BookSection[];
  index: number;
  onPick: (index: number) => void;
}) {
  const previous = index > 0 ? sections[index - 1] : undefined;
  const next = index < sections.length - 1 ? sections[index + 1] : undefined;

  return (
    <nav
      aria-label="Chapters"
      className="mt-14 grid gap-3 border-t border-border/60 pt-6 sm:grid-cols-2"
    >
      {previous ? (
        <ChapterLink
          direction="previous"
          title={previous.title}
          onClick={() => onPick(index - 1)}
        />
      ) : (
        <span />
      )}
      {next ? (
        <ChapterLink direction="next" title={next.title} onClick={() => onPick(index + 1)} />
      ) : null}
    </nav>
  );
}

/** One way to another chapter. */
function ChapterLink({
  direction,
  title,
  onClick,
}: {
  direction: "previous" | "next";
  title: string;
  onClick: () => void;
}) {
  const forward = direction === "next";
  const Arrow = forward ? ArrowRight : ArrowLeft;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-border/60 px-4 py-3 transition-colors hover:bg-foreground/[0.03]",
        forward ? "items-end text-right sm:col-start-2" : "items-start text-left",
      )}
    >
      <span className="flex items-center gap-1.5 type-caption text-faint-foreground">
        {forward ? null : <Arrow className="h-3.5 w-3.5" />}
        {forward ? "Next" : "Previous"}
        {forward ? <Arrow className="h-3.5 w-3.5" /> : null}
      </span>
      <span className="min-w-0 max-w-full truncate type-caption font-medium text-foreground">
        {title || "Untitled"}
      </span>
    </button>
  );
}
