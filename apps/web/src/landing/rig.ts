"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** True when the visitor asked for less motion. Checked once per mount. */
export function useReducedMotion(): boolean {
  const [reduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  return reduced;
}

/**
 * Follow the scroll, once per frame, and hand the progress to a callback.
 *
 * The position is *followed* rather than assigned: it eases toward the real
 * offset with a short time constant, so a wheel's stepped deltas arrive as one
 * continuous move, and the loop stops the moment it has caught up — a page
 * sitting still costs nothing. Everything a scene draws is a plain function of
 * this number, so it runs backward exactly as it ran forward.
 */
export function useScrollProgress(
  ref: RefObject<HTMLElement | null>,
  onFrame: (p: number) => void,
  tau = 105,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let raf = 0;
    let value = 0;
    let last = 0;

    const goalOf = (): number => {
      const total = el.offsetHeight - window.innerHeight;
      return total > 0 ? clamp(-el.getBoundingClientRect().top / total, 0, 1) : 0;
    };

    const frame = (now: number): void => {
      raf = 0;
      const dt = Math.min(64, now - (last || now));
      last = now;
      const goal = goalOf();
      value = Math.abs(goal - value) < 0.0008 ? goal : value + (goal - value) * (1 - Math.exp(-dt / tau));
      onFrame(value);
      if (value !== goal) raf = requestAnimationFrame(frame);
      else last = 0;
    };

    const kick = (): void => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    value = goalOf();
    onFrame(value);
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    return () => {
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref, onFrame, tau]);
}

/** The plain scroll offset of a tall section, no easing — for scrubbing. */
export function useProgress(
  ref: RefObject<HTMLElement | null>,
  onFrame: (p: number) => void,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let raf = 0;
    const paint = (): void => {
      raf = 0;
      const total = el.offsetHeight - window.innerHeight;
      onFrame(total > 0 ? clamp(-el.getBoundingClientRect().top / total, 0, 1) : 0);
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

/** Fires once, when the element first scrolls into view. */
export function useInView<T extends HTMLElement>(threshold = 0.35): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen, threshold]);
  return [ref, seen];
}

/** A deterministic PRNG, so a composed layout is the same on every load. */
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
