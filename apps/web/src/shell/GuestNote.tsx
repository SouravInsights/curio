"use client";

import { useEffect, useState } from "react";
import { Curio } from "@curio/ui/components/curio/mascot";
import { dismissNudge, nudgeDismissed, resolveNudge, type GuestContext } from "@/shell/nudges";
import { track, trackOnce } from "@/shell/track";

/**
 * A note from Curio.
 *
 * Not a banner and not a toast: a short note in the margin of the app, signed by
 * the agent. Curio is a reading app, and its whole vocabulary is the margin and
 * the note in it, so the one place it asks for an account is a note in its own
 * voice. The mascot is the author, which is what makes the first person read as
 * a character and not as a system message.
 *
 * *What it says* is not written here: `resolveNudge` decides it from the guest's
 * own situation, where they are and what they have saved and kept. This
 * component only renders the result.
 *
 * It stays. *Not now* puts it away for the visit, and it is back next time.
 * The note is a small, true ask, so it does not slip away on its own when the
 * reader opens a piece or changes view.
 */
export function GuestNote({
  context,
  onSignIn,
}: {
  context: GuestContext;
  onSignIn: () => void;
}) {
  // localStorage is read after mount, so server and first paint agree.
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => setMounted(true), []);

  const nudge = resolveNudge(context);
  const nudgeKey = nudge?.key;

  // One "shown" per note key per surface, so switching tabs does not spam it.
  useEffect(() => {
    if (!mounted || !nudgeKey) return;
    trackOnce(`nudge:${context.surface}:${nudgeKey}`, "nudge_shown", {
      key: nudgeKey,
      surface: context.surface,
    });
  }, [mounted, nudgeKey, context.surface]);

  if (!mounted || dismissed || !nudge || nudgeDismissed()) return null;

  return (
    <div className="shrink-0 border-t border-border bg-sidebar px-3 py-3">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex-none">
          <Curio size={18} still />
        </span>
        <div className="min-w-0 flex-1">
          <p className="type-caption text-muted-foreground">{nudge.message}</p>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                track("nudge_signup", { key: nudge.key });
                onSignIn();
              }}
              className="type-caption font-medium text-green-600 underline-offset-4 transition-colors hover:underline dark:text-green-500"
            >
              {nudge.action}
            </button>
            <button
              type="button"
              onClick={() => {
                dismissNudge();
                setDismissed(true);
              }}
              className="type-caption text-faint-foreground transition-colors hover:text-foreground"
            >
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
