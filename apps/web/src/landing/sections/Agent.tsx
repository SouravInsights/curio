"use client";

import { useEffect, useState } from "react";
import { Lead } from "../Lead";
import { BRIEF_READ, BRIEF_REMEMBER } from "../data";

/** The visitor's own hour and zone — the one line that has to be true. */
function useNow(): { time: string; zone: string } | null {
  const [now, setNow] = useState<{ time: string; zone: string } | null>(null);
  useEffect(() => {
    const tick = (): void => {
      const d = new Date();
      setNow({
        time: d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }),
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "your timezone",
      });
    };
    tick();
    const t = window.setInterval(tick, 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/**
 * § The morning — the agent speaks first. The clock is the visitor's own, and
 * the two picks are the day's: one piece to read, one line to remember, each
 * with the reason it was chosen. It points; the reading stays theirs.
 */
export function Agent() {
  const now = useNow();
  return (
    <section id="agent" className="l-scene" aria-label="The morning briefing">
      <Lead a="It speaks first," b="every morning." />

      <div className="l-brief">
        <p className="l-clock">
          {now ? (
            <>
              It&rsquo;s <b>{now.time}</b> where you are. At 08:00 this morning, in {now.zone},
              this was waiting.
            </>
          ) : (
            " "
          )}
        </p>

        <div className="l-pick">
          <span className="l-pick-kind">{BRIEF_READ.kind}</span>
          <span className="l-pick-title">{BRIEF_READ.title}</span>
          <span className="l-pick-why">{BRIEF_READ.why}</span>
        </div>

        <div className="l-pick">
          <span className="l-pick-kind">{BRIEF_REMEMBER.kind}</span>
          <span className="l-pick-line">{BRIEF_REMEMBER.line}</span>
          <span className="l-pick-why">{BRIEF_REMEMBER.why}</span>
        </div>
      </div>
    </section>
  );
}
