"use client";

import { cn } from "@curio/ui/lib/utils";
import type { BookSection } from "@/data/api";

/**
 * A book's chapters, listed.
 *
 * The current one is marked, so a reader picking a book up again sees where they
 * are before they see the whole contents. It has no height of its own: the pane
 * it is put in scrolls it, so the list fills the sheet instead of stopping at a
 * cap and leaving the rest of the pane empty.
 */
export function BookContents({
  sections,
  current,
  onPick,
}: {
  sections: BookSection[];
  current: number;
  onPick: (index: number) => void;
}) {
  return (
    <nav aria-label="Contents" className="p-1">
      {sections.map((section, index) => {
        const here = index === current;
        return (
          <button
            key={section.idx}
            type="button"
            onClick={() => onPick(index)}
            aria-current={here ? "true" : undefined}
            className={cn(
              "flex w-full items-baseline gap-3 rounded-[var(--radius-row)] px-3 py-2 text-left transition-colors",
              here
                ? "bg-foreground/[0.06] text-foreground"
                : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
            )}
          >
            <span className="w-5 shrink-0 text-right type-caption tabular-nums text-faint-foreground">
              {index + 1}
            </span>
            <span className={cn("min-w-0 flex-1 truncate type-caption", here && "font-medium")}>
              {section.title || "Untitled"}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
