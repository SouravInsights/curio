"use client";

import { Lead } from "../Lead";
import { useInView } from "../rig";
import { SHELF } from "../data";

/**
 * § The shelf — one calm place for everything, as a real list rather than a
 * screenshot. The rows file in one at a time when the shelf arrives, each with
 * its byline and its reading time, the way the app's own list does.
 */
export function Library() {
  const [ref, seen] = useInView<HTMLDivElement>(0.3);
  return (
    <section id="library" className="l-scene" aria-label="The library">
      <Lead a="Everything you read," b="on one shelf." />

      <div className="l-shelf" ref={ref}>
        {SHELF.map((item, i) => (
          <div className="l-row" data-in={seen ? "1" : "0"} style={{ "--i": i } as React.CSSProperties} key={item.title}>
            <span className="l-row-title">{item.title}</span>
            <span className="l-row-time">{item.time}</span>
            <span className="l-row-by">{item.by}</span>
          </div>
        ))}
      </div>

      <p className="l-sub">
        Articles, newsletters, books, PDFs, Kindle, Readwise — all the same shape.
      </p>
    </section>
  );
}
