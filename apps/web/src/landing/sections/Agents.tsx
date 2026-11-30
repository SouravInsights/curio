"use client";

import { useEffect, useRef, useState } from "react";
import { Heading, Mark } from "../Heading";
import { SKILLS_LINE, TERMINAL_TAKE } from "../data";
import { useInViewOnce } from "../rig";

/**
 * § For agents — MCP, CLI, and a public API over the same library. The
 * machine room: mono, one recorded `curio ask`, and the logos of the
 * agents that can point at it. The replay types once when it enters view.
 */
export function Agents() {
  const [termRef, seen] = useInViewOnce<HTMLDivElement>();
  const [shown, setShown] = useState(0);
  const [typed, setTyped] = useState(0);
  const reduced = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (!seen) return undefined;
    if (reduced.current) {
      setShown(TERMINAL_TAKE.length);
      setTyped(0);
      return undefined;
    }
    let line = 0;
    let chars = 0;
    const tick = window.setInterval(() => {
      const row = TERMINAL_TAKE[line];
      if (!row) {
        window.clearInterval(tick);
        return;
      }
      if (row.kind === "cmd") {
        chars += 2;
        setTyped(chars);
        if (chars < row.text.length) {
          setShown(1);
          return;
        }
      }
      line += 1;
      chars = 0;
      setTyped(0);
      setShown(line + 1);
      if (line >= TERMINAL_TAKE.length) window.clearInterval(tick);
    }, 34);
    return () => window.clearInterval(tick);
  }, [seen]);

  const lines = TERMINAL_TAKE.slice(0, shown).map((row, i) =>
    row.kind === "cmd" && i === shown - 1
      ? { kind: "cmd" as const, text: row.text.slice(0, typed || row.text.length) }
      : row,
  );
  const done = shown >= TERMINAL_TAKE.length;

  return (
    <section id="agents" className="l-band" aria-label="For agents">
      <div className="l-run">
        <Heading>
          The agent you already use <Mark>can read it too.</Mark>
        </Heading>
        <p className="l-lede">
          MCP, a CLI, and a public API over the same library. Claude, ChatGPT, Cursor, pi — search
          your reading and cite your passages mid-task.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "1000px" } as React.CSSProperties}>
        <div className="l-logos" aria-label="Works with Claude, ChatGPT, Gemini and Cursor">
          <img src="/logos/claude.svg" alt="Claude" />
          <img src="/logos/chatgpt-dark.svg" alt="ChatGPT" className="flip-light" />
          <img src="/logos/chatgpt-light.svg" alt="" className="flip-dark" aria-hidden="true" />
          <img src="/logos/gemini.svg" alt="Gemini" />
          <img src="/logos/cursor-light.svg" alt="Cursor" />
        </div>

        <div className="l-term" ref={termRef} aria-label="A recorded curio ask session">
          {lines.map((row, i) => (
            <div className={row.kind === "cmd" ? "c" : row.kind === "cite" ? "k" : "o"} key={i}>
              {row.kind === "cmd" ? `$ ${row.text}` : row.text}
            </div>
          ))}
          <span className="l-caret" aria-hidden="true" />
          {done ? <span className="o">{"  "}— one engine, three doors.</span> : null}
        </div>

        <p className="l-meta" style={{ marginTop: 22, maxWidth: "64ch", lineHeight: 1.7 }}>
          Reading skills ride along: {SKILLS_LINE}
        </p>
      </div>
    </section>
  );
}
