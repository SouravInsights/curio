"use client";

import { CircleNotch } from "@phosphor-icons/react";

/**
 * The running sign-up move, as the body of a custom toast.
 *
 * It is a toast rather than a separate fixed card so Sonner stacks it with any
 * other toast instead of the two landing on the same spot. The surface, radius
 * and elevation come from the Toaster's own skin; this is only the content.
 */
export function MigrationCard({ done, total }: { done: number; total: number }) {
  const safeDone = Math.min(done, total);
  const indeterminate = total === 0;
  const pct = indeterminate ? 0 : Math.round((safeDone / total) * 100);

  return (
    <div className="flex w-full flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <CircleNotch
          className="h-4 w-4 flex-none animate-spin text-green-600 dark:text-green-500"
          weight="bold"
        />
        <span className="type-caption min-w-0 flex-1 text-foreground">
          Bringing your reading into your account…
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/10">
          {indeterminate ? (
            <div className="h-full w-1/3 animate-pulse rounded-full bg-green-600 dark:bg-green-500" />
          ) : (
            <div
              className="h-full rounded-full bg-green-600 transition-[width] duration-500 ease-out dark:bg-green-500"
              style={{ width: `${pct}%` }}
            />
          )}
        </div>
        {indeterminate ? null : (
          <span className="type-meta flex-none tabular-nums text-faint-foreground">
            {safeDone} of {total}
          </span>
        )}
      </div>
    </div>
  );
}
