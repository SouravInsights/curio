"use client";

import { useEffect, useRef, useState } from "react";
import { Heading, Mark } from "../Heading";
import { SKILLS_LINE, TERMINAL_TAKE } from "../data";
import { useInViewOnce } from "../rig";

/**
 * § For agents — MCP, CLI, and a public API over the same library.
 *
 * Agent-nativeness isn't a feature bolted on here; it's the architecture,
 * so the section is the page's machine room: mono, one real terminal take,
 * three doors in. The replay types once when it enters view — re-run it by
 * leaving and returning, so there's no loop competing with the reading.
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
          your reading and cite your passages mid-task. Your agent's memory becomes every
          agent's memory.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "960px" } as React.CSSProperties}>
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

        <div className="l-tiles">
          <div className="l-tile">
            <b>MCP</b>
            <span>Claude Code, ChatGPT, Cursor, pi — one config block and the tools appear.</span>
          </div>
          <div className="l-tile">
            <b>CLI</b>
            <span>
              <code>curio ask</code> from any shell — the same engine the app runs.
            </span>
          </div>
          <div className="l-tile">
            <b>Public API</b>
            <span>
              OpenAPI at <a href="/docs">/docs</a>. Your reading, programmatically, always.
            </span>
          </div>
        </div>

        <p className="l-meta" style={{ marginTop: 26, maxWidth: "62ch", lineHeight: 1.7 }}>
          Reading skills ride along: {SKILLS_LINE}
        </p>
      </div>
    </section>
  );
}
