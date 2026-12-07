"use client";

import { ArrowCounterClockwise } from "@phosphor-icons/react";
import { Popover, PopoverContent, PopoverTrigger } from "@curio/ui/components/ui/popover";
import { useIsMobile } from "@curio/ui/hooks/use-mobile";
import { cn } from "@curio/ui/lib/utils";
import type { UndoRow } from "@/lib/local/db";

/**
 * The undo history, as a popover.
 *
 * It lives in the app header, not in the reader toolbar, so it is on screen on
 * the Ask page too — the place a reader is most likely to have just let the
 * agent archive something. The count on the button says there is something to
 * take back; the list says what.
 */
export function UndoHistoryButton({
  entries,
  onUndo,
  className,
}: {
  entries: UndoRow[];
  onUndo: (row: UndoRow) => void;
  className?: string;
}) {
  const isMobile = useIsMobile();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            entries.length ? `Undo history, ${entries.length} action(s)` : "Undo history"
          }
          className={cn(
            "relative flex h-7 w-7 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
            className,
          )}
        >
          <ArrowCounterClockwise className="h-4 w-4" />
          {entries.length ? (
            <span className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-foreground px-1 text-[9px] font-medium leading-none text-background tabular-nums">
              {entries.length > 9 ? "9+" : entries.length}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" sideOffset={8} collisionPadding={12} className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="type-label">History</span>
          {isMobile ? null : (
            <span className="type-meta text-faint-foreground">⌘Z to undo the last</span>
          )}
        </div>
        {entries.length === 0 ? (
          <p className="px-3 py-5 type-caption text-muted-foreground">
            Nothing to undo yet. Archive a piece, star one, or let the agent triage and it shows
            here.
          </p>
        ) : (
          <ul className="max-h-[22rem] overflow-y-auto p-1">
            {entries.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => onUndo(row)}
                  className="group flex w-full items-center gap-3 rounded-[var(--radius-row)] px-2.5 py-2 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <span className="min-w-0 flex-1">
                    <span className="type-caption block truncate text-foreground">{row.label}</span>
                    <span className="type-meta block text-faint-foreground">{timeAgo(row.at)}</span>
                  </span>
                  <span className="flex-none rounded-[var(--radius-control)] border border-border px-2 py-0.5 type-meta text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    Undo
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** A short, human age: "just now", "4m ago", "2h ago", "3d ago". */
function timeAgo(at: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
