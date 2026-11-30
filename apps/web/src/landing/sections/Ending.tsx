"use client";

import { useEffect, useState } from "react";
import { SCENE_CARDS, readMarks, type VisitMark } from "../data";

/* Keep.tsx dispatches this after a mark lands, so the ending updates
   without a re-mount anywhere. */
export const MARKS_EVENT = "curio:marks";

/**
 * The ending — "Your marks from this visit."
 *
 * If the visitor kept anything on this page, it is waiting here as cards —
 * the one landing-page payoff no competitor can copy, because it is the
 * product. Empty state: the hero's three kept lines return, and the
 * invitation is the same.
 */
export function Ending({ onStart }: { onStart: () => void }) {
  const [marks, setMarks] = useState<VisitMark[]>([]);
  useEffect(() => {
    setMarks(readMarks());
    const update = (): void => setMarks(readMarks());
    window.addEventListener(MARKS_EVENT, update);
    return () => window.removeEventListener(MARKS_EVENT, update);
  }, []);

  return (
    <section className="l-ending" aria-label="Start reading">
      <div className="l-col">
        {marks.length > 0 ? (
          <>
            <h2 className="l-h2">Your marks from this visit.</h2>
            <p className="l-lede">
              {marks.length === 1
                ? "One sentence, kept without asking."
                : `${marks.length} sentences, kept without asking.`}{" "}
              Curio keeps them for good.
            </p>
            <div className="l-marks">
              {marks.map((m) => (
                <p className="l-markq" key={m.at}>
                  “{m.quote}”
                </p>
              ))}
            </div>
          </>
        ) : (
          <>
            <h2 className="l-h2">Keep what you read.</h2>
            <p className="l-lede">
              Select any sentence on this page — it becomes a card you can keep or post. That's
              the product, in miniature.
            </p>
            <div className="l-marks" aria-hidden="true">
              {SCENE_CARDS.map((q) => (
                <p className="l-markq" key={q.text}>
                  “{q.text}”<span className="l-meta"> — {q.author}</span>
                </p>
              ))}
            </div>
          </>
        )}

        <div className="l-cta">
          <button type="button" className="l-btn l-btn-primary" onClick={onStart}>
            Start reading
          </button>
          <p className="l-copy-note l-meta">Your first briefing lands tomorrow morning, at your hour.</p>
        </div>

        <div className="l-fin">
          <nav aria-label="Elsewhere">
            <a href="/docs">Docs</a>
            <a href="/docs">API</a>
            <a href="#top">Top</a>
          </nav>
          <span>Curio — a reading companion. Local-first, light and dark, keyboard first.</span>
        </div>
      </div>
    </section>
  );
}
