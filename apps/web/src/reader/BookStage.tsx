"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import {
  Highlight,
  type CreatePayload,
  type ReaderMark,
} from "@curio/ui/components/highlight/highlight";
import type { LocalAnnotation } from "@/local/db";
import { cn } from "@curio/ui/lib/utils";
import { Markdown } from "./Markdown";
import { appearanceStyle, type Appearance } from "./ReaderAppearance";
import type { Book } from "./use-book";

/**
 * A book's page.
 *
 * A book is turned, not scrolled, so the chapter is set into columns that fill
 * the page's height and one page is shown at a time — two columns on a wide
 * screen, one on a narrow one. The page is a transform, so turning one slides
 * the columns across by exactly a page.
 *
 * The number of pages is measured, not guessed: the columns are made as wide as
 * the page needs, and how far the content overflows them is how many pages there
 * are. A resize, a new face or a size change re-measures.
 */

/** The page's side margins, in pixels, by the reader's choice. */
const MARGINS: Record<Appearance["margin"], number> = {
  narrow: 20,
  medium: 48,
  wide: 88,
};

const GAP = 56;

export function BookStage({
  markdown,
  appearance,
  annotations,
  onCreate,
  onRecolor,
  onDelete,
  onShareQuote,
  readerMarks,
  onToggleReaderHighlights,
  book,
  onProgress,
}: {
  markdown: string;
  appearance: Appearance;
  annotations: LocalAnnotation[];
  onCreate: (payload: CreatePayload) => Promise<string | null>;
  onRecolor: (clientId: string, hue: number) => void;
  onDelete: (clientId: string) => void;
  onShareQuote: (payload: { quote: string; context: string }) => void;
  readerMarks: ReaderMark[];
  onToggleReaderHighlights?: () => void;
  book: Book;
  onProgress?: (percent: number) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [width, setWidth] = useState(0);

  const margin = MARGINS[appearance.margin] ?? MARGINS.medium;

  /** How many pages the chapter makes, at the current page and type. */
  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    const flow = containerRef.current;
    if (!viewport || !flow) return;
    const inner = viewport.clientWidth - margin * 2;
    if (inner <= 0) return;
    // A page that reads: two columns when there is room for two, and a single
    // column no wider than a comfortable line. The column is the page, so the
    // page turn moves by exactly one.
    const fontSize = Number.parseFloat(getComputedStyle(flow).fontSize) || 17;
    const twoUp = appearance.columns === "two" && inner >= fontSize * 34;
    const perPage = twoUp ? 2 : 1;
    const pageWidth = twoUp ? inner : Math.min(inner, fontSize * 38);
    const column = Math.floor((pageWidth - (perPage - 1) * GAP) / perPage);
    flow.style.width = `${pageWidth}px`;
    flow.style.columnWidth = `${column}px`;
    flow.style.columnGap = `${GAP}px`;
    flow.style.marginInline = twoUp ? "0" : "auto";
    const columns = Math.max(1, Math.round((flow.scrollWidth + GAP) / (column + GAP)));
    setWidth(pageWidth);
    setPages(Math.max(1, Math.ceil(columns / perPage)));
  }, [margin, appearance.columns]);

  // Measure after the chapter, the type, or the page size changes. The second
  // pass catches the reflow a web font causes once it arrives.
  useLayoutEffect(() => {
    measure();
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [measure, markdown, appearance.font, appearance.scale]);

  useLayoutEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => {
      if (live) measure();
    });
    return () => {
      live = false;
    };
  }, [measure]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [measure]);

  // A new chapter starts at its first page.
  useEffect(() => {
    setPage(0);
  }, [markdown]);

  const atLast = page >= pages - 1;
  const turn = useCallback(
    (delta: 1 | -1) => {
      if (delta === 1 && atLast) {
        book.next();
        return;
      }
      if (delta === -1 && page === 0) {
        book.previous();
        return;
      }
      setPage((current) => Math.min(Math.max(current + delta, 0), pages - 1));
    },
    [atLast, page, pages, book],
  );

  // How far through the whole book this page is, which is what the reader's
  // position stores.
  const chapter = book.current;
  const overall =
    chapter && book.total > 0
      ? Math.min(
          1,
          (chapter.startLine - 1 + ((page + 1) / pages) * (chapter.endLine - chapter.startLine + 1)) /
            book.total,
        )
      : 0;

  useEffect(() => {
    onProgress?.(Math.round(overall * 100));
  }, [overall, onProgress]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        turn(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        turn(-1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [turn]);

  const touch = useRef<{ x: number; y: number } | null>(null);

  return (
    <div className="book-page flex min-h-0 flex-1 flex-col" data-theme={appearance.theme}>
      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1"
        style={{ paddingInline: margin }}
        onTouchStart={(event) => {
          const t = event.touches[0];
          touch.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          const t = event.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
        }}
      >
        <div className="book-viewport h-full">
          <div
            ref={containerRef}
            className="book-flow reader-prose prose prose-neutral"
            data-book=""
            style={{
              ...appearanceStyle(appearance),
              transform: `translateX(-${page * (width + GAP)}px)`,
            }}
          >
            <div data-reader>
              <Markdown>{markdown}</Markdown>
            </div>
          </div>
        </div>

        {/* The page-turn arrows, at the page's edges, where a reader's hand
            already is when they are deciding to turn. */}
        {pages > 1 || book.index > 0 ? (
          <PageArrow side="left" disabled={page === 0 && book.index === 0} onClick={() => turn(-1)} />
        ) : null}
        {pages > 1 || book.index < book.count - 1 ? (
          <PageArrow
            side="right"
            disabled={atLast && book.index === book.count - 1}
            onClick={() => turn(1)}
          />
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-4 px-6 py-3">
        <input
          type="range"
          min={0}
          max={Math.max(pages - 1, 0)}
          value={page}
          onChange={(event) => setPage(Number(event.target.value))}
          aria-label="Page"
          className="book-slider h-1 flex-1 cursor-pointer appearance-none rounded-full bg-border"
        />
        <span className="shrink-0 type-caption tabular-nums text-faint-foreground">
          Page {page + 1} of {pages} · {Math.round(overall * 100)}%
        </span>
      </div>

      <Highlight
        key={`${book.index}:${appearance.font}:${appearance.scale}:${appearance.columns}:${appearance.margin}`}
        containerRef={containerRef}
        editable
        initialMarks={annotations.map((mark, index) => ({
          id: index + 1,
          rowId: mark.clientId,
          quote: mark.quote,
          occurrence: mark.occurrence,
          hue: mark.hue,
        }))}
        onCreate={onCreate}
        onRecolor={onRecolor}
        onDelete={onDelete}
        onShareQuote={onShareQuote}
        readerMarks={readerMarks}
        onToggleReaderMarks={onToggleReaderHighlights}
      />
    </div>
  );
}

/** One page-turn arrow, floating at the page's edge. */
function PageArrow({
  side,
  disabled,
  onClick,
}: {
  side: "left" | "right";
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = side === "left" ? CaretLeft : CaretRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={side === "left" ? "Previous page" : "Next page"}
      className={cn(
        "absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border/70 bg-background/70 text-muted-foreground backdrop-blur transition-opacity hover:text-foreground disabled:opacity-0 sm:flex",
        side === "left" ? "left-2" : "right-2",
      )}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}
