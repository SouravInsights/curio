"use client";

import { useEffect, useRef, useState } from "react";
import { Words } from "./Words";
import { clamp, useReducedMotion } from "./rig";
import { HERO_LINE, HERO_PASSAGE, HERO_QUIET } from "./data";

/** When the headline is said, when the quiet line follows, when the passage reads. */
const SAY = 260;
const QUIET = 1000;
const READ = 1500;
const BEAT = 720;

/**
 * The hero: a page that reads itself.
 *
 * The headline says itself word by word; the quiet line follows. Then the
 * passage is read — sentence by sentence, top to bottom — and the sentences
 * that matter keep the mark while the rest stay quiet. That is the product,
 * performed on the page: it reads, it keeps the line, the line stays.
 *
 * The passage is laid out legible from the first frame; nothing moves and
 * nothing fades, only the colour and the mark change, so a visitor can read it
 * at their own pace whether or not the clock has caught up. On scroll the whole
 * block blurs up and out, and comes back the way it went.
 */
export function Hero({ onStart }: { onStart: () => void }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState(reduced);
  const [quiet, setQuiet] = useState(reduced);
  const [lit, setLit] = useState(reduced ? HERO_PASSAGE.length : 0);
  const [cta, setCta] = useState(reduced);

  useEffect(() => {
    if (reduced) return undefined;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setSaid(true), SAY));
    timers.push(window.setTimeout(() => setQuiet(true), QUIET));
    HERO_PASSAGE.forEach((_, i) => {
      timers.push(window.setTimeout(() => setLit(i + 1), READ + i * BEAT));
    });
    timers.push(window.setTimeout(() => setCta(true), READ + 700));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [reduced]);

  // The exit is a plain function of scroll, so it reverses exactly.
  useEffect(() => {
    const el = ref.current;
    const copy = copyRef.current;
    if (!el || !copy || reduced) return undefined;
    let raf = 0;
    const paint = (): void => {
      raf = 0;
      const out = clamp(window.scrollY / (window.innerHeight * 0.7), 0, 1);
      copy.style.setProperty("--l-out", out.toFixed(4));
    };
    const onScroll = (): void => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduced]);

  return (
    <section className="l-hero" ref={ref} data-cta={cta ? "1" : "0"} aria-label="Curio">
      <div className="l-hero-copy" ref={copyRef}>
        <h1 className="says" data-s={said ? "said" : "wait"}>
          <Words text={HERO_LINE} />
        </h1>
        <p className="l-lede says" data-s={quiet ? "said" : "wait"}>
          <Words text={HERO_QUIET} />
        </p>

        <p className="l-passage">
          {HERO_PASSAGE.map((s, i) => (
            <span className="l-s" data-lit={i < lit ? "1" : "0"} key={s.text}>
              {s.mark ? <span className="l-mark">{s.text}</span> : s.text}{" "}
            </span>
          ))}
        </p>

        <div className="l-cta">
          <button type="button" className="l-btn primary" onClick={onStart}>
            Start reading
          </button>
          <a className="l-btn" href="#library">
            See the library
          </a>
        </div>
        <p className="l-meta">
          <span>Local-first</span>
          <i aria-hidden="true">·</i>
          <span>MCP + CLI + API</span>
          <i aria-hidden="true">·</i>
          <span>Your data, exportable</span>
        </p>
      </div>
      <span className="l-cue" aria-hidden="true" />
    </section>
  );
}
