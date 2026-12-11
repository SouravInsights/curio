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
export const GHOST_PEAK = 0.6;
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
/** Where in the flight the thing it lands on may start to appear, as a share. */
const REVEAL_AT = 0.55;

export interface FlyOptions {
  /** The ghost has nearly landed: whatever it lands in may start to appear. */
  onReveal?: () => void;
  /** The ghost has landed. */
  onDone?: () => void;
  /**
   * The opacity it starts at. Lifting off the page card, the ghost comes up
   * from nothing; leaving the callout it is already there to be seen, so it
   * starts at full and fades out as it lands.
   */
  from?: number;
  /**
   * The opacity it ends at. A raise fades up from nothing; a leg of a longer
   * journey picks up where the ghost is, so a page that changes its mind
   * mid-flight does not blink.
   */
  fade?: number;
}

export interface GhostHandle {
  /**
   * Fly the page to a target that is still moving. `to` is read every frame, so
   * a page that grows out of a thumbnail lands on a strip card that is itself
   * scrolling into place.
   */
  chase(from: Rect, to: () => Rect, options?: FlyOptions): void;
  /**
   * Where the ghost is right now. A flight that has to change its mind starts
   * from here, so it keeps travelling instead of snapping back to the stop it
   * set out from.
   */
  rect(): Rect | null;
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
 * What the ghost wears at one point of a flight, all of it from one rectangle.
 *
 * The page is a fixed-size box moved and scaled by `transform`; the visible
 * height is a `clip-path`, not a height. Height is a layout property, so
 * animating it relaid out and repainted the box every frame, which is what made
 * the crossing read as a series of stills.
 */
interface GhostBox {
  left: number;
  top: number;
  width: number;
  height: number;
  scale: number;
  crop: number;
  /** What the box shows: the page and the strip the callout's label sits on. */
  clip: string;
  /** What the page inside it shows, which stops above that strip. */
  page: string;
}

const EMPTY: GhostBox = {
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  scale: 0,
  crop: 1,
  clip: "inset(0 0 100% 0)",
  page: "inset(0 0 100% 0)",
};

/**
 * The page as a translucent ghost, moving between its place in the strip and a
 * callout thumbnail.
 *
 * It is mounted once and driven with motion values, never mounted per flight:
 * a chapter of DOM per flight is what stopped the scroll on a side flip. The
 * page is drawn once at `contentScale`, in a box of its natural size, and the
 * box is moved and scaled towards a target, so the shrink into a thumbnail and
 * the growth back out of it are the same object in two states. What is left
 * over is clipped away, so the page is cropped to the callout's paper as it
 * lands and uncropped as it leaves.
 *
 * The ring is a sibling, outside the scaled box: inside it, keeping two pixels
 * on screen means recomputing its thickness every frame, and a ring that
 * repaints is a frame the flight does not get.
 */
export const PageGhost = forwardRef<GhostHandle, PageGhostProps>(function PageGhost(
  { page, column, contentScale, children },
  ref,
) {
  /** The flight's progress, 0 to 1. The one thing a flight animates. */
  const progress = useMotionValue(0);
  const opacity = useMotionValue(0);
  /**
   * A flight is a rectangle to travel from and a target to travel to. The target
   * is read every frame, so a leg can land on a card that is still scrolling and
   * a new leg can be set from wherever the ghost has got to.
   */
  const from = useRef<Rect | null>(null);
  const target = useRef<(() => Rect) | null>(null);

  const naturalWidth = (page.width + page.inset * 2) * contentScale;
  const naturalHeight = page.flowHeight * contentScale;
  const natural = useRef({ width: naturalWidth, height: naturalHeight });
  natural.current = { width: naturalWidth, height: naturalHeight };

  const running = useRef<{ stop: () => void }[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const box = useTransform(progress, (p): GhostBox => {
    const to = target.current;
    const a = from.current;
    if (!to || !a) return EMPTY;
    const b = to();
    const rect: Rect = {
      left: lerp(a.left, b.left, p),
      top: lerp(a.top, b.top, p),
      width: lerp(a.width, b.width, p),
      height: lerp(a.height, b.height, p),
      crop: lerp(a.crop ?? 1, b.crop ?? 1, p),
    };
    const s = natural.current.width > 0 ? rect.width / natural.current.width : 1;
    const full = natural.current.height * s;
    const shown = full > 0 ? Math.min(Math.max(rect.height / full, 0), 1) : 1;
    const paper =
      full > 0 ? Math.min(Math.max((rect.height * (rect.crop ?? 1)) / full, 0), 1) : 1;
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      scale: s,
      crop: rect.crop ?? 1,
      clip: `inset(0 0 ${(1 - shown) * 100}% 0)`,
      page: `inset(0 0 ${(1 - paper) * 100}% 0)`,
    };
  });

  const x = useTransform(box, (v) => v.left);
  const y = useTransform(box, (v) => v.top);
  const scale = useTransform(box, (v) => v.scale);
  const clip = useTransform(box, (v) => v.clip);
  const pageClip = useTransform(box, (v) => v.page);
  const ringLeft = useTransform(box, (v) => v.left);
  const ringTop = useTransform(box, (v) => v.top);
  const ringWidth = useTransform(box, (v) => v.width);
  const ringHeight = useTransform(box, (v) => v.height);

  /** The ghost's rectangle right now, for a flight that has to change its mind. */
  const rect = useCallback((): Rect | null => {
    const v = box.get();
    if (v.scale <= 0) return null;
    return { left: v.left, top: v.top, width: v.width, height: v.height, crop: v.crop };
  }, [box]);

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
    (seconds: number, fromOpacity: number, toOpacity: number, options?: FlyOptions) => {
      progress.set(0);
      opacity.set(fromOpacity);
      // Lifting off the page card: come up almost at once and hold, so the card
      // is doubled only for the first instant and the curve can be read. A leg
      // that starts with the ghost already in the air carries the opacity it
      // has, so changing its mind does not blink it.
      const lift = fromOpacity <= 0 && toOpacity > 0;
      const fade = lift
        ? { keyframes: [0, toOpacity, toOpacity], times: [0, 0.06, 1] }
        : { keyframes: [fromOpacity, toOpacity], times: [0, 1] };
      running.current = [
        animate(progress, 1, { duration: seconds, ease: EASE }),
        animate(opacity, fade.keyframes, {
          duration: seconds,
          ease: FADE_EASE,
          times: fade.times,
        }),
      ];
      schedule(seconds, options);
    },
    [progress, opacity, schedule],
  );

  const chase = useCallback(
    (start: Rect, to: () => Rect, options?: FlyOptions) => {
      stop();
      if (natural.current.width <= 0) {
        options?.onReveal?.();
        options?.onDone?.();
        return;
      }
      from.current = start;
      target.current = to;
      run(DIRECT_SECONDS, options?.from ?? opacity.get(), options?.fade ?? GHOST_PEAK, options);
    },
    [stop, run, opacity],
  );

  useImperativeHandle(ref, () => ({ chase, stop, rect }), [chase, stop, rect]);
  useEffect(() => stop, [stop]);

  return (
    <>
      <motion.div
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 overflow-hidden rounded-[2px] bg-background"
        style={{
          x,
          y,
          scale,
          width: naturalWidth,
          height: naturalHeight,
          clipPath: clip,
          opacity,
          originX: 0,
          originY: 0,
          // Its own layer, and no layout or paint escaping it: the flight is then
          // a composited transform, which is what keeps it on the frame.
          willChange: "transform, opacity, clip-path",
          backfaceVisibility: "hidden",
          contain: "layout paint",
        }}
      >
        <motion.div
          className="overflow-hidden"
          style={{ height: naturalHeight, clipPath: pageClip }}
        >
          <PagePreview page={page} scale={contentScale} column={column}>
            {children}
          </PagePreview>
        </motion.div>
      </motion.div>
      {/* The ring, over the paper and never scaled with it, so it stays two
          pixels wide without being repainted. */}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute rounded-[2px]"
        style={{
          left: ringLeft,
          top: ringTop,
          width: ringWidth,
          height: ringHeight,
          opacity,
          boxShadow: `inset 0 0 0 ${RING_PX}px ${RING_COLOR}`,
        }}
      />
    </>
  );
});
