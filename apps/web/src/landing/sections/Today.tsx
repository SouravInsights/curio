"use client";

import { useEffect, useState } from "react";
import { Figure } from "../Figure";
import { Heading, Mark } from "../Heading";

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
 * § The morning — the agent speaks first.
 *
 * Answering on demand is table stakes; acting first, every morning, in its
 * own words, is the difference between a tool and a companion. The line
 * above the headline addresses the visitor by their real clock — the
 * detail that makes the claim feel true.
 */
export function Today() {
  const now = useNow();
  return (
    <section id="agent" className="l-band" aria-label="The morning briefing">
      <div className="l-run">
        <p className="l-clock">
          {now
            ? `It's ${now.time} where you are. At 08:00 this morning, in ${now.zone}, this was waiting.`
            : " "}
        </p>
        <Heading>
          It <Mark>speaks first.</Mark>
        </Heading>
        <p className="l-lede">
          Every morning: one piece to read and one line to remember, each with the reason it was
          picked, at your hour. It never reads in your place — it points.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "1080px" } as React.CSSProperties}>
        <Figure
          src="/curio-shots/daily-briefings.webp"
          alt="The Today plan: one piece to read and one highlight to remember, each with the reason it was picked and the line to open at"
          caption="the plan for the day, written for the demo library"
        />
      </div>
    </section>
  );
}
