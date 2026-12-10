"use client";

import { motion } from "motion/react";
import { useEffect, useRef } from "react";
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
 * How a flight relates to the callout's thumbnail:
 * - "into": the page lands in the thumbnail. The thumbnail stays empty until the
 *   ghost is nearly there, then fades in as the ghost fades out.
 * - "out": the page leaves the thumbnail (the return press). The thumbnail
 *   fades away as the ghost grows out of it.
 * - "none": the flight does not touch the visible thumbnail (a dismissed one).
 */
export type ThumbRole = "into" | "out" | "none";

/** One page in flight: the strip card and a callout thumbnail, the same object. */
export interface FlightState {
  id: number;
  page: PageGeometry;
  /** Which column of the flow the anchor page sits in. */
  column: number;
  /** How much the page is drawn down inside the flight. */
  contentScale: number;
  from: Rect;
  to: Rect;
  thumb: ThumbRole;
  /** An "into" flight has handed over to the thumbnail. */
  revealed: boolean;
}

export const FLIGHT_SECONDS = 0.34;
/** Where in the flight the thumbnail starts to fade in, as a share of it. */
export const REVEAL_AT = 0.7;
/** The ghost's strongest opacity. Felt more than seen. */
const GHOST_PEAK = 0.16;

export interface PageFlightProps {
  page: PageGeometry;
  column: number;
  contentScale: number;
  from: Rect;
  to: Rect;
  children: ReactNode;
  /** Called once, near the landing, for flights that end in the thumbnail. */
  onReveal?: () => void;
  onDone: () => void;
}

/**
 * A page moving between its place in the strip and a callout thumbnail, drawn
 * as a faint ghost.
 *
 * The page is drawn once at `contentScale` and the whole box is transformed to
 * the start and end rectangles, so the shrink into a thumbnail and the growth
 * back out of it are the same object in two states. The height is animated too,
 * so the page is cropped to the thumbnail as it lands and uncropped as it
 * leaves. Both directions use the same path, which is what makes the pair read
 * as one motion when a side flip overlaps them.
 *
 * It has no paper and no edge: only the type is drawn, at low opacity, so it
 * reads as the page's impression rather than a second page.
 */
export function PageFlight({
  page,
  column,
  contentScale,
  from,
  to,
  children,
  onReveal,
  onDone,
}: PageFlightProps) {
  const naturalWidth = (page.width + page.inset * 2) * contentScale;
  const naturalHeight = page.flowHeight * contentScale;
  const scale0 = naturalWidth > 0 ? from.width / naturalWidth : 1;
  const scale1 = naturalWidth > 0 ? to.width / naturalWidth : 1;
  const height0 = scale0 > 0 ? from.height / scale0 : naturalHeight;
  const height1 = scale1 > 0 ? to.height / scale1 : naturalHeight;

  // The timer reads the latest callback but is set once, so a re-render of the
  // stage mid-flight does not restart it.
  const reveal = useRef(onReveal);
  reveal.current = onReveal;
  const wantsReveal = onReveal != null;
  useEffect(() => {
    if (!wantsReveal) return;
    const timer = setTimeout(() => reveal.current?.(), FLIGHT_SECONDS * REVEAL_AT * 1000);
    return () => clearTimeout(timer);
  }, [wantsReveal]);

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute z-40 overflow-hidden rounded-[2px]"
      style={{
        left: from.left,
        top: from.top,
        width: naturalWidth,
        height: height0,
        transformOrigin: "0 0",
        willChange: "transform, opacity",
      }}
      initial={{ x: 0, y: 0, scale: scale0, height: height0, opacity: 0 }}
      animate={{
        x: to.left - from.left,
        y: to.top - from.top,
        scale: scale1,
        height: height1,
        opacity: [0, GHOST_PEAK, GHOST_PEAK, 0],
      }}
      transition={{
        duration: FLIGHT_SECONDS,
        ease: [0.4, 0, 0.2, 1],
        opacity: { duration: FLIGHT_SECONDS, times: [0, 0.2, 0.6, 1], ease: "linear" },
      }}
      onAnimationComplete={onDone}
    >
      <PagePreview page={page} scale={contentScale} column={column}>
        {children}
      </PagePreview>
    </motion.div>
  );
}