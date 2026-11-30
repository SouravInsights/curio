"use client";

import { useEffect, useState } from "react";
import { HERO_PASSAGE, readMarks, type VisitMark } from "./data";

/* Keep.tsx dispatches this after a mark lands, so the ending updates without a
   re-mount anywhere. */
export const MARKS_EVENT = "curio:marks";

const KEPT = HERO_PASSAGE.filter((s) => s.mark).map((s) => s.text);

/**
 * The ending — "Your marks from this visit."
 *
 * If the visitor kept anything on this page, it is waiting here as cards. Empty,
 * the hero's three kept lines return, and the invitation is the same: select a
 * sentence and it becomes a card.
 */
export function Ending({ onStart }: { onStart: () => void }) {
  const [marks, setMarks] = useState<VisitMark[]>([]);
  useEffect(() => {
    setMarks(readMarks());
    const update = (): void => setMarks(readMarks());
    window.addEventListener(MARKS_EVENT, update);
    return () => window.removeEventListener(MARKS_EVENT, update);
  }, []);

  const kept = marks.length > 0;
  return (
    <section className="l-end" aria-label="Start reading">
      <h2 className="l-lead-statement">{kept ? "Your marks from this visit." : "Keep what you read."}</h2>
      <p className="l-end-note">
        {kept
          ? `${marks.length === 1 ? "One sentence" : `${marks.length} sentences`}, kept without asking. Curio keeps them for good.`
          : "Select any sentence on this page — it becomes a card you can keep or post."}
      </p>

      <div className="l-marks">
        {kept
          ? marks.map((m) => (
              <p className="l-markq" key={m.at}>
                &ldquo;{m.quote}&rdquo;
              </p>
            ))
          : KEPT.map((q) => (
              <p className="l-markq" key={q} aria-hidden="true">
                &ldquo;{q}&rdquo;
              </p>
            ))}
      </div>

      <div className="l-cta">
        <button type="button" className="l-btn primary" onClick={onStart}>
          Start reading
        </button>
      </div>

      <div className="l-fin">
        <nav aria-label="Elsewhere">
          <a href="/docs">Docs</a>
          <a href="/docs">API</a>
          <a href="#top">Top</a>
        </nav>
        <span>Curio — a reading app. Local-first, light and dark, keyboard first.</span>
      </div>
    </section>
  );
}
