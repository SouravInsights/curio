"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { PagePreview, type PageGeometry } from "./PagePreview";

/** Where the returning page starts, and the frame it lands in. */
export interface PageReturnState {
  left: number;
  top: number;
  width: number;
  height: number;
  dx: number;
  dy: number;
  scale: number;
  /** Pre-scale height, so the card is cropped to the thumbnail when it lands. */
  toHeight: number;
}

export interface PageReturnProps {
  page: PageGeometry;
  /** Which column of the flow the anchor page sits in. */
  column: number;
  state: PageReturnState;
  /** The page's own scale, so the drawn page matches the card it came from. */
  pageScale: number;
  children: ReactNode;
  onDone: () => void;
}

/**
 * The page leaving the strip for its thumbnail.
 *
 * A copy of the card the strip landed on, shrinking from where it sits into the
 * callout, so the page and its miniature read as one object. It is cropped as it
 * lands, the same crop the callout's miniature has.
 */
export function PageReturn({ page, column, state, pageScale, children, onDone }: PageReturnProps) {
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute z-40 overflow-hidden rounded-[2px] bg-background"
      style={{
        left: state.left,
        top: state.top,
        width: state.width,
        height: state.height,
        transformOrigin: "0 0",
        boxShadow: "inset 0 0 0 1px var(--page-edge)",
      }}
      initial={{ x: 0, y: 0, scale: 1, height: state.height }}
      animate={{ x: state.dx, y: state.dy, scale: state.scale, height: state.toHeight }}
      transition={{ duration: 0.34, ease: [0.4, 0, 0.2, 1] }}
      onAnimationComplete={onDone}
    >
      <PagePreview page={page} scale={pageScale} column={column}>
        {children}
      </PagePreview>
      {/* The same fade the callout's miniature has, so the page's crop does not
          change as it lands. */}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-3 bg-gradient-to-t from-background to-transparent" />
    </motion.div>
  );
}
