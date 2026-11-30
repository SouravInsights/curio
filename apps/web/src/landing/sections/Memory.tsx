"use client";

import { Lead } from "../Lead";
import { RecallCard } from "../RecallCard";

/** § Memory — spaced repetition of your own marks. The card runs the app's loop. */
export function Memory() {
  return (
    <section id="memory" className="l-scene" aria-label="Memory">
      <Lead a="Highlighting is the easy half." b="Remembering is the point." />
      <RecallCard />
    </section>
  );
}
