"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import type { ReactNode } from "react";
import { PagePreview, type PageGeometry } from "./PagePreview";

/** A rectangle in the reader viewport's coordinates. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
  /**
   * The share of the box's height the page fills, 0 to 1. The callout keeps a
   * strip under the page for its label, so a ghost landing in it shows the page
   * in that share while its ring closes on the whole box. A stop without one
   * shows the page whole.
   */
  crop?: number;
}

/**
 * The reading ring's colour: the same `--ring` the strip card wears (see
 * `.book-page-ring`), so the ghost reads as that card lifting off and not as a
 * second, brighter object.
 */
export const RING_COLOR = "hsl(var(--ring) / 0.55)";
/** The ring's thickness on screen, in pixels, whatever the ghost's size. */
const RING_PX = 2;

/**
 * The ghost's strongest opacity. It is a clearly translucent page, not a faint
 * tint: you are meant to watch it travel and only miss it where it overlaps the
 * card it came from.
 */
const GHOST_PEAK = 0.6;
/**
 * Opacity over the flight. It comes up almost at once, holds for the whole
 * travel so the curve can be read, then hands off to the callout at the end. It
 * is faint only for the first instant, where it would otherwise double the strip
 * card it lifted from.
 */
const GHOST_OPACITY = [0, GHOST_PEAK, GHOST_PEAK, 0];
const GHOST_TIMES = [0, 0.16, 0.86, 1];
/**
 * The transform curve, measured off Kindle's own flight. It leaves gently and
 * settles, so the shrink is spread across the travel. A departure curve spends
 * most of the shrink in the first frames and reads as a snap however long the
 * flight is.
 */
const EASE = [0.2, 0, 0, 1] as const;
const FADE_EASE = "easeInOut" as const;
/** Long enough to read the travel, not just the landing. */
const DIRECT_SECONDS = 0.46;
/** A crossing passes through the page card on the way, so it runs a little longer. */
const THROUGH_SECONDS = 0.56;
/** Where in the flight the thing it lands on may start to appear, as a share. */
const REVEAL_AT = 0.55;

export interface FlyOptions {
  /** The ghost has nearly landed: whatever it lands in may start to appear. */
  onReveal?: () => void;
  /** The ghost has landed. */
  onDone?: () => void;
}

export interface GhostHandle {
  /**
   * Fly the page along `path`, one rectangle per stop. Two stops is a shrink
   * into a thumbnail; three is a side flip, where the page leaves one thumbnail,
   * touches the strip card and lands in the other. A new flight replaces the
   * one in the air.
   */
  fly(path: Rect[], options?: FlyOptions): void;
  /**
   * Fly the page to a target that is still moving. `to` is read every frame, so
   * a page that grows out of a thumbnail lands on a strip card that is itself
   * scrolling into place.
   */
  chase(from: Rect, to: () => Rect, options?: FlyOptions): void;
  stop(): void;
}

export interface PageGhostProps {
  page: PageGeometry;
  /** Which column of the flow the anchor page sits in. */
  column: number;
  /** How much the page is drawn down inside the ghost. */
  contentScale: number;
  children: ReactNode;
}

const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/**
 * The ghost's rectangle partway along a flight.
 *
 * Two stops are a straight line. Three are a crossing: the middle stop is the
 * anchor page's card, and the three are read as one rounded arc through it
 * rather than two straight legs meeting at a corner. A corner is what made the
 * hand-off between the two callouts read as a zag instead of one move.
 */
function rectAt(path: Rect[], p: number): Rect {
  const crop = (rect: Rect) => rect.crop ?? 1;
  if (path.length === 2) {
    const [a, b] = path as [Rect, Rect];
    return {
      left: lerp(a.left, b.left, p),
      top: lerp(a.top, b.top, p),
      width: lerp(a.width, b.width, p),
      height: lerp(a.height, b.height, p),
      crop: lerp(crop(a), crop(b), p),
    };
  }
  const [a, m, b] = path as [Rect, Rect, Rect];
  // A quadratic through the three stops, with the middle one at the half: the
  // control point is placed so the curve passes exactly through it.
  const arc = (u: number, v: number, w: number) => {
    const c = 2 * v - 0.5 * (u + w);
    return (1 - p) * (1 - p) * u + 2 * (1 - p) * p * c + p * p * w;
  };
  return {
    left: arc(a.left, m.left, b.left),
    top: arc(a.top, m.top, b.top),
    width: arc(a.width, m.width, b.width),
    height: arc(a.height, m.height, b.height),
    crop: arc(crop(a), crop(m), crop(b)),
  };
}

/** What the ghost wears at one point of a flight, all of it from one rectangle. */
interface GhostBox {
  left: number;
  top: number;
  scale: number;
  /** The box's height in the ghost's own units, so the box scales to the rect. */
  height: number;
  /** How much of that box the page fills, the rest being the callout's label strip. */
  content: number;
  ring: string;
}

const EMPTY: GhostBox = { left: 0, top: 0, scale: 0, height: 0, content: 0, ring: "none" };

/**
 * The page as a translucent ghost, moving between its place in the strip and a
 * callout thumbnail.
 *
 * It is mounted once and driven with motion values, never mounted per flight:
 * a chapter of DOM per flight is what stopped the scroll on a side flip. The
 * page is drawn once at `contentScale` and the whole box is transformed to each
 * rectangle, so the shrink into a thumbnail and the growth back out of it are
 * the same object in two states. The height is animated too, so the page is
 * cropped to the thumbnail as it lands and uncropped as it leaves, and a stop
 * may cap the page at a share of its box, so a ghost landing in the callout
 * keeps the strip its label sits on.
 *
 * One value drives the flight, and everything the box wears is derived from it.
 * Setting each of them from a per-frame callback was a React turn and five
 * writes for every frame, which is what made the crossing look stepped; a
 * derived value is computed and painted in the same frame the driver moves.
 *
 * It wears the reading ring, kept the same thickness on screen as it shrinks.
 */
export const PageGhost = forwardRef<GhostHandle, PageGhostProps>(function PageGhost(
  { page, column, contentScale, children },
  ref,
) {
  /** The flight's progress, 0 to 1. The one thing a flight animates. */
  const progress = useMotionValue(0);
  const opacity = useMotionValue(0);
  /** A fixed path, or a live target the ghost follows as the strip scrolls. */
  const path = useRef<Rect[]>([]);
  const from = useRef<Rect | null>(null);
  const target = useRef<(() => Rect) | null>(null);

  const naturalWidth = (page.width + page.inset * 2) * contentScale;
  const natural = useRef(naturalWidth);
  natural.current = naturalWidth;

  const running = useRef<{ stop: () => void }[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const box = useTransform(progress, (p): GhostBox => {
    const to = target.current;
    let rect: Rect;
    if (to && from.current) {
      const a = from.current;
      const b = to();
      rect = {
        left: lerp(a.left, b.left, p),
        top: lerp(a.top, b.top, p),
        width: lerp(a.width, b.width, p),
        height: lerp(a.height, b.height, p),
        crop: lerp(a.crop ?? 1, b.crop ?? 1, p),
      };
    } else if (path.current.length >= 2) {
      rect = rectAt(path.current, p);
    } else {
      return EMPTY;
    }
    const s = natural.current > 0 ? rect.width / natural.current : 1;
    const h = s > 0 ? rect.height / s : rect.height;
    return {
      left: rect.left,
      top: rect.top,
      scale: s,
      height: h,
      content: h * (rect.crop ?? 1),
      ring: `inset 0 0 0 ${RING_PX / Math.max(s, 0.01)}px ${RING_COLOR}`,
    };
  });

  const x = useTransform(box, (v) => v.left);
  const y = useTransform(box, (v) => v.top);
  const scale = useTransform(box, (v) => v.scale);
  const height = useTransform(box, (v) => v.height);
  const content = useTransform(box, (v) => v.content);
  const ring = useTransform(box, (v) => v.ring);

  const stop = useCallback(() => {
    for (const animation of running.current) animation.stop();
    running.current = [];
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
    opacity.set(0);
  }, [opacity]);

  const schedule = useCallback(
    (seconds: number, options?: FlyOptions) => {
      if (options?.onReveal) {
        timers.current.push(setTimeout(options.onReveal, seconds * REVEAL_AT * 1000));
      }
      timers.current.push(
        setTimeout(() => {
          running.current = [];
          timers.current = [];
          opacity.set(0);
          options?.onDone?.();
        }, seconds * 1000 + 20),
      );
    },
    [opacity],
  );

  const run = useCallback(
    (seconds: number, options?: FlyOptions) => {
      progress.set(0);
      opacity.set(0);
      running.current = [
        animate(progress, 1, { duration: seconds, ease: EASE }),
        animate(opacity, GHOST_OPACITY, {
          duration: seconds,
          ease: FADE_EASE,
          times: GHOST_TIMES,
        }),
      ];
      schedule(seconds, options);
    },
    [progress, opacity, schedule],
  );

  const fly = useCallback(
    (next: Rect[], options?: FlyOptions) => {
      stop();
      if (next.length < 2 || natural.current <= 0) {
        options?.onReveal?.();
        options?.onDone?.();
        return;
      }
      path.current = next;
      from.current = null;
      target.current = null;
      run(next.length > 2 ? THROUGH_SECONDS : DIRECT_SECONDS, options);
    },
    [stop, run],
  );

  const chase = useCallback(
    (start: Rect, to: () => Rect, options?: FlyOptions) => {
      stop();
      if (natural.current <= 0) {
        options?.onReveal?.();
        options?.onDone?.();
        return;
      }
      path.current = [];
      from.current = start;
      target.current = to;
      run(DIRECT_SECONDS, options);
    },
    [stop, run],
  );

  useImperativeHandle(ref, () => ({ fly, chase, stop }), [fly, chase, stop]);
  useEffect(() => stop, [stop]);

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute left-0 top-0 overflow-hidden rounded-[2px] bg-background"
      style={{
        x,
        y,
        scale,
        height,
        opacity,
        width: naturalWidth,
        originX: 0,
        originY: 0,
        // Its own layer, and no layout or paint escaping it: the flight is then
        // a composited transform, which is what keeps it on the frame.
        willChange: "transform, opacity",
        backfaceVisibility: "hidden",
        contain: "layout paint",
      }}
    >
      <motion.div className="overflow-hidden" style={{ height: content }}>
        <PagePreview page={page} scale={contentScale} column={column}>
          {children}
        </PagePreview>
      </motion.div>
      {/* The ring over the paper, drawn last so the page never covers it. */}
      <motion.span
        className="pointer-events-none absolute inset-0 rounded-[2px]"
        style={{ boxShadow: ring }}
      />
    </motion.div>
  );
});
