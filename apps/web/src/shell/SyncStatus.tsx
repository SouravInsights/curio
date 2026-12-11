"use client";

import { useSyncExternalStore } from "react";
import { CloudSlash } from "@phosphor-icons/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@curio/ui/components/ui/tooltip";

/**
 * The browser's online state, subscribed.
 *
 * This is the only sync status worth showing a reader. A failed pass is the
 * engine's own business — it retries with backoff and heals itself — so it is
 * never presented as something to fix. Being offline is real, and it is the one
 * thing worth saying: changes are kept and will go up when the network is back.
 */
function useOnline(): boolean {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener("online", notify);
      window.addEventListener("offline", notify);
      return () => {
        window.removeEventListener("online", notify);
        window.removeEventListener("offline", notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/** A quiet header mark: offline. No control, nothing to tap. */
export function OfflineBadge() {
  const online = useOnline();
  if (online) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          aria-label="Offline"
          className="grid h-7 w-7 place-items-center rounded-[var(--radius-control)] text-faint-foreground"
        >
          <CloudSlash className="h-4 w-4" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        Offline. Everything you change is kept and syncs itself.
      </TooltipContent>
    </Tooltip>
  );
}

/** The phone's version: a strip, because a phone has no persistent header. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="flex w-full shrink-0 items-center justify-center gap-2 border-b border-border bg-sidebar px-3 py-1.5">
      <CloudSlash className="h-3.5 w-3.5 flex-none text-faint-foreground" />
      <span className="type-meta text-faint-foreground">
        Offline. Everything you change is kept and syncs itself.
      </span>
    </div>
  );
}
