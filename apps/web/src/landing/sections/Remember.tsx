"use client";

import { Heading, Mark } from "../Heading";
import { RecallCard } from "../RecallCard";

/**
 * § Memory — spaced repetition of your own marks. The card runs the app's
 * own loop live: cover, reveal, grade. The queue is marks you made, never
 * flashcards a model wrote.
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

      <div className="l-art" style={{ "--w": "480px" } as React.CSSProperties}>
        <RecallCard />
      </div>
    </section>
  );
}
