"use client";

import { useCallback, useRef, useState } from "react";
import { Lead } from "../Lead";
import { useProgress } from "../rig";
import { READER_PASSAGE } from "../data";

/**
 * § The reading room — the page's one tall scene.
 *
 * The column holds still while the scroll reads it: sentence by sentence, the
 * ink comes up, and the line worth keeping takes the mark. Nothing moves and
 * nothing fades — only the colour and the mark change — so the visitor can
 * read at their own pace and the scroll only decides what has been read yet.
 */
export function Reader() {
  const ref = useRef<HTMLElement>(null);
  const [lit, setLit] = useState(0);

  const onFrame = useCallback((p: number) => {
    const total = READER_PASSAGE.length;
    const at = Math.floor(p * (total + 0.6) * 1.35) - 1;
    setLit(Math.max(0, Math.min(total, at + 1)));
  }, []);

  useProgress(ref, onFrame);

  return (
    <section id="reader" className="l-reader-scene" ref={ref} aria-label="The reader">
      <div className="l-reader-pin">
        <Lead a="Built to be read in," b="not managed." />
        <div className="l-reader">
          {READER_PASSAGE.map((para, i) => (
            <p className="l-s" data-lit={i < lit ? "1" : "0"} key={i}>
              {para.mark ? <span className="l-mark">{para.text}</span> : para.text}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
