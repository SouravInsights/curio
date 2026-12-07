"use client";

import { useEffect } from "react";
import { Button } from "@curio/ui/components/button";
import { Curio } from "@curio/ui/components/curio/mascot";
import { track, trackOnce } from "@/shell/track";

/**
 * A gated surface.
 *
 * The freemium shape: the destination stays in the rail and opens, and what it
 * *is* is said honestly in its place, with the one action that unlocks it. No
 * feature is hidden, so the guest can see what Curio does; the ones that cost us
 * money or need a server-side library (the agent, search over embeddings, the
 * morning brief, spaced repetition) simply ask first.
 *
 * The mascot is the mark, because these are the agent's features.
 */
export function GuestGate({
  gate,
  title,
  body,
  onSignIn,
}: {
  gate: string;
  title: string;
  body: string;
  onSignIn: () => void;
}) {
  useEffect(() => {
    trackOnce(`gate:${gate}`, "gate_viewed", { gate });
  }, [gate]);

  return (
    <div className="grid h-full place-items-center bg-background px-6 py-16">
      <div className="flex w-full max-w-[24rem] flex-col items-center text-center">
        <Curio size={34} still />
        <p className="type-heading mt-4">{title}</p>
        <p className="type-caption mt-1.5 text-muted-foreground">{body}</p>
        <Button
          className="mt-5"
          onClick={() => {
            track("gate_signup", { gate });
            onSignIn();
          }}
        >
          Create an account
        </Button>
      </div>
    </div>
  );
}
