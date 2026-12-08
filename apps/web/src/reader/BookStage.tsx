"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { motion } from "motion/react";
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

/**
 * How much a page shrinks when the chrome is revealed. The page keeps its text
 * size, so the scale is what fits three pages on the screen: the one you are on
 * and a real strip of the ones either side, not two slivers.
 */
const FILMSTRIP_SCALE = 0.6;

/** The canvas between two pages in the filmstrip, in page pixels. */
const PAGE_GAP = 12;

/** The top chrome's own height, below the safe area: `header-bar` is 3rem. */
const TOP_OVERLAY = 48;

/** The page's side margins, as a share of the page's own width. */
const MARGINS: Record<Appearance["margin"], number> = {
  narrow: 0.05,
  medium: 0.1,
  wide: 0.15,
};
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
  mobile = false,
  chrome = false,
  onToggleChrome,
  onChapterChange,
  seekRef,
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
  /** A phone: the page fills the screen and its chrome rides over it. */
  mobile?: boolean;
  /** Whether that chrome is on screen. */
  chrome?: boolean;
  onToggleChrome?: () => void;
  /** Reports the chapter the page is in, for the phone's chrome. */
  onChapterChange?: (index: number) => void;
  /** Filled with the way to open a chapter from outside the page. */
  seekRef?: MutableRefObject<((index: number) => void) | null>;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [width, setWidth] = useState(0);
  const [gap, setGap] = useState(56);
  const [pad, setPad] = useState(0);
  const [inset, setInset] = useState(0);
  const [starts, setStarts] = useState<number[]>([]);
  const [contentsOpen, setContentsOpen] = useState(false);
  // Where the reader was when the filmstrip opened. The pages either side are for
  // browsing; this is the page you were actually on, and the way back to it.
  const [filmAnchor, setFilmAnchor] = useState(0);
  // The phone footer's height, so the filmstrip can centre the page in the room
  // between the bars rather than in the whole screen.
  const [footerHeight, setFooterHeight] = useState(0);
  const footerRef = useRef<HTMLDivElement>(null);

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
    // A page that reads like a book: the margin is a share of the page, so a wide
    // screen gets wide margins rather than a column stretched to the glass; two
    // columns when there is room for two; and a single column no wider than a
    // comfortable line. The column is the page, so a turn moves by exactly one.
    const panel = viewport.clientWidth;
    // A phone has less width to spare, so the margin is capped: a reading column
    // with an inch of air on each side at 390px is a column with a thumb's width
    // taken out of it. The setting still moves below the cap.
    const share =
      viewport.clientWidth < 768
        ? Math.min(MARGINS[appearance.margin] ?? MARGINS.medium, 0.06)
        : (MARGINS[appearance.margin] ?? MARGINS.medium);
    const margin = Math.round(panel * share);
    const inner = panel - margin * 2;
    if (inner <= 0) return;
    const fontSize = Number.parseFloat(getComputedStyle(flow).fontSize) || 17;
    const twoUp = appearance.columns === "two" && inner >= fontSize * 34;
    const perPage = twoUp ? 2 : 1;
    const pageWidth = twoUp ? inner : Math.min(inner, fontSize * 34);
    // On a phone the page is a card, not the screen: the paper runs past the
    // text column on both sides, so the type never touches the page's edge. The
    // gutter then has to hold both insets plus the canvas between two pages, or
    // the cards would overlap.
    const pageInset = viewport.clientWidth < 768 ? margin : 0;
    const gutter =
      pageInset > 0 ? pageInset * 2 + PAGE_GAP : Math.round(pageWidth * 0.07);
    const column = Math.floor((pageWidth - (perPage - 1) * gutter) / perPage);
    flow.style.width = `${pageWidth}px`;
    flow.style.columnWidth = `${column}px`;
    flow.style.columnGap = `${gutter}px`;

    const columns = Math.max(1, Math.round((flow.scrollWidth + gutter) / (column + gutter)));
    setPad(margin);
    setInset(pageInset);
    setWidth(pageWidth);
    setGap(gutter);
    setPages(Math.max(1, Math.ceil(columns / perPage)));

    // Where each chapter starts: the column its heading lands in.
    const headings = [...flow.querySelectorAll("h1")];
    const pageOf = (element: Element) =>
      Math.floor(Math.round(element.getBoundingClientRect().left - flow.getBoundingClientRect().left +
        flow.scrollLeft) / (column + gutter) / perPage);
    setStarts(headings.map(pageOf));
  }, [appearance.columns, appearance.margin]);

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

  // The footer's height is what the filmstrip steps the page down by, and it is
  // not known until it lays out.
  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;
    const observer = new ResizeObserver(() => setFooterHeight(footer.offsetHeight));
    observer.observe(footer);
    setFooterHeight(footer.offsetHeight);
    return () => observer.disconnect();
  }, [mobile]);

  const turn = useCallback(
    (delta: 1 | -1) => setPage((current) => Math.min(Math.max(current + delta, 0), pages - 1)),
    [pages],
  );

  // A pan that turned the page must not also read as a tap when the finger
  // lifts; the click arrives after the pan ends.
  const lastPan = useRef(0);

  /*
   * Turning the page.
   *
   * The book is placed with a transform, not a scroll: `tx` is the translate and
   * `scale` the filmstrip zoom. The origin is fixed at the flow's top-left, and
   * the page's centre is folded into `tx`, so there is no per-page origin for the
   * filmstrip to jump between — the page settles where the finger left it instead
   * of sliding in from a corner, and a scrub does not shift under a changing
   * origin.
   *
   * React state changes once, on release. The drag writes the refs and repaints.
   */
  const tx = useRef(0);
  const ty = useRef(0);
  const scale = useRef(1);
  const dragX = useRef(0);
  const dragActive = useRef(false);
  const animation = useRef<number | null>(null);
  // A turn that came from a drag settles itself on release, so the sync effect
  // must stand down for that one commit.
  const settling = useRef(false);
  // `paint` runs outside a render, so what it reads lives in refs.
  const boxWidth = useRef(0);
  boxWidth.current = width;
  const step = useRef(0);
  step.current = width + gap;
  const currentPage = useRef(0);
  currentPage.current = page;

  /** The translate that centres page `p` at scale `s`. */
  const centre = useCallback((p: number, s: number) => {
    const half = boxWidth.current / 2;
    return half - s * (p * step.current + half);
  }, []);

  const cancelAnimation = useCallback(() => {
    if (animation.current != null) {
      cancelAnimationFrame(animation.current);
      animation.current = null;
    }
  }, []);

  const paint = useCallback(() => {
    const flow = containerRef.current;
    if (!flow) return;
    flow.style.transform = `translate3d(${tx.current}px, ${ty.current}px, 0) scale(${scale.current})`;
  }, []);

  const glide = useCallback(
    (toX: number, toY: number, toScale: number, duration: number) => {
      cancelAnimation();
      const fromX = tx.current;
      const fromY = ty.current;
      const fromScale = scale.current;
      const still =
        Math.abs(toX - fromX) < 0.5 &&
        Math.abs(toY - fromY) < 0.5 &&
        Math.abs(toScale - fromScale) < 0.001;
      if (duration <= 0 || still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        tx.current = toX;
        ty.current = toY;
        scale.current = toScale;
        paint();
        return;
      }
      // Decelerating, not linear: the page keeps the speed of the throw and comes
      // to rest, the way a platform scroll does.
      const started = performance.now();
      const ease = (t: number) => 1 - (1 - t) ** 3;
      const tick = (now: number) => {
        const t = Math.min(1, (now - started) / duration);
        const e = ease(t);
        tx.current = fromX + (toX - fromX) * e;
        ty.current = fromY + (toY - fromY) * e;
        scale.current = fromScale + (toScale - fromScale) * e;
        paint();
        animation.current = t < 1 ? requestAnimationFrame(tick) : null;
      };
      animation.current = requestAnimationFrame(tick);
    },
    [cancelAnimation, paint],
  );

  const scaleTarget = mobile && chrome ? FILMSTRIP_SCALE : 1;
  // The page is centred in the room between the two bars, not in the whole
  // screen: the top bar is 3rem and the footer is its own height, so the page
  // steps down by half the difference. Without this the bottom of the page sits
  // under the footer on a notched phone.
  const filmShift = mobile && footerHeight > 0 ? (TOP_OVERLAY - footerHeight) / 2 : 0;

  // The page moves at once: the most repeated action in a book should not make
  // the reader wait. A drag settles itself on release, so this stands down for
  // that commit.
  useLayoutEffect(() => {
    if (settling.current) {
      settling.current = false;
      return;
    }
    glide(centre(page, scale.current), ty.current, scale.current, 0);
  }, [page, width, gap, glide, centre]);

  // The filmstrip opens and closes in place: the scale and the step down change
  // together, so the page settles between the bars rather than into one.
  useLayoutEffect(() => {
    glide(
      centre(currentPage.current, scaleTarget),
      scaleTarget === 1 ? 0 : filmShift,
      scaleTarget,
      220,
    );
  }, [scaleTarget, filmShift, glide, centre]);

  // The page the reader was on when the filmstrip opened. Only on the open, not
  // on every page while it is open.
  useEffect(() => {
    if (mobile && chrome) setFilmAnchor(currentPage.current);
  }, [chrome, mobile]);

  function backToAnchor() {
    // The state has to move as well as the page, or the footer and the scrubber
    // would still name the page we just left. `settling` lets the glide own the
    // motion instead of the sync effect snapping there.
    settling.current = true;
    setPage(filmAnchor);
    glide(centre(filmAnchor, scale.current), ty.current, scale.current, 260);
  }

  function beginDrag() {
    if (!mobile) return;
    cancelAnimation();
    dragX.current = tx.current;
    dragActive.current = true;
  }

  function moveDrag(offsetX: number) {
    if (!mobile || !dragActive.current) return;
    // A selection drag is not a page drag. Once the reader is selecting text the
    // page stops and leaves the gesture to the selection.
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    const s = scale.current;
    const first = centre(0, s);
    const last = centre(pages - 1, s);
    // `first` is the largest translate, `last` the smallest; the ends pull
    // against a rubber band so the edge says "no more" without a hard stop.
    let next = dragX.current + offsetX;
    if (next > first) next = first + (next - first) * 0.35;
    else if (next < last) next = last + (next - last) * 0.35;
    tx.current = next;
    paint();
  }

  function endDrag(offsetX: number, velocityX: number) {
    if (!mobile || !dragActive.current) return;
    dragActive.current = false;
    // A drag is not a tap; the click that follows must not toggle the chrome.
    lastPan.current = Date.now();
    const selection = window.getSelection();
    // A drag that was selecting text settles back to the page it started on.
    if (selection && !selection.isCollapsed) {
      glide(centre(page, scale.current), ty.current, scale.current, 200);
      return;
    }
    const fast = Math.abs(velocityX) > 420;
    const far = Math.abs(offsetX) > step.current * 0.3;
    let target = page;
    if (fast || far) {
      target = offsetX < 0 ? Math.min(page + 1, pages - 1) : Math.max(page - 1, 0);
    }
    if (target === page) {
      glide(centre(page, scale.current), ty.current, scale.current, 220);
    } else {
      settling.current = true;
      setPage(target);
      glide(centre(target, scale.current), ty.current, scale.current, 260);
    }
  }

  /**
   * A tap on the page on a phone, in three zones: the edges turn the page, the
   * middle brings the chrome. That is the native reader gesture — you never have
   * to reach for a small control to move forward.
   */
  function onSurfaceTap(event: React.MouseEvent) {
    if (!mobile || !onToggleChrome) return;
    if (Date.now() - lastPan.current < 350) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, input, textarea, select, [contenteditable='true'], [data-hl]")) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (event.clientX - rect.left) / rect.width;
    if (x < 0.32) turn(-1);
    else if (x > 0.68) turn(1);
    else onToggleChrome();
  }

  // The phone's contents opens a chapter through this, so the sheet does not
  // need the page state it is asking the page to move.
  useEffect(() => {
    if (!seekRef) return;
    seekRef.current = (index: number) => setPage(starts[index] ?? 0);
    return () => {
      seekRef.current = null;
    };
  }, [seekRef, starts]);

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



  // In focus mode even the page-turn arrows are off the page, and the edge they
  // live on is what brings one back. Reach for the left and the left arrow is
  // there; reach for the right and it is the right one.
  const [edge, setEdge] = useState<"left" | "right" | null>(null);
  useEffect(() => {
    if (!focus) {
      setEdge(null);
      return;
    }
    const onMove = (event: MouseEvent) => {
      const near = 96;
      if (event.clientX <= near) setEdge("left");
      else if (event.clientX >= window.innerWidth - near) setEdge("right");
      else setEdge(null);
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [focus]);

  // Which chapter the page is in: the last one that begins at or before it.
  const chapter = useMemo(() => {
    let at = 0;
    for (let i = 0; i < starts.length; i++) if (starts[i]! <= page) at = i;
    return at;
  }, [starts, page]);

  // The chapter the page landed in, told to the phone's chrome.
  useEffect(() => {
    onChapterChange?.(chapter);
  }, [chapter, onChapterChange]);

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
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* The desktop's title bar. On a phone the book's name is in the chrome
          that slides over the page, and the page is just the page. */}
      {mobile ? null : (
      <header className="relative flex shrink-0 items-center justify-end gap-3 border-b border-border/60 px-4 py-2 sm:justify-center sm:px-16 sm:py-3">
        {/* The book's title, set on the page the way a book sets one. On a desk
            the app's own header has no title, so this is it. On a phone that
            header already says the book's name; repeating it, or putting the
            chapter here in the same dress, is one title too many and does not
            fit in the width a phone has. So the phone gets the control only. */}
        <h1 className="hidden min-w-0 truncate text-[15px] font-medium uppercase tracking-[0.12em] text-foreground sm:block">
          {doc.title || doc.externalId}
        </h1>
        {/* The title stays on the page even in focus mode, the way a book's does;
            only the control beside it is chrome, and chrome hides. */}
        <div
          className={cn(
            "flex shrink-0 items-center gap-1 transition-opacity duration-150 sm:absolute sm:right-3 sm:top-1/2 sm:-translate-y-1/2",
            focus && !peek && "pointer-events-none opacity-0",
          )}
        >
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
      )}

      {/* The page is the themed surface: its paper, its canvas, its filmstrip
          stripes. The chrome above and below is the app's, so it never wears the
          book's colour. */}
      <motion.div
        ref={viewportRef}
        className="book-page relative min-h-0 flex-1"
        data-theme={appearance.theme === "system" ? undefined : appearance.theme}
        data-filmstrip={mobile && chrome ? "" : undefined}
        // The page is paper under the finger: the pan moves it 1:1, and the
        // release settles it to the page it was headed for. `pan-y` leaves the
        // vertical scroll to the browser and keeps the sideways drag for the
        // page, so one gesture never means both. The margin lives on the flow,
        // not here: this box has to reach the screen's edge for the pages
        // either side to bleed past it in the filmstrip.
        style={{ touchAction: "pan-y" }}
        onClick={onSurfaceTap}
        onPanStart={() => beginDrag()}
        onPan={(_event, info) => moveDrag(info.offset.x)}
        onPanEnd={(_event, info) => endDrag(info.offset.x, info.velocity.x)}
      >
        <div ref={scrollRef} className="book-viewport h-full">
          <div
            ref={containerRef}
            className="book-flow reader-prose prose prose-neutral"
            data-book=""
            // The placement (translate and scale) is written by `paint`, not by
            // React, so a drag repaints without a render. The stripe variables
            // let the filmstrip paint a page behind every column.
            style={
              {
                ...appearanceStyle(appearance),
                willChange: "transform",
                "--page-column": `${width + inset * 2}px`,
                "--page-step": `${width + gap}px`,
                "--strip-width": `${pages * (width + gap)}px`,
                "--page-inset": `${inset}px`,
                marginInline: pad,
              } as React.CSSProperties
            }
          >
            <div data-reader>{content}</div>
          </div>
        </div>

        <PageArrow
          side="left"
          disabled={page === 0}
          hidden={focus && edge !== "left"}
          onClick={() => turn(-1)}
        />
        <PageArrow
          side="right"
          disabled={page >= pages - 1}
          hidden={focus && edge !== "right"}
          onClick={() => turn(1)}
        />

        {/* Browsing the pages either side is not a move. Once the reader has
            scrubbed away from where they were, this puts the page back — the way
            Kindle's "Back to" page is a little page you can press. It is set in
            the book's own paper, so it belongs to the book rather than to the
            chrome. */}
        {chrome && page !== filmAnchor ? (
          <button
            type="button"
            onClick={backToAnchor}
            aria-label={`Back to page ${filmAnchor + 1}`}
            className="absolute bottom-[calc(env(safe-area-inset-bottom,0px)+7.75rem)] left-3 z-30 flex h-[112px] w-[82px] flex-col items-center justify-center gap-1 overflow-hidden rounded-[3px] border border-border bg-background text-center shadow-float"
          >
            <span className="type-label tracking-[0.14em]">Back to</span>
            <span className="font-reading text-[30px] leading-none tabular-nums text-foreground">
              {filmAnchor + 1}
            </span>
          </button>
        ) : null}
      </motion.div>

      {mobile ? (
        <div
          ref={footerRef}
          className={cn(
            "absolute inset-x-0 bottom-0 z-30 border-t border-border/60 bg-background/95 backdrop-blur transition-[transform,opacity] duration-200 ease-out",
            chrome ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0",
          )}
        >
          <div className="px-6 pt-3">
            <p className="truncate text-center text-[12.5px] leading-tight text-muted-foreground">
              {current?.title || doc.title || doc.externalId}
            </p>
            <p className="mt-[3px] text-center text-[13.5px] leading-tight tabular-nums text-foreground">
              Page {page + 1} of {pages}
              <span className="px-1.5 text-faint-foreground">·</span>
              {percent}%
            </p>
          </div>
          <div className="relative px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.875rem)] pt-3.5">
            <input
              type="range"
              min={0}
              max={Math.max(pages - 1, 0)}
              value={page}
              onChange={(event) => setPage(Number(event.target.value))}
              aria-label="Page"
              className="book-slider h-1 w-full cursor-pointer appearance-none rounded-full bg-border"
            />
            {/* One tick per chapter, so the scrubber shows where the chapters
                are, not just how far the page is. */}
            <span aria-hidden className="pointer-events-none absolute inset-x-4 top-3.5 h-1">
              {starts.map((start, index) => (
                <span
                  key={`${start}-${index}`}
                  className="absolute top-1/2 h-[3px] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/25"
                  style={{ left: `${pages > 1 ? (start / (pages - 1)) * 100 : 0}%` }}
                />
              ))}
            </span>
          </div>
        </div>
      ) : (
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
      )}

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
  hidden = false,
  onClick,
}: {
  side: "left" | "right";
  disabled: boolean;
  hidden?: boolean;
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
        hidden && "pointer-events-none opacity-0",
      )}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}
