"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject, Ref } from "react";
import { animate, motion } from "motion/react";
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
import { FilmstripGuide, type GuideHandle } from "./FilmstripGuide";
import type { Rect } from "./PageFlight";
import type { PageGeometry } from "./PagePreview";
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

/**
 * How far a throw carries. A release at `v` px/s coasts about `v * COAST` pixels,
 * and the harder the throw the more it is multiplied: a light flick turns a page
 * or two, a hard one runs through many. The boost grows with speed up to
 * `BOOST_MAX` extra, reached at `BOOST_SPEED` px/s.
 */
const COAST = 0.3;
const BOOST_SPEED = 2200;
const BOOST_MAX = 2.2;
/** A throw may not run further than this many pages from where it began. */
const MAX_THROW_PAGES = 40;
/** The release speed, in px/s, at which the settle is at its softest. */
const SOFT_SPEED = 1800;

/** How far a drag may pull past the first or last page, as a share of the pull. */
const EDGE_ELASTIC = 0.2;

/** A pan shorter than this in both axes is not a drag yet. */
const DRAG_SLOP = 6;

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
  // The page the strip is showing right now, as a ref. It follows the finger and
  // the coast, and it is handed to the guide, which decides what the callout
  // does. It is not state: a scrub crosses many pages and the stage must not
  // render for any of them.
  const viewPageRef = useRef(0);
  const guideRef = useRef<GuideHandle>(null);
  const [pages, setPages] = useState(1);
  const pagesRef = useRef(1);
  pagesRef.current = pages;
  const [width, setWidth] = useState(0);
  const [gap, setGap] = useState(56);
  const [inset, setInset] = useState(0);
  const [starts, setStarts] = useState<number[]>([]);
  const [contentsOpen, setContentsOpen] = useState(false);
  // The page the reader was last reading: where the filmstrip opened. The pages
  // either side are for browsing; this one carries the ring and is the way back.
  // It moves when the filmstrip opens on a new page, never while scrubbing.
  const [filmAnchor, setFilmAnchor] = useState(0);
  const filmAnchorRef = useRef(0);
  // The phone footer's height, so the filmstrip can centre the page in the room
  // between the bars rather than in the whole screen.
  const [footerHeight, setFooterHeight] = useState(0);
  const footerRef = useRef<HTMLDivElement>(null);
  // The flow's laid-out height. The back-to callout sets its own little flow to
  // this height so its columns break at the same place the real page's do.
  const [flowHeight, setFlowHeight] = useState(0);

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
    setInset(pageInset);
    setWidth(pageWidth);
    setGap(gutter);
    // A transform does not change layout height, so this is the page's true
    // height and the filmstrip's scale does not move it.
    setFlowHeight(flow.offsetHeight);
    setPages(Math.max(1, Math.ceil(columns / perPage)));

    // Where each chapter starts: the column its heading lands in. A rect is in
    // scaled pixels and the flow is scaled down while the filmstrip is open, so
    // the offset is divided back to layout pixels before it is counted in
    // columns. Without that the marks crowd toward the front on a phone, while
    // the thumb and the fill, which count pages, stay put.
    const headings = [...flow.querySelectorAll("h1")];
    const flowRect = flow.getBoundingClientRect();
    const flowScale = flow.offsetWidth > 0 ? flowRect.width / flow.offsetWidth : 1;
    const pageOf = (element: Element) =>
      Math.floor(
        Math.round(
          (element.getBoundingClientRect().left - flowRect.left) / flowScale + flow.scrollLeft,
        ) /
          (column + gutter) /
          perPage,
      );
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
  // Which way the finger is going. A vertical pan is a scroll attempt, not a
  // page turn, so the page leaves it alone once the axis is known.
  const dragAxis = useRef<"x" | "y" | null>(null);
  // The selection at the moment the drag began. Read once, not on every move:
  // a live Selection reports its own collapse, so this is enough to tell a page
  // drag from a selection drag.
  const dragSelection = useRef<Selection | null>(null);
  const animation = useRef<{ stop: () => void } | null>(null);
  // A turn that came from a drag settles itself on release, so the sync effect
  // must stand down for that one commit.
  const settling = useRef(false);
  // The slider's continuous position while its pointer is down. `null` when it
  // is not, so a keyboard change still goes through page state.
  const scrub = useRef<number | null>(null);
  // How fast the slider has moved the strip, smoothed, in px/s, so the release
  // carries on from it instead of starting from rest.
  const scrubMotion = useRef({ at: 0, x: 0, v: 0 });
  const sliderRef = useRef<HTMLInputElement>(null);
  const pageCountRef = useRef<HTMLSpanElement>(null);
  const pagePercentRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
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

  /** The page under the centre, from where the strip is right now. */
  const viewAt = useCallback(() => {
    const s = scale.current;
    if (s <= 0 || step.current <= 0) return 0;
    const index = (centre(0, s) - tx.current) / (s * step.current);
    return Math.min(Math.max(Math.round(index), 0), pagesRef.current - 1);
  }, [centre]);

  /** The page the strip is showing, handed to the guide when it changes. */
  const setView = useCallback((next: number) => {
    if (next === viewPageRef.current) return;
    viewPageRef.current = next;
    guideRef.current?.view(next);
  }, []);

  const cancelAnimation = useCallback(() => {
    animation.current?.stop();
    animation.current = null;
  }, []);

  const paint = useCallback(() => {
    const flow = containerRef.current;
    if (!flow) return;
    flow.style.transform = `translate3d(${tx.current}px, ${ty.current}px, 0) scale(${scale.current})`;
  }, []);

  /** Place the page with no motion: a tap, or a re-measure. */
  const snap = useCallback(
    (toX: number, toY: number, toScale: number) => {
      cancelAnimation();
      tx.current = toX;
      ty.current = toY;
      scale.current = toScale;
      paint();
    },
    [cancelAnimation, paint],
  );

  /**
   * Finish a gesture with a spring, not a duration.
   *
   * `velocityX` is the finger's own, in px/s: a throw leaves the page at the
   * speed it was thrown, so the strip never stops dead. `tune` softens the
   * spring for a long throw: the harder the throw, the lower the stiffness, so
   * the strip coasts and then eases onto its page instead of snapping to it. A
   * spring can be caught, so a new grab mid-settle takes over from wherever the
   * page is.
   *
   * The spring runs on one progress value, 0 to 1, and the translate and the
   * zoom are both derived from it. Springing them as separate values does not
   * work: the scale is a fraction and the translate is hundreds of pixels, so a
   * shared `restDelta` snaps the small one instantly while the big one is still
   * moving. That is the jumped frame where the filmstrip closes by sliding the
   * page sideways. One progress keeps the page's centre fixed for the whole
   * move, which is what makes it settle in place.
   *
   * The view follows the strip while it moves, so the callout reacts to the page
   * the strip is passing, not to the one it will land on.
   */
  const settle = useCallback(
    (
      toX: number,
      toY: number,
      toScale: number,
      velocityX = 0,
      onDone?: () => void,
      tune?: { stiffness: number; damping: number },
    ) => {
      cancelAnimation();
      const from = { x: tx.current, y: ty.current, s: scale.current };
      const dx = toX - from.x;
      const dy = toY - from.y;
      const ds = toScale - from.s;
      const still =
        Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(ds) < 0.001 && Math.abs(velocityX) < 1;
      if (still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        tx.current = toX;
        ty.current = toY;
        scale.current = toScale;
        paint();
        setView(viewAt());
        onDone?.();
        return;
      }
      const state = { p: 0 };
      // The finger's speed is in page pixels; the spring is in progress. A throw
      // toward the target keeps all of its speed; one away from it is kept small
      // so a short snap-back cannot turn into a ricochet.
      const toward = Math.abs(dx) > 1 ? velocityX / dx : 0;
      animation.current = animate(state, { p: 1 }, {
        type: "spring",
        // A hair under critical: it lands with one quiet settle, never a wobble.
        stiffness: tune?.stiffness ?? 420,
        damping: tune?.damping ?? 38,
        mass: 1,
        velocity: Math.min(Math.max(toward, -1.5), 14),
        restDelta: 0.001,
        restSpeed: 0.01,
        onUpdate: () => {
          tx.current = from.x + dx * state.p;
          ty.current = from.y + dy * state.p;
          scale.current = from.s + ds * state.p;
          paint();
          setView(viewAt());
        },
        onComplete: () => {
          animation.current = null;
          setView(viewAt());
          onDone?.();
        },
      });
    },
    [cancelAnimation, paint, setView, viewAt],
  );

  /**
   * The anchor page's card, in the reading viewport's coordinates.
   *
   * Measured from where the flow actually is on screen, not worked out from the
   * transform: the flow is centred by auto margins, so its real left edge is not
   * the page margin, and a worked-out rectangle starts the ghost a few pixels
   * off the card. The flow's own rectangle already includes the translate and
   * the zoom, so the card is that rectangle shifted to the anchor's column.
   */
  const anchorCardRect = useCallback((): Rect => {
    const viewport = viewportRef.current;
    const flow = containerRef.current;
    const s = scale.current;
    if (!viewport || !flow) {
      return { left: 0, top: 0, width: (width + inset * 2) * s, height: flowHeight * s };
    }
    const vp = viewport.getBoundingClientRect();
    const fr = flow.getBoundingClientRect();
    return {
      left: fr.left - vp.left + s * (filmAnchorRef.current * (width + gap) - inset),
      top: fr.top - vp.top,
      width: (width + inset * 2) * s,
      height: flowHeight * s,
    };
  }, [width, gap, inset, flowHeight]);

  const scaleTarget = mobile && chrome ? FILMSTRIP_SCALE : 1;
  // The page is centred in the room between the two bars, not in the whole
  // screen: the top bar is 3rem and the footer is its own height, so the page
  // steps down by half the difference. Without this the bottom of the page sits
  // under the footer on a notched phone.
  const filmShift = mobile && footerHeight > 0 ? (TOP_OVERLAY - footerHeight) / 2 : 0;

  // One placement, one effect.
  //
  // A page change moves at once: the most repeated action in a book should not
  // make the reader wait. Opening or closing the chrome, or the footer settling
  // its height, is a different kind of move: it is a spring. Keeping both in one
  // effect is what stops the page sync from cancelling the zoom mid-flight, the
  // bug that left the filmstrip stuck at full size. A drag that settles itself
  // stands the effect down for that one commit.
  useLayoutEffect(() => {
    if (settling.current) {
      settling.current = false;
      return;
    }
    const toY = scaleTarget === 1 ? 0 : filmShift;
    const placed =
      Math.abs(scaleTarget - scale.current) < 0.001 && Math.abs(toY - ty.current) < 0.5;
    if (placed) snap(centre(page, scaleTarget), toY, scaleTarget);
    else settle(centre(page, scaleTarget), toY, scaleTarget);
  }, [page, width, gap, scaleTarget, filmShift, snap, settle, centre]);

  // At rest the strip shows the committed page. While a spring is running the
  // view follows the strip itself, so it is left alone here. This runs after the
  // placement effect so it can tell a snap from a spring.
  useLayoutEffect(() => {
    if (animation.current) return;
    setView(page);
  }, [page, setView]);

  // The page the reader was on when the filmstrip opened. Only on the open, not
  // on every page while it is open. A layout effect, so the first paint after
  // the chrome opens already reads the new anchor.
  useLayoutEffect(() => {
    if (mobile && chrome) {
      const anchor = currentPage.current;
      filmAnchorRef.current = anchor;
      setFilmAnchor(anchor);
      // The strip opens on the page being read, so the view starts at the
      // anchor even if the last open left it elsewhere.
      viewPageRef.current = anchor;
      guideRef.current?.open(anchor);
    } else {
      guideRef.current?.close();
    }
  }, [chrome, mobile]);

  // The mobile slider is uncontrolled, so a scrub never has React reset the
  // thumb under the finger. When the page changes and the reader is not
  // scrubbing, the thumb is put back on the committed page.
  useLayoutEffect(() => {
    if (scrub.current == null && sliderRef.current) sliderRef.current.value = String(page);
  }, [page, pages]);

  // Open where the reader left off. The stored percent is a page once the pages
  // are measured; on the first measure, and once per document, so a resize or a
  // later scrub is not dragged back.
  const restored = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (restored.current === doc.id || pages <= 1) return;
    restored.current = doc.id;
    const percent = doc.readProgress ?? 0;
    if (percent <= 0 || percent >= 99) return;
    setPage(Math.min(Math.max(Math.round((percent / 100) * (pages - 1)), 0), pages - 1));
  }, [doc.id, doc.readProgress, pages]);

  function backToAnchor() {
    // The state has to move as well as the page, or the footer and the scrubber
    // would still name the page we just left. `settling` lets the spring own the
    // motion instead of the sync effect snapping there. The card lifts off as the
    // ghost at once and flies to the page card while the strip is still scrolling
    // it into place, the way Kindle's does, rather than waiting for the spring.
    settling.current = true;
    guideRef.current?.returnHome();
    setPage(filmAnchor);
    settle(centre(filmAnchor, FILMSTRIP_SCALE), filmShift, FILMSTRIP_SCALE);
  }

  function beginDrag() {
    if (!mobile) return;
    cancelAnimation();
    dragX.current = tx.current;
    dragAxis.current = null;
    dragSelection.current = window.getSelection();
    dragActive.current = true;
  }

  function moveDrag(offsetX: number, offsetY: number) {
    if (!mobile || !dragActive.current) return;
    // A selection drag is not a page drag. Once the reader is selecting text the
    // page stops and leaves the gesture to the selection.
    const selection = dragSelection.current;
    if (selection && !selection.isCollapsed) return;
    // Lock the axis once, on the first few pixels. A mostly vertical pan is a
    // scroll attempt: the page must not creep sideways under it.
    if (!dragAxis.current) {
      if (Math.abs(offsetX) < DRAG_SLOP && Math.abs(offsetY) < DRAG_SLOP) return;
      dragAxis.current = Math.abs(offsetX) > Math.abs(offsetY) ? "x" : "y";
    }
    if (dragAxis.current !== "x") {
      // A vertical pull is still a press that moved: the click after it must not
      // read as a tap on the page.
      lastPan.current = Date.now();
      return;
    }
    // The click that follows a pan is dispatched before Motion reports the pan's
    // end, so the tap guard has to be armed here, not on release.
    lastPan.current = Date.now();
    const s = scale.current;
    const first = centre(0, s);
    const last = centre(pages - 1, s);
    // `first` is the largest translate, `last` the smallest; the ends pull
    // against a rubber band so the edge says "no more" without a hard stop.
    let next = dragX.current + offsetX;
    if (next > first) next = first + (next - first) * EDGE_ELASTIC;
    else if (next < last) next = last + (next - last) * EDGE_ELASTIC;
    tx.current = next;
    paint();
    setView(viewAt());
  }

  function endDrag(offsetX: number, velocityX: number) {
    if (!mobile || !dragActive.current) return;
    dragActive.current = false;
    // A drag is not a tap; the click that follows must not toggle the chrome.
    lastPan.current = Date.now();
    const s = scale.current;
    const selection = dragSelection.current;
    // A drag that was selecting text, or a vertical scroll attempt, settles back
    // to the page it started on without turning it.
    if (dragAxis.current !== "x" || (selection && !selection.isCollapsed)) {
      settle(centre(page, s), ty.current, s);
      return;
    }
    // Where the strip would come to rest if the throw coasted. The distance is
    // the release speed times a coasting time, boosted as the throw gets harder:
    // a light flick moves a page or two, a hard one runs through many, and a slow
    // drag lands on the nearest page.
    const speed = Math.abs(velocityX);
    const boost = 1 + Math.min(speed / BOOST_SPEED, BOOST_MAX);
    const unit = s * step.current;
    const fractional = (centre(0, s) - tx.current) / unit;
    const projected = fractional - (velocityX * COAST * boost) / unit;
    const nearest = Math.round(fractional);
    const target = Math.min(
      Math.max(
        Math.min(Math.max(Math.round(projected), nearest - MAX_THROW_PAGES), nearest + MAX_THROW_PAGES),
        0,
      ),
      pages - 1,
    );
    // The harder the throw, the softer the spring, so it coasts and then eases
    // onto the page rather than being pulled onto it.
    const soft = Math.min(speed / SOFT_SPEED, 1);
    const stiffness = 380 - 290 * soft;
    const tune = { stiffness, damping: 2 * Math.sqrt(stiffness) * 0.96 };
    if (target === page) {
      settle(centre(page, s), ty.current, s, velocityX, undefined, tune);
    } else {
      settling.current = true;
      setPage(target);
      settle(centre(target, s), ty.current, s, velocityX, undefined, tune);
    }
  }

  /** The footer's page read-out, written straight to the DOM while scrubbing. */
  const writePageLabel = useCallback(
    (value: number) => {
      const at = Math.min(Math.max(value, 0), pages - 1);
      const shown = Math.round(at);
      const percent = pages > 1 ? Math.round((shown / (pages - 1)) * 100) : 100;
      if (pageCountRef.current) pageCountRef.current.textContent = `Page ${shown + 1} of ${pages}`;
      if (pagePercentRef.current) pagePercentRef.current.textContent = `${percent}%`;
      // The fill follows the thumb between pages, so it is written from the
      // fractional value, not the rounded page the label names.
      if (fillRef.current) {
        fillRef.current.style.width = `${pages > 1 ? (at / (pages - 1)) * 100 : 100}%`;
      }
    },
    [pages],
  );

  /**
   * The scrubber, dragged.
   *
   * While the pointer is down the strip is the slider: its fractional page is
   * the slider's value, so the paper follows the thumb between pages instead of
   * jumping a whole page at each notch. The footer read-out is written to the
   * DOM, not React state, because this runs every pointer frame and the page
   * underneath must not re-render for a number. On release the nearest page
   * wins and the spring settles it, carrying on from the thumb's own speed.
   */
  function beginScrub() {
    cancelAnimation();
    scrub.current = page;
    scrubMotion.current = { at: 0, x: tx.current, v: 0 };
    // The input captures the pointer on touch, but a release outside it or a
    // cancelled gesture must still end the scrub rather than leave the strip
    // mid-page.
    window.addEventListener("pointerup", endScrub, { once: true });
    window.addEventListener("pointercancel", endScrub, { once: true });
  }

  function moveScrub(value: number) {
    if (scrub.current == null) return;
    const at = Math.min(Math.max(value, 0), pages - 1);
    scrub.current = at;
    tx.current = centre(at, scale.current);
    paint();
    const now = performance.now();
    const motion = scrubMotion.current;
    if (motion.at > 0 && now > motion.at) {
      const instant = ((tx.current - motion.x) / (now - motion.at)) * 1000;
      motion.v = motion.v * 0.6 + instant * 0.4;
    }
    motion.at = now;
    motion.x = tx.current;
    setView(viewAt());
    writePageLabel(at);
  }

  function endScrub() {
    const at = scrub.current;
    scrub.current = null;
    if (at == null) return;
    const target = Math.min(Math.max(Math.round(at), 0), pages - 1);
    // Only a thumb still moving at the release carries speed into the settle.
    const motion = scrubMotion.current;
    const velocity = performance.now() - motion.at < 120 ? motion.v : 0;
    // The thumb is native, so it does not know about the spring: put it back on
    // the page the strip is settling to rather than leave it between two.
    if (sliderRef.current) sliderRef.current.value = String(target);
    const tune = { stiffness: 200, damping: 2 * Math.sqrt(200) * 0.96 };
    if (target === page) {
      settle(centre(page, scale.current), ty.current, scale.current, velocity, undefined, tune);
    } else {
      settling.current = true;
      setPage(target);
      settle(centre(target, scale.current), ty.current, scale.current, velocity, undefined, tune);
    }
    writePageLabel(target);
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

  // The back-to callout: the anchor page as a live miniature. The anchor's own
  // chapter is rendered into its own small flow at the real column width and
  // height, then scaled and shifted so the anchor's column is the one shown.
  const anchorChapter = useMemo(() => {
    let at = 0;
    for (let i = 0; i < starts.length; i++) if (starts[i]! <= filmAnchor) at = i;
    return at;
  }, [starts, filmAnchor]);
  const anchorPage = Math.max(0, filmAnchor - (starts[anchorChapter] ?? 0));
  const anchorText = useMemo(() => {
    const section = sections[anchorChapter];
    return section ? sliceLines(markdown, section.startLine, section.endLine) : "";
  }, [sections, markdown, anchorChapter]);
  // Held as one element so the callouts and the ghost do not re-parse the anchor
  // chapter when anything around them changes.
  const anchorContent = useMemo(() => <Markdown>{anchorText}</Markdown>, [anchorText]);
  // Stable while scrubbing: the callouts and the ghost read the same page
  // geometry until a re-measure.
  const geometry = useMemo<PageGeometry>(
    () => ({ appearance, width, gap, inset, flowHeight }),
    [appearance, width, gap, inset, flowHeight],
  );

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
        onPan={(_event, info) => moveDrag(info.offset.x, info.offset.y)}
        onPanEnd={(_event, info) => endDrag(info.offset.x, info.velocity.x)}
      >
        <div ref={scrollRef} className="book-viewport h-full">
          {/* The page's own clip. The book is one flow of columns and the pages
              either side overflow past the page; a desk clips them at the page
              edge so only the page shows, while a phone's filmstrip wants them
              visible and makes the window the whole screen. */}
          <div
            className="book-window"
            style={{ width: mobile ? "100%" : `${width + inset * 2}px` }}
          >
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
                  marginInline: "auto",
                } as React.CSSProperties
              }
            >
              <div data-reader>{content}</div>
              {/* The page being read, ringed in the filmstrip the way a brushed
                  page says which one is open. The ring is the last page read,
                  the page the filmstrip opened on: scrubbing and throwing browse,
                  they do not move it. */}
              {mobile && chrome ? (
                <span
                  aria-hidden
                  className="book-page-ring"
                  style={{
                    left: `${filmAnchor * (width + gap) - inset}px`,
                    width: `${width + inset * 2}px`,
                  }}
                />
              ) : null}
            </div>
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
            scrubbed away from where they were, the callout puts the page back —
            the way Kindle's "Back to" page is a little page you can press. It
            sits on the side the anchor page lies and its pointer faces that way,
            so the direction is read before the number is. It is set in the
            book's own paper, so it belongs to the book rather than to the
            chrome. The guide owns it and the page that flies into it, so a
            scrub that crosses the anchor never re-renders this stage. */}
        {mobile ? (
          <FilmstripGuide
            ref={guideRef}
            active={chrome}
            pageNumber={filmAnchor + 1}
            column={anchorPage}
            geometry={geometry}
            contentScale={FILMSTRIP_SCALE}
            bottom={footerHeight || 116}
            viewportRef={viewportRef}
            getAnchorRect={anchorCardRect}
            onReturn={backToAnchor}
          >
            {anchorContent}
          </FilmstripGuide>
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
              <span ref={pageCountRef}>
                Page {page + 1} of {pages}
              </span>
              <span className="px-1.5 text-faint-foreground">·</span>
              <span ref={pagePercentRef}>{percent}%</span>
            </p>
          </div>
          <div className="relative px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.875rem)] pt-3.5">
            <div className="book-scrubber relative">
              <ScrubberRail fillRef={fillRef} percent={percent} starts={starts} pages={pages} />
              <input
                ref={sliderRef}
                type="range"
                min={0}
                max={Math.max(pages - 1, 0)}
                step="any"
                defaultValue={page}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (scrub.current != null) moveScrub(value);
                  else setPage(Math.round(value));
                }}
                onPointerDown={beginScrub}
                onPointerUp={endScrub}
                onPointerCancel={endScrub}
                onLostPointerCapture={endScrub}
                onKeyDown={(event) => {
                  const back = event.key === "ArrowLeft" || event.key === "PageUp";
                  const forward = event.key === "ArrowRight" || event.key === "PageDown";
                  if (!back && !forward && event.key !== "Home" && event.key !== "End") return;
                  event.preventDefault();
                  const next =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? pages - 1
                        : Math.min(Math.max(page + (back ? -1 : 1), 0), pages - 1);
                  setPage(next);
                }}
                aria-label="Page"
                className="book-slider relative block h-11 w-full cursor-pointer touch-none appearance-none bg-transparent"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-4 px-6 py-3">
          {/* Fixed columns. The times change width as the reader moves; without
              a reserved width the rail would breathe in and out with them. */}
          <span className="hidden w-44 shrink-0 truncate type-caption tabular-nums text-faint-foreground sm:block">
            {chapterLeft != null ? `${timeLeft(chapterLeft)} left in chapter` : ""}
          </span>
          <div className="book-scrubber relative min-w-0 flex-1">
            <ScrubberRail percent={percent} starts={starts} pages={pages} />
            <input
              type="range"
              min={0}
              max={Math.max(pages - 1, 0)}
              value={page}
              onChange={(event) => setPage(Number(event.target.value))}
              aria-label="Page"
              className="book-slider relative block h-11 w-full cursor-pointer appearance-none bg-transparent"
            />
          </div>
          <span className="w-40 shrink-0 truncate text-right type-caption tabular-nums text-faint-foreground">
            Page {page + 1} of {pages} · {percent}%
          </span>
          <span className="hidden w-44 shrink-0 truncate text-right type-caption tabular-nums text-faint-foreground sm:block">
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

/** "28 mins", "2 hrs", or "1 hr 28 mins". */
function timeLeft(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} mins`;
  const label = `${hours} ${hours === 1 ? "hr" : "hrs"}`;
  return rest === 0 ? label : `${label} ${rest} mins`;
}

/**
 * The rail behind a page scrubber: the track, the read portion, and one mark
 * per chapter. Both layouts use it so the fill and the marks keep the same
 * relationship to the thumb anywhere the scrubber appears. The fill is inset by
 * half the thumb, so the first and last page land under the thumb, never past
 * it. The marks are drawn over the fill, so a chapter reads whether it is ahead
 * of the reader or behind.
 *
 * `fillRef` is for the phone, where a scrub writes the fill from the finger;
 * a desk's fill is redrawn from the page on every render.
 */
function ScrubberRail({
  fillRef,
  percent,
  starts,
  pages,
}: {
  fillRef?: Ref<HTMLSpanElement>;
  percent: number;
  starts: number[];
  pages: number;
}) {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-1/2 h-[var(--rail)] -translate-y-1/2 rounded-full bg-border"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-[var(--thumb-r)] top-1/2 h-[var(--rail)] -translate-y-1/2"
      >
        <span
          ref={fillRef}
          className="absolute inset-y-0 left-0 block rounded-full bg-foreground"
          style={{ width: `${percent}%` }}
        />
        <PageTicks starts={starts} pages={pages} />
      </div>
    </>
  );
}

/**
 * One tick per chapter on the scrubber. Memoized so a page change does not
 * rebuild the whole row.
 */
const PageTicks = memo(function PageTicks({ starts, pages }: { starts: number[]; pages: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {starts.map((start, index) => (
        <span
          key={`${start}-${index}`}
          className="absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-faint-foreground"
          style={{ left: `${pages > 1 ? (start / (pages - 1)) * 100 : 0}%` }}
        />
      ))}
    </span>
  );
});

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
        "absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-float transition-opacity hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-0 sm:flex",
        side === "left" ? "left-2" : "right-2",
        hidden && "pointer-events-none opacity-0",
      )}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}