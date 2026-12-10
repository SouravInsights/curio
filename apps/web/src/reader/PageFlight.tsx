"use client";

import { motion } from "motion/react";

/** A rectangle in the reader viewport's coordinates. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One page in flight: a flat card moving between the strip and a thumbnail. */
export interface FlightState {
  id: number;
  from: Rect;
  to: Rect;
}

export interface PageFlightProps {
  from: Rect;
  to: Rect;
  onDone: () => void;
}

/**
 * A faint card crossing between the strip and a callout thumbnail.
 *
 * It is a tint, not a page: at 8% it reads as the page moving without drawing a
 * single glyph. A scrub can mount two of these on a side flip, and a whole
 * chapter of DOM per flight is the most expensive thing a fast scrub does. The
 * box keeps the transform path, so the shrink into a thumbnail and the growth
 * back out of it still read as one object.
 */
export function PageFlight({ from, to, onDone }: PageFlightProps) {
  const scale = from.width > 0 ? to.width / from.width : 1;
  const height = scale > 0 ? to.height / scale : from.height;

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute z-40 rounded-[2px] bg-foreground"
      style={{
        left: from.left,
        top: from.top,
        width: from.width,
        height: from.height,
        transformOrigin: "0 0",
      }}
      initial={{ x: 0, y: 0, scale: 1, height: from.height, opacity: 0 }}
      animate={{
        x: to.left - from.left,
        y: to.top - from.top,
        scale,
        height,
        opacity: [0, 0.08, 0.08, 0],
      }}
      transition={{
        duration: 0.34,
        ease: [0.4, 0, 0.2, 1],
        opacity: { duration: 0.34, times: [0, 0.2, 0.65, 1], ease: "linear" },
      }}
      onAnimationComplete={onDone}
    />
  );
}
