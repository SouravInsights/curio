"use client";

import { useEffect, useRef, useState } from "react";
import { RECALL_ANSWER, RECALL_GRADES, RECALL_QUOTE } from "./data";

/**
 * The review card, live.
 *
 * The app's Review pane works like this: a mark surfaces, you answer before
 * you're shown, then you grade yourself honestly. The demo runs the same loop
 * with one fixture line: cover → reveal → grade → back in the queue. The faces
 * flip on the y axis; the covered face is `inert`, so focus only ever meets the
 * face that is up.
 */
export function RecallCard() {
  const [face, setFace] = useState<"cover" | "shown" | "done">("cover");
  const timer = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const grade = (): void => {
    setFace("done");
    timer.current = window.setTimeout(() => setFace("cover"), 3000);
  };

  const shown = face === "shown";

  return (
    <div className="l-recall" role="group" aria-label="A live review card — try it">
      <div className="l-recall-flip" data-shown={shown ? "1" : "0"}>
        <div className="l-recall-face l-recall-front" inert={shown}>
          <p className="l-recall-quote">&ldquo;{RECALL_QUOTE}&rdquo;</p>
          {face === "done" ? (
            <p className="l-recall-done">Graded — back in the queue, due again soon.</p>
          ) : (
            <>
              <p className="l-recall-prompt">What did this one say, and why did you mark it?</p>
              <button
                type="button"
                className="l-btn l-recall-reveal"
                onClick={() => setFace("shown")}
              >
                Reveal
              </button>
            </>
          )}
        </div>
        <div className="l-recall-face l-recall-back" inert={!shown}>
          <p className="l-recall-answer">{RECALL_ANSWER}</p>
          <p className="l-recall-prompt">How well did you remember?</p>
          <div className="l-recall-grades">
            {RECALL_GRADES.map((g) => (
              <button type="button" key={g.key} className="l-recall-grade" onClick={grade}>
                <span className="l-mono">{g.key}</span>
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
