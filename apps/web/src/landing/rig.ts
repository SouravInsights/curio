"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * The landing page's motion rig.
 *
 * One pattern, used by everything that scrubs with the scroll: an rAF loop
 * gated by a flag, one rect read per frame, derived values written as CSS
 * custom properties on the section. CSS consumes the vars, so a scene is a
 * plain function of scroll position — it replays backward exactly as it
 * played forward, and React never re-renders for motion.
 */

/** True when the visitor asked for reduced motion. Checked once: the
 *  setting is a system toggle, and changing it mid-visit re-runs the page
 *  on the next load. */
export function useReducedMotion(): boolean {
  const [reduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  return reduced;
}

/**
 * Scrub a tall section: `ref` is a wrapper taller than the viewport with a
 * sticky stage inside. Each frame, `onFrame` gets progress 0→1 across the
 * wrap's travel and writes what it needs as custom properties.
 */
export function useScrub(
  ref: RefObject<HTMLElement | null>,
  onFrame: (p: number) => void,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let raf = 0;
    const paint = (): void => {
      raf = 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const travel = rect.height - vh;
      const p = travel > 0 ? Math.min(1, Math.max(0, -rect.top / travel)) : 1;
      onFrame(p);
    };
    const onScroll = (): void => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref, onFrame]);
}

/**
 * Once: the element has been properly on screen. Section headlines reveal
 * once and stay said — a line that re-hides on every pass is a page that
 * does not trust you.
 *
 * Why not IntersectionObserver: its delivery coalesces across instant,
 * programmatic jumps (scrollIntoView in a sequence), and here alternate
 * sections provably never received theirs — their headlines stayed
 * invisible, the one failure a reading app's page may not have. This is the
 * page's own rig instead: one rect read per scroll frame, deterministic
 * under any scroll, fast or slow.
 */
export function useInViewOnce<T extends HTMLElement>(threshold = 0.82): [
  RefObject<T | null>,
  boolean,
] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen) return undefined;
    let raf = 0;
    const paint = (): void => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      if (r.top < vh * threshold && r.bottom > 0) setSeen(true);
    };
    const onScroll = (): void => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [seen, threshold]);
  return [ref, seen];
}

/**
 * While `active` is true, `onKey` receives keydowns. Used by the review
 * figure's grade keys: the keys only work while the figure is the thing you
 * are looking at, so numbers typed elsewhere on the page stay numbers.
 */

/** A deterministic PRNG for the hero field: the same crowd on every load,
 *  because the layout is composed, not rolled. */
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
