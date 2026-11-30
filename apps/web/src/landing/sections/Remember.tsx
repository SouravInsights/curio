"use client";

import { Heading, Mark } from "../Heading";
import { RecallCard } from "../RecallCard";

/**
 * § Memory — spaced repetition of your own marks.
 *
 * A mark comes back on the day you're about to forget it; you answer
 * before you're shown; you grade honestly. The card runs the same loop
 * live — the queue is marks you made, never flashcards a model wrote.
 */
export function Remember() {
  return (
    <section id="memory" className="l-band" aria-label="Memory">
      <div className="l-run">
        <Heading>
          Highlighting is the easy half. <Mark>Remembering is the point.</Mark>
        </Heading>
        <p className="l-lede">
          Marks return on the day you'd forget them. Recall, reveal, grade — two minutes, and
          reading stops evaporating.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "460px" } as React.CSSProperties}>
        <RecallCard />
        <p className="l-figcap" style={{ textAlign: "center" }}>
          a live card — cover, reveal, grade
        </p>
      </div>
    </section>
  );
}
