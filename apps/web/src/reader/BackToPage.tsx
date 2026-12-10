import { memo } from "react";
import type { ReactNode, Ref } from "react";
import { cn } from "@curio/ui/lib/utils";
import { PagePreview, type PageGeometry } from "./PagePreview";

/**
 * The return card. Small enough to stay out of the reading, wide enough that
 * the page inside is a page and not a stamp. A third of the page holds its
 * proportion from a small phone to a large one.
 */
const WIDTH_RATIO = 0.24;
const WIDTH_MIN = 84;
const WIDTH_MAX = 104;
/** The card is a page on an ink matte: the frame is the book's own ink, drawn
 *  the width of a page's edge, not the system's hairline border. */
const FRAME = 3;
/** The crop is a page's proportion, not a full column. */
const CROP_RATIO = 0.95;

/**
 * What the miniature is doing:
 * - "shown": the page is in the thumbnail. Coming from "hidden" it fades in.
 * - "hidden": the page is in flight toward the thumbnail, so the slot is empty.
 *   This applies at once, with no fade, so the page is never seen in two places.
 * - "leaving": the page is growing out of the thumbnail, so the slot fades away.
 */
export type ThumbState = "shown" | "hidden" | "leaving";

export interface BackToPageProps {
  page: PageGeometry;
  /** Which column of the flow the anchor page sits in. */
  column: number;
  /** The anchor page's number, one-based. */
  pageNumber: number;
  /** Whether the anchor page lies ahead of the page in view. Fixes the side. */
  ahead: boolean;
  /** Whether the callout is up. It stays mounted either way. */
  shown: boolean;
  /** Distance from the viewport's bottom edge, in pixels. */
  bottom: number;
  children: ReactNode;
  thumbRef?: Ref<HTMLDivElement>;
  thumbState?: ThumbState;
  onClick: () => void;
}

/**
 * The page inside the miniature. Held apart so that a callout coming and going
 * never re-renders it: the chapter inside is the expensive part.
 */
const Miniature = memo(function Miniature({
  page,
  scale,
  column,
  children,
}: {
  page: PageGeometry;
  scale: number;
  column: number;
  children: ReactNode;
}) {
  return (
    <PagePreview page={page} scale={scale} column={column}>
      {children}
    </PagePreview>
  );
});

/**
 * The way back to the page the filmstrip opened on.
 *
 * A small framed page, its number, and a pointer toward the side it lies on, so
 * the direction is read before the words. The miniature is the anchor page
 * cropped to a page's proportion: enough to know it at a glance, not a second
 * reading column, and never the page you are on — so it carries no reading ring.
 *
 * One of these sits on each side and stays mounted while the filmstrip is open;
 * a side flip is one fading out and the other fading in, not a remount.
 */
export const BackToPage = memo(function BackToPage({
  page,
  column,
  pageNumber,
  ahead,
  shown,
  bottom,
  children,
  thumbRef,
  thumbState = "shown",
  onClick,
}: BackToPageProps) {
  const cardWidth = page.width + page.inset * 2;
  const width = Math.round(Math.min(Math.max(cardWidth * WIDTH_RATIO, WIDTH_MIN), WIDTH_MAX));
  const paper = width - FRAME * 2;
  const scale = cardWidth > 0 ? paper / cardWidth : 0;
  const height = Math.round(paper * CROP_RATIO);
  const reduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <div
      aria-hidden={!shown}
      style={{
        width,
        ...(ahead ? { right: "0.75rem" } : { left: "0.75rem" }),
        bottom: `calc(${bottom}px + 0.75rem)`,
      }}
      className={cn(
        "absolute z-30 select-none rounded-[5px] bg-foreground p-[3px] shadow-float",
        shown ? "opacity-100" : "pointer-events-none opacity-0",
        !reduced && "transition-opacity duration-150 ease-out",
      )}
    >
      {/* The pointer is the matte continuing past the card. It is drawn before
          the paper, so the page covers its inner half and only the tip shows. */}
      <span
        aria-hidden
        className={cn(
          "absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rotate-45 bg-foreground",
          ahead ? "-right-[5px]" : "-left-[5px]",
        )}
      />
      <div className="relative overflow-hidden rounded-[2px] bg-background">
        {/* The box always lays out, so a flight has a target to measure. Only the
            page inside it comes and goes, and it stays mounted. */}
        <div ref={thumbRef} aria-hidden className="relative overflow-hidden" style={{ height }}>
          <div
            className={cn(
              "h-full w-full",
              thumbState === "hidden" && "opacity-0",
              thumbState === "shown" && "opacity-100 transition-opacity duration-200 ease-out",
              thumbState === "leaving" && "opacity-0 transition-opacity duration-150 ease-out",
            )}
          >
            {scale > 0 ? (
              <Miniature page={page} scale={scale} column={column}>
                {children}
              </Miniature>
            ) : null}
            {/* The page is cropped by the card's edge, so the last line fades into
                the paper rather than being cut through its letters. */}
            <span className="pointer-events-none absolute inset-x-0 bottom-0 h-3 bg-gradient-to-t from-background to-transparent" />
          </div>
        </div>
        <div className="border-t border-foreground/10 px-2 py-1.5 text-center font-sans">
          <span className="block text-xs leading-none text-muted-foreground">Back to</span>
          <span className="mt-0.5 block text-lg font-semibold leading-none tabular-nums text-foreground">
            {pageNumber}
          </span>
        </div>
      </div>
      {/* The miniature is block content, which cannot sit in a button, so the
          button is a transparent layer over the whole card. */}
      <button
        type="button"
        onClick={onClick}
        tabIndex={shown ? 0 : -1}
        aria-label={`Back to page ${pageNumber}`}
        className="absolute inset-0 z-10 cursor-pointer touch-manipulation rounded-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
      />
    </div>
  );
});