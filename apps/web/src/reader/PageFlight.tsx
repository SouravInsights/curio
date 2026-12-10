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
 * The ghost's strongest opacity. Measured off Kindle's own flight: it is a
 * clearly translucent page, not a faint tint, and the type shows through.
 */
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
const GHOST_TIMES = [0, 0.12, 0.82, 1];
/**
 * The transform curve: quick off the card, easing smoothly into the callout
 * (`--ease-enter`), so most of the travel is the visible settle.
 */
const EASE = [0.32, 0.72, 0, 1] as const;
const FADE_EASE = "easeInOut" as const;
/** Long enough to read the travel, not just the landing. */
const DIRECT_SECONDS = 0.44;
/** A crossing passes through the page card on the way, so it runs a little longer. */
const THROUGH_SECONDS = 0.56;
/** Where in the flight the thing it lands on may start to appear, as a share. */
const REVEAL_AT = 0.82;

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
 * The page as a translucent ghost, moving between its place in the strip and a
 * callout thumbnail.
 *
 * It is mounted once and driven with motion values, never mounted per flight:
 * a chapter of DOM per flight is what stopped the scroll on a side flip. The
 * page is drawn once at `contentScale` and the whole box is transformed to each
 * rectangle, so the shrink into a thumbnail and the growth back out of it are
 * the same object in two states. The height is animated too, so the page is
 * cropped to the thumbnail as it lands and uncropped as it leaves.
 *
 * It wears the reading ring, kept the same thickness on screen as it shrinks.
 */
export const PageGhost = forwardRef<GhostHandle, PageGhostProps>(function PageGhost(
  { page, column, contentScale, children },
  ref,
) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const height = useMotionValue(0);
  const opacity = useMotionValue(0);
  const ring = useTransform(
    scale,
    (s) => `inset 0 0 0 ${RING_PX / Math.max(s, 0.01)}px ${RING_COLOR}`,
  );

  const naturalWidth = (page.width + page.inset * 2) * contentScale;
  const natural = useRef(naturalWidth);
  natural.current = naturalWidth;

  const running = useRef<{ stop: () => void }[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const stop = useCallback(() => {
    for (const animation of running.current) animation.stop();
    running.current = [];
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
    opacity.set(0);
  }, [opacity]);

  const place = useCallback(
    (rect: Rect) => {
      const s = natural.current > 0 ? rect.width / natural.current : 1;
      x.set(rect.left);
      y.set(rect.top);
      scale.set(s);
      height.set(s > 0 ? rect.height / s : rect.height);
    },
    [x, y, scale, height],
  );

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

  const fly = useCallback(
    (path: Rect[], options?: FlyOptions) => {
      stop();
      const width = natural.current;
      if (path.length < 2 || width <= 0) {
        options?.onReveal?.();
        options?.onDone?.();
        return;
      }
      const scales = path.map((rect) => rect.width / width);
      const heights = path.map((rect, i) => (scales[i]! > 0 ? rect.height / scales[i]! : rect.height));
      const times = path.map((_, i) => i / (path.length - 1));
      const seconds = path.length > 2 ? THROUGH_SECONDS : DIRECT_SECONDS;

      place(path[0]!);
      opacity.set(0);

      const move = { duration: seconds, ease: EASE, times };
      running.current = [
        animate(x, path.map((rect) => rect.left), move),
        animate(y, path.map((rect) => rect.top), move),
        animate(scale, scales, move),
        animate(height, heights, move),
        animate(opacity, GHOST_OPACITY, {
          duration: seconds,
          ease: FADE_EASE,
          times: GHOST_TIMES,
        }),
      ];
      schedule(seconds, options);
    },
    [stop, place, schedule, x, y, scale, height, opacity],
  );

  const chase = useCallback(
    (from: Rect, to: () => Rect, options?: FlyOptions) => {
      stop();
      if (natural.current <= 0) {
        options?.onReveal?.();
        options?.onDone?.();
        return;
      }
      const state = { p: 0 };
      const apply = () => {
        const target = to();
        const p = state.p;
        place({
          left: lerp(from.left, target.left, p),
          top: lerp(from.top, target.top, p),
          width: lerp(from.width, target.width, p),
          height: lerp(from.height, target.height, p),
        });
      };
      apply();
      opacity.set(0);
      running.current = [
        animate(state, { p: 1 }, { duration: DIRECT_SECONDS, ease: EASE, onUpdate: apply }),
        animate(opacity, GHOST_OPACITY, {
          duration: DIRECT_SECONDS,
          ease: FADE_EASE,
          times: GHOST_TIMES,
        }),
      ];
      schedule(DIRECT_SECONDS, options);
    },
    [stop, place, schedule, opacity],
  );

  useImperativeHandle(ref, () => ({ fly, chase, stop }), [fly, chase, stop]);
  useEffect(() => stop, [stop]);

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute left-0 top-0 overflow-hidden rounded-[2px]"
      style={{
        x,
        y,
        scale,
        height,
        opacity,
        width: naturalWidth,
        originX: 0,
        originY: 0,
        willChange: "transform, opacity",
      }}
    >
      <PagePreview page={page} scale={contentScale} column={column}>
        {children}
      </PagePreview>
      {/* The ring over the paper, drawn last so the page never covers it. */}
      <motion.span
        className="pointer-events-none absolute inset-0 rounded-[2px]"
        style={{ boxShadow: ring }}
      />
    </motion.div>
  );
});