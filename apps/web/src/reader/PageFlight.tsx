"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { PagePreview, type PageGeometry } from "./PagePreview";

/** A rectangle in the reader viewport's coordinates. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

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
}

export interface PageFlightProps {
  page: PageGeometry;
  column: number;
  contentScale: number;
  from: Rect;
  to: Rect;
  children: ReactNode;
  onDone: () => void;
}

/**
 * A page moving between its place in the strip and a callout thumbnail.
 *
 * The page is drawn once at `contentScale` and the whole box is transformed to
 * the start and end rectangles, so the shrink into a thumbnail and the growth
 * back out of it are the same object in two states. The height is animated too,
 * so the page is cropped to the thumbnail as it lands and uncropped as it
 * leaves. Both directions use the same path, which is what makes the pair read
 * as one motion when a side flip overlaps them.
 */
export function PageFlight({
  page,
  column,
  contentScale,
  from,
  to,
  children,
  onDone,
}: PageFlightProps) {
  const naturalWidth = (page.width + page.inset * 2) * contentScale;
  const naturalHeight = page.flowHeight * contentScale;
  const scale0 = naturalWidth > 0 ? from.width / naturalWidth : 1;
  const scale1 = naturalWidth > 0 ? to.width / naturalWidth : 1;
  const height0 = scale0 > 0 ? from.height / scale0 : naturalHeight;
  const height1 = scale1 > 0 ? to.height / scale1 : naturalHeight;

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute z-40 overflow-hidden rounded-[2px] bg-background"
      style={{
        left: from.left,
        top: from.top,
        width: naturalWidth,
        height: height0,
        transformOrigin: "0 0",
        boxShadow: "inset 0 0 0 1px var(--page-edge)",
      }}
      initial={{ x: 0, y: 0, scale: scale0, height: height0 }}
      animate={{ x: to.left - from.left, y: to.top - from.top, scale: scale1, height: height1 }}
      transition={{ duration: 0.34, ease: [0.4, 0, 0.2, 1] }}
      onAnimationComplete={onDone}
    >
      <PagePreview page={page} scale={contentScale} column={column}>
        {children}
      </PagePreview>
      {/* The same fade the callout's miniature has, so the page's crop does not
          change as it lands. */}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-3 bg-gradient-to-t from-background to-transparent" />
    </motion.div>
  );
}
