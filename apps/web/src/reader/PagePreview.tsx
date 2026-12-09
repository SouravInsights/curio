import type { CSSProperties, ReactNode } from "react";
import { appearanceStyle, type Appearance } from "./ReaderAppearance";

/** Everything needed to redraw one page of the book at another size. */
export interface PageGeometry {
  appearance: Appearance;
  /** The text column's width, in page pixels. */
  width: number;
  /** The canvas between two columns, in page pixels. */
  gap: number;
  /** How far the paper runs past the text column, in page pixels. */
  inset: number;
  /** The flow's laid-out height, in page pixels. */
  flowHeight: number;
}

export interface PagePreviewProps {
  page: PageGeometry;
  /** How much the page is scaled down. */
  scale: number;
  /** Which column of the flow to show. */
  column: number;
  children: ReactNode;
}

/**
 * One page of the book, drawn at a smaller size.
 *
 * The chapter is set into its own flow at the real column width and height,
 * then scaled and shifted so `column` is the one shown. The back-to callout and
 * the page returning into it both draw the page with this, so the miniature and
 * the page it stands for cannot drift apart.
 */
export function PagePreview({ page, scale, column, children }: PagePreviewProps) {
  const step = page.width + page.gap;
  return (
    <div
      className="book-flow reader-prose prose prose-neutral"
      data-book=""
      style={
        {
          ...appearanceStyle(page.appearance),
          width: `${page.width}px`,
          columnWidth: `${page.width}px`,
          columnGap: `${page.gap}px`,
          height: `${page.flowHeight}px`,
          marginInline: 0,
          position: "relative",
          transformOrigin: "0 0",
          transform: `translate3d(${-(column * step - page.inset) * scale}px, 0, 0) scale(${scale})`,
          pointerEvents: "none",
        } as CSSProperties
      }
    >
      <div data-reader>{children}</div>
    </div>
  );
}
