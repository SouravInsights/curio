"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CaretLeft, CaretRight, ListBullets } from "@phosphor-icons/react";
import {
  Highlight,
  type CreatePayload,
  type ReaderMark,
} from "@curio/ui/components/highlight/highlight";
import { Button } from "@curio/ui/components/button";
import { Sheet, SheetContent, SheetTrigger } from "@curio/ui/components/ui/sheet";
import { sliceLines } from "@curio/core/platform/text";
import type { ReaderDoc } from "@/local/items";
import type { BookSection } from "@/data/api";
import { cn } from "@curio/ui/lib/utils";
import { Markdown } from "./Markdown";
import { BookContents } from "./BookContents";
import { appearanceStyle, type Appearance } from "./ReaderAppearance";

/**
 * A book's pages.
 *
 * A book is turned, not scrolled, so the **whole book** is set into columns that
 * fill the page's height and one page shows at a time — two columns on a wide
 * screen, one on a narrow one. Because the whole book is one flow, the page
 * number is the book's, not the chapter's: "Page 4 of 293".
 *
 * A chapter begins at the top of a column, so a chapter starts fresh. Where each
 * one begins is measured from its heading, which is also how the header knows
 * which chapter a page is in.
 */

/** The page's side margins, in pixels, by the reader's choice. */
const MARGINS: Record<Appearance["margin"], number> = {
  narrow: 20,
  medium: 48,
  wide: 88,
};

const GAP = 56;
const WORDS_PER_MINUTE = 220;

export function BookStage({
  doc,
  sections,
  markdown,
  appearance,
  annotations,
  onCreate,
  onRecolor,
  onDelete,
  onShareQuote,
  readerMarks,
  onToggleReaderHighlights,
  onProgress,
  focus = false,
  peek = false,
}: {
  doc: ReaderDoc;
  sections: BookSection[];
  /** The book's whole text; the chapters are slices of it. */
  markdown: string;
  appearance: Appearance;
  annotations: Parameters<typeof Highlight>[0]["initialMarks"];
  onCreate: (payload: CreatePayload) => Promise<string | null>;
  onRecolor: (clientId: string, hue: number) => void;
  onDelete: (clientId: string) => void;
  onShareQuote: (payload: { quote: string; context: string }) => void;
  readerMarks: ReaderMark[];
  onToggleReaderHighlights?: () => void;
  onProgress?: (percent: number) => void;
  /** Focus mode: the page's own header hides with the rest of the chrome. */
  focus?: boolean;
  /** The pointer is at the top, asking for the chrome back. */
  peek?: boolean;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [width, setWidth] = useState(0);
  const [starts, setStarts] = useState<number[]>([]);
  const [contentsOpen, setContentsOpen] = useState(false);

  const margin = MARGINS[appearance.margin] ?? MARGINS.medium;

  // The kept chapters, one after another: the book as it is read.
  const text = useMemo(
    () => sections.map((section) => sliceLines(markdown, section.startLine, section.endLine)).join("\n\n"),
    [sections, markdown],
  );

  // The book is rendered once and then kept. `react-markdown` parses the whole
  // book on every render it is given, and a book is tens of thousands of words;
  // a page turn or a sidebar drag must not pay for parsing it again. Holding the
  // same element lets React leave that whole subtree alone.
  const content = useMemo(() => <Markdown>{text}</Markdown>, [text]);

  /** How many pages the book makes, and where each chapter begins. */
  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    const flow = containerRef.current;
    if (!viewport || !flow) return;
    const inner = viewport.clientWidth - margin * 2;
    if (inner <= 0) return;
    const fontSize = Number.parseFloat(getComputedStyle(flow).fontSize) || 17;
    const twoUp = appearance.columns === "two" && inner >= fontSize * 34;
    const perPage = twoUp ? 2 : 1;
    const pageWidth = twoUp ? inner : Math.min(inner, fontSize * 38);
    const column = Math.floor((pageWidth - (perPage - 1) * GAP) / perPage);
    flow.style.width = `${pageWidth}px`;
    flow.style.columnWidth = `${column}px`;
    flow.style.columnGap = `${GAP}px`;

    const columns = Math.max(1, Math.round((flow.scrollWidth + GAP) / (column + GAP)));
    setWidth(pageWidth);
    setPages(Math.max(1, Math.ceil(columns / perPage)));

    // Where each chapter starts: the column its heading lands in.
    const headings = [...flow.querySelectorAll("h1")];
    const pageOf = (element: Element) =>
      Math.floor(Math.round(element.getBoundingClientRect().left - flow.getBoundingClientRect().left +
        flow.scrollLeft) / (column + GAP) / perPage);
    setStarts(headings.map(pageOf));
  }, [margin, appearance.columns]);

  useLayoutEffect(() => {
    measure();
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [measure, text, appearance.font, appearance.scale]);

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
    let settle: ReturnType<typeof setTimeout> | null = null;
    const observer = new ResizeObserver(() => {
      // A drag of the sidebar fires this on every frame. The panel slides over
      // 260ms, so wait past it: re-laying the book out mid-slide is the reader's
      // text jumping while the sidebar moves. The width settles, then the page
      // is measured once.
      if (settle) clearTimeout(settle);
      settle = setTimeout(() => measure(), 340);
    });
    observer.observe(viewport);
    return () => {
      if (settle) clearTimeout(settle);
      observer.disconnect();
    };
  }, [measure]);

  const turn = useCallback(
    (delta: 1 | -1) => setPage((current) => Math.min(Math.max(current + delta, 0), pages - 1)),
    [pages],
  );

  // The page is a scroll position, not a transform of the whole book. Moving a
  // page with `scrollTo` lets the browser composite only what is on screen;
  // transforming a flow eighty pages wide repaints all of it on every frame.
  useEffect(() => {
    scrollRef.current?.scrollTo({ left: page * (width + GAP), behavior: "smooth" });
  }, [page, width]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if (event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault();
        turn(1);
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        turn(-1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [turn]);

  const touch = useRef<{ x: number; y: number } | null>(null);

  // Which chapter the page is in: the last one that begins at or before it.
  const chapter = useMemo(() => {
    let at = 0;
    for (let i = 0; i < starts.length; i++) if (starts[i]! <= page) at = i;
    return at;
  }, [starts, page]);

  const current = sections[chapter];
  const minutes = current?.wordCount ? Math.max(1, Math.round(current.wordCount / WORDS_PER_MINUTE)) : null;
  const percent = pages > 1 ? Math.round((page / (pages - 1)) * 100) : 100;

  // Time left, the two numbers Kindle puts either side of the page count: how
  // much of this chapter is left, and how much of the book.
  const totalWords = useMemo(
    () => sections.reduce((sum, section) => sum + (section.wordCount || 0), 0),
    [sections],
  );
  const chapterStart = starts[chapter] ?? 0;
  const chapterPages = Math.max(1, (starts[chapter + 1] ?? pages) - chapterStart);
  const chapterFrac = Math.min(1, Math.max(0, (page - chapterStart + 1) / chapterPages));
  const chapterLeft = minutes != null ? Math.max(0, Math.round(minutes * (1 - chapterFrac))) : null;
  const bookLeft =
    totalWords > 0
      ? Math.max(0, Math.round((totalWords / WORDS_PER_MINUTE) * (1 - (page + 1) / pages)))
      : null;

  useEffect(() => {
    onProgress?.(percent);
  }, [percent, onProgress]);

  return (
    <div
      className="book-page flex min-h-0 flex-1 flex-col"
      data-theme={appearance.theme === "system" ? undefined : appearance.theme}
    >
      <header
        className={cn(
          "relative flex shrink-0 items-center justify-center border-b border-border/60 px-16 py-3",
          focus && "transition-all duration-150",
          focus && !peek && "pointer-events-none -translate-y-full opacity-0",
        )}
      >
        <h1 className="type-caption min-w-0 truncate uppercase tracking-[0.08em] text-muted-foreground">
          {doc.title || doc.externalId}
        </h1>
        <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1">
          <Sheet open={contentsOpen} onOpenChange={setContentsOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="sm" className="shrink-0 gap-1.5 type-caption">
              <ListBullets className="h-4 w-4" />
              Contents
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="flex w-[min(22rem,88vw)] flex-col gap-0 p-0 sm:max-w-[22rem]"
          >
            <header className="flex shrink-0 flex-col gap-0.5 border-b border-border px-5 py-4 pr-12">
              <p className="type-heading min-w-0 truncate">{doc.title || doc.externalId}</p>
              <p className="type-caption text-faint-foreground">
                Chapter {chapter + 1} of {sections.length}
              </p>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <BookContents
                sections={sections}
                current={chapter}
                onPick={(index) => {
                  setPage(starts[index] ?? 0);
                  setContentsOpen(false);
                }}
              />
            </div>
          </SheetContent>
          </Sheet>
        </div>
      </header>

      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1"
        style={{ paddingInline: margin }}
        onTouchStart={(event) => {
          const t = event.touches[0];
          touch.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const from = touch.current;
          touch.current = null;
          const t = event.changedTouches[0];
          if (!from || !t) return;
          const dx = t.clientX - from.x;
          const dy = t.clientY - from.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
        }}
      >
        <div ref={scrollRef} className="book-viewport h-full">
          <div
            ref={containerRef}
            className="book-flow reader-prose prose prose-neutral"
            data-book=""
            style={appearanceStyle(appearance)}
          >
            <div data-reader>{content}</div>
          </div>
        </div>

        <PageArrow side="left" disabled={page === 0} onClick={() => turn(-1)} />
        <PageArrow side="right" disabled={page >= pages - 1} onClick={() => turn(1)} />
      </div>

      <div className="flex shrink-0 items-center gap-4 px-6 py-3">
        <span className="hidden shrink-0 type-caption tabular-nums text-faint-foreground sm:block">
          {chapterLeft != null ? `${timeLeft(chapterLeft)} left in chapter` : ""}
        </span>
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
          Page {page + 1} of {pages} · {percent}%
        </span>
        <span className="hidden shrink-0 type-caption tabular-nums text-faint-foreground sm:block">
          {bookLeft != null ? `${timeLeft(bookLeft)} left in book` : ""}
        </span>
      </div>

      <Highlight
        key={`${appearance.font}:${appearance.scale}:${appearance.columns}:${appearance.margin}`}
        containerRef={containerRef}
        editable
        initialMarks={annotations}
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

/** "28 mins" or "1 hrs 28 mins". */
function timeLeft(minutes: number): string {
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hrs ${minutes % 60} mins` : `${minutes} mins`;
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
