"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { mulberry, useReducedMotion } from "./rig";
import { SCENE_PARAGRAPH } from "./data";

/**
 * The hero: a page that forgets itself while you watch.
 *
 * Every competitor leads with "save it, read it later"; Curio's wedge is
 * that reading *evaporates*. So the hero doesn't narrate the claim — it
 * stages it. Under the headline sits a passage. Seconds after it arrives,
 * the unmarked words begin to leave: a drift up, a soft blur, gone. The
 * visitor's pointer is attention — words near it are nearly still, words
 * away from it fall away — and the three marked lines stay, gold.
 *
 * It's an arrival moment, not a ride: no pin, no scrub, no replay loop. It
 * runs once while the passage is on screen.
 *
 * Reduced motion: the words are simply already there, marks and all.
 */

interface Plain {
  text: string;
  /** Seconds of un-attended life before the word leaves. */
  life: number;
  /** Drift (px) and turn (deg) when it goes. */
  x: number;
  r: number;
}
type Token =
  | { kind: "mark"; text: string; m: number } // a kept sentence, whole
  | { kind: "word"; word: Plain }; // a word that leaves

const LAST_WORD_LEAVES_AT = 16; // seconds after the passage enters view
const STILL_RADIUS = 170; // px — attention has a reach
const STILL_FACTOR = 0.22; // how much attention slows the forgetting

function useTokens(): { tokens: Token[]; plains: Plain[] } {
  return useMemo(() => {
    const rand = mulberry(41);
    const tokens: Token[] = [];
    const plains: Plain[] = [];
    let m = 0;
    // Collect the leavers first so their dying order is shuffled once,
    // seeded — the same performance on every load.
    const leavers: { text: string }[] = [];
    SCENE_PARAGRAPH.forEach((seg) => {
      if (seg.mark) return;
      for (const text of seg.text.split(/\s+/).filter(Boolean)) {
        leavers.push({ text });
      }
    });
    const order = leavers.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const lifeByIndex = new Map<number, Plain>();
    order.forEach((index, k) => {
      const band = 0.75 + rand() * 0.5; // some words cling, some rush
      lifeByIndex.set(index, {
        text: leavers[index]!.text,
        life: 2.2 + (k / leavers.length) * (LAST_WORD_LEAVES_AT - 2.2) * band,
        x: (rand() - 0.5) * 22,
        r: (rand() - 0.5) * 10,
      });
    });
    let w = 0;
    SCENE_PARAGRAPH.forEach((seg) => {
      if (seg.mark) {
        tokens.push({ kind: "mark", text: seg.text.trim(), m: m++ });
      } else {
        const count = seg.text.split(/\s+/).filter(Boolean).length;
        for (let k = 0; k < count; k++) {
          tokens.push({ kind: "word", word: lifeByIndex.get(w++)! });
        }
      }
    });
    plains.push(...leavers.map((_, i) => lifeByIndex.get(i)!));
    return { tokens, plains };
  }, []);
}

export function Hero({ onStart }: { onStart: () => void }) {
  const reduced = useReducedMotion();
  return reduced ? <HeroStill onStart={onStart} /> : <HeroLive onStart={onStart} />;
}

function HeroLive({ onStart }: { onStart: () => void }) {
  const sectionRef = useRef<HTMLElement>(null);
  const passageRef = useRef<HTMLParagraphElement>(null);
  const { tokens, plains } = useTokens();

  useEffect(() => {
    const section = sectionRef.current;
    const passage = passageRef.current;
    if (!section || !passage) return undefined;

    const words = Array.from(passage.querySelectorAll<HTMLElement>("[data-w]"));
    const ages = new Float32Array(words.length); // seconds accumulated
    let started = false;
    let tPrev = 0;
    let px = -1e4;
    let py = -1e4;
    let centers: { x: number; y: number }[] = [];
    let raf = 0;
    let running = false;
    let doneCount = 0;

    const measure = (): void => {
      centers = words.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
    };

    const frame = (t: number): void => {
      raf = 0;
      const dt = Math.min(0.1, (t - tPrev) / 1000);
      tPrev = t;
      let newlyDone = 0;
      for (let i = 0; i < words.length; i++) {
        const el = words[i]!;
        if (el.classList.contains("ev-gone")) continue;
        let scale = 1;
        const c = centers[i];
        if (c && px > -9999) {
          const d = Math.hypot(px - c.x, py - c.y);
          if (d < STILL_RADIUS) scale = STILL_FACTOR + (d / STILL_RADIUS) * (1 - STILL_FACTOR);
        }
        ages[i] = (ages[i] ?? 0) + dt * scale;
        if (ages[i]! > plains[i]!.life) {
          el.classList.add("ev-gone");
          newlyDone += 1;
        }
      }
      doneCount += newlyDone;
      // The gold sweep starts once the exodus is visibly underway.
      section.setAttribute("data-lit", doneCount > words.length * 0.22 ? "1" : "0");
      if (doneCount >= words.length) {
        section.setAttribute("data-over", "1");
        running = false;
        return;
      }
      if (running) raf = requestAnimationFrame(frame);
    };

    const start = (): void => {
      if (started) return;
      started = true;
      measure();
      section.setAttribute("data-live", "1");
      running = true;
      tPrev = performance.now();
      raf = requestAnimationFrame(frame);
    };

    // The show begins when the passage is meaningfully on screen — and
    // word centers refresh when the layout does, not per frame.
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          start();
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(passage);

    let resizeRaf = 0;
    const onResize = (): void => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        measure();
      });
    };
    const onMove = (e: PointerEvent): void => {
      px = e.clientX;
      py = e.clientY;
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
    };
  }, [plains]);

  return (
    <section className="ev" ref={sectionRef} data-lit="0" aria-label="Curio — reading that stays">
      <div className="l-hero">
        <h1 className="l-h1">
          Everything you read is leaving.
          <span className="l-line2">
            Curio is where it <span className="l-mark">stays.</span>
          </span>
        </h1>
        <p className="l-lede l-hero-lede">
          One calm home for everything you read — and an agent that never forgets a line of it.
        </p>
        <div className="l-cta">
          <button type="button" className="l-btn l-btn-primary" onClick={onStart}>
            Start reading
          </button>
          <a className="l-btn l-btn-ghost" href="#forget">
            Watch a page forget
          </a>
        </div>
      </div>

      <div className="ev-room" id="forget">
        <p className="ev-hint" aria-hidden="true">
          Try to read this before it leaves.
        </p>
        <p className="ev-passage" ref={passageRef}>
          {tokens.map((tok, i) =>
            tok.kind === "mark" ? (
              <span className="ev-m" style={{ "--m": tok.m } as CSSProperties} key={i}>
                {tok.text}{" "}
              </span>
            ) : (
              <span
                className="ev-w"
                data-w=""
                key={i}
                style={{ "--tx": `${tok.word.x}px`, "--rot": `${tok.word.r}deg` } as CSSProperties}
              >
                {tok.word.text}{" "}
              </span>
            ),
          )}
        </p>
        <p className="l-caption" aria-hidden="true">
          Read forty pages. Keep three lines. That is the whole point.
        </p>
      </div>
    </section>
  );
}

/* ── reduced motion: the words are simply already there ────────────────── */

function HeroStill({ onStart }: { onStart: () => void }) {
  return (
    <section className="ev ev-still" aria-label="Curio — reading that stays">
      <div className="l-hero">
        <h1 className="l-h1">
          Everything you read is leaving.
          <span className="l-line2">
            Curio is where it <span className="l-mark">stays.</span>
          </span>
        </h1>
        <p className="l-lede l-hero-lede" style={{ marginTop: 20 }}>
          One calm home for everything you read — and an agent that never forgets a line of it.
        </p>
        <div className="l-cta" style={{ marginTop: 30 }}>
          <button type="button" className="l-btn l-btn-primary" onClick={onStart}>
            Start reading
          </button>
          <a className="l-btn l-btn-ghost" href="#forget">
            Watch a page forget
          </a>
        </div>
      </div>
      <div className="ev-room" data-lit="1">
        <p className="ev-passage">
          {SCENE_PARAGRAPH.map((s, i) =>
            s.mark ? (
              <span className="ev-m" key={i}>
                {s.text}
              </span>
            ) : (
              s.text
            ),
          )}
        </p>
        <p className="l-caption" aria-hidden="true">
          Read forty pages. Keep three lines. That is the whole point.
        </p>
      </div>
    </section>
  );
}
