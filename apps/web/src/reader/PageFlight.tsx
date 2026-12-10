"use client";

import { animate, motion, useMotionValue } from "motion/react";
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

/** The ghost's strongest opacity. Felt more than seen. */
const GHOST_PEAK = 0.16;
const EASE = [0.4, 0, 0.2, 1] as const;
/** A flight between two places, and one that passes through a third. */
const DIRECT_SECONDS = 0.34;
const THROUGH_SECONDS = 0.46;
/** Where in the flight the thumbnail may start to fade in, as a share of it. */
const REVEAL_AT = 0.7;

export interface FlyOptions {
  /** The ghost has nearly landed in a thumbnail. */
  onReveal?: () => void;
  /** The ghost has landed. */
  onDone?: () => void;
}

export interface GhostHandle {
  /**
   * Fly the page along `path`, one rectangle per stop. Two stops is a shrink
   * into a thumbnail or a growth out of one; three is a side flip, where the
   * page leaves one thumbnail, touches the strip card and lands in the other.
   * A new flight replaces the one in the air.
   */
  fly(path: Rect[], options?: FlyOptions): void;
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

/**
 * The page as a faint ghost, moving between its place in the strip and a
 * callout thumbnail.
 *
 * It is mounted once and driven with motion values, never mounted per flight:
 * a chapter of DOM per flight is what stopped the scroll on a side flip. The
 * page is drawn once at `contentScale` and the whole box is transformed to each
 * rectangle, so the shrink into a thumbnail and the growth back out of it are
 * the same object in two states. The height is animated too, so the page is
 * cropped to the thumbnail as it lands and uncropped as it leaves.
 *
 * It has no paper and no edge: only the type is drawn, at low opacity, so it
 * reads as the page's impression rather than a second page.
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

      x.set(path[0]!.left);
      y.set(path[0]!.top);
      scale.set(scales[0]!);
      height.set(heights[0]!);
      opacity.set(0);

      const move = { duration: seconds, ease: EASE, times };
      running.current = [
        animate(x, path.map((rect) => rect.left), move),
        animate(y, path.map((rect) => rect.top), move),
        animate(scale, scales, move),
        animate(height, heights, move),
        animate(opacity, [0, GHOST_PEAK, GHOST_PEAK, 0], {
          duration: seconds,
          ease: "linear",
          times: [0, 0.2, 0.6, 1],
        }),
      ];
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
    [stop, x, y, scale, height, opacity],
  );

  useImperativeHandle(ref, () => ({ fly, stop }), [fly, stop]);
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
    </motion.div>
  );
});