"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { BackToPage, type ThumbState } from "./BackToPage";
import { PageGhost, type GhostHandle, type Rect } from "./PageFlight";
import type { PageGeometry } from "./PagePreview";

type Placed = "ahead" | "behind";
type Shown = Placed | "none";

/** A crossing through the anchor counts as one move if it is this quick, in ms. */
const CROSS_WINDOW = 500;
/** When each part mounts after the filmstrip opens, in ms. The chapter inside
 *  each is parsed once, so they are staggered rather than paid for at the open. */
const WARM_UP = [350, 550, 750];

const reduced = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What the stage can ask of the guide. It never re-renders the stage. */
export interface GuideHandle {
  /** The filmstrip opened on this page. */
  open(anchor: number): void;
  close(): void;
  /** The page under the centre changed. Called as the strip moves. */
  view(page: number): void;
  /** The return press: keep the callout up while the strip springs home. */
  holdForReturn(): void;
  /** The strip is home: the thumbnail grows back out into the page card. */
  land(): void;
  /** A grab took over from the return. */
  cancelReturn(): void;
}

export interface FilmstripGuideProps {
  /** The filmstrip is open. */
  active: boolean;
  /** The anchor page's number, one-based. */
  pageNumber: number;
  /** The anchor's column within its chapter. */
  column: number;
  geometry: PageGeometry;
  contentScale: number;
  bottom: number;
  viewportRef: RefObject<HTMLElement | null>;
  /** The anchor page's card in the viewport's coordinates, right now. */
  getAnchorRect: () => Rect;
  onReturn: () => void;
  /** The anchor's chapter, parsed once by the stage. */
  children: ReactNode;
}

/**
 * The "Back to" callouts and the page that flies into them.
 *
 * It owns its own state, so a scrub that crosses the anchor re-renders this and
 * nothing else. Both callouts and the ghost are mounted once, a moment after
 * the filmstrip opens, and are only faded and flown afterwards: the scroll never
 * waits for a chapter to be laid out.
 */
export const FilmstripGuide = forwardRef<GuideHandle, FilmstripGuideProps>(function FilmstripGuide(
  { active, pageNumber, column, geometry, contentScale, bottom, viewportRef, getAnchorRect, onReturn, children },
  ref,
) {
  const [stage, setStage] = useState(0);
  const [side, setSide] = useState<Shown>("none");
  const [thumbs, setThumbs] = useState<Record<Placed, ThumbState>>({
    ahead: "shown",
    behind: "shown",
  });

  const stageRef = useRef(0);
  const anchor = useRef<number | null>(null);
  const viewing = useRef(0);
  /** The side the reader sees. */
  const shown = useRef<Shown>("none");
  /** The side the callout last left, and when, for a crossing through the anchor. */
  const lastSide = useRef<Placed | null>(null);
  const hiddenAt = useRef(0);
  const returning = useRef(false);
  const ghost = useRef<GhostHandle>(null);
  const thumbEls = useRef<Record<Placed, HTMLDivElement | null>>({ ahead: null, behind: null });
  const anchorRect = useRef(getAnchorRect);
  anchorRect.current = getAnchorRect;

  const aheadRef = useCallback((el: HTMLDivElement | null) => {
    thumbEls.current.ahead = el;
  }, []);
  const behindRef = useCallback((el: HTMLDivElement | null) => {
    thumbEls.current.behind = el;
  }, []);

  // Mount the parts a little after the filmstrip opens, one at a time.
  useEffect(() => {
    if (!active) {
      stageRef.current = 0;
      setStage(0);
      return;
    }
    const timers = WARM_UP.map((ms, i) =>
      setTimeout(() => {
        stageRef.current = Math.max(stageRef.current, i + 1);
        setStage(stageRef.current);
      }, ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [active]);

  const thumbRect = useCallback(
    (placed: Placed): Rect | null => {
      const viewport = viewportRef.current;
      const el = thumbEls.current[placed];
      if (!viewport || !el) return null;
      const vp = viewport.getBoundingClientRect();
      const tb = el.getBoundingClientRect();
      return { left: tb.left - vp.left, top: tb.top - vp.top, width: tb.width, height: tb.height };
    },
    [viewportRef],
  );

  const setThumb = useCallback((placed: Placed, state: ThumbState) => {
    setThumbs((prev) => (prev[placed] === state ? prev : { ...prev, [placed]: state }));
  }, []);

  const reset = useCallback(() => {
    ghost.current?.stop();
    returning.current = false;
    shown.current = "none";
    lastSide.current = null;
    setSide("none");
    setThumbs({ ahead: "shown", behind: "shown" });
  }, []);

  const open = useCallback(
    (page: number) => {
      anchor.current = page;
      viewing.current = page;
      reset();
    },
    [reset],
  );

  const close = useCallback(() => {
    anchor.current = null;
    reset();
  }, [reset]);

  const view = useCallback(
    (next: number) => {
      const prev = viewing.current;
      if (next === prev) return;
      viewing.current = next;
      const at = anchor.current;
      if (at == null) return;

      // Back on the anchor: there is nowhere to return to, so the callout goes,
      // unless the page is being handed back and the callout is waiting for it.
      if (next === at) {
        if (!returning.current && shown.current !== "none") {
          lastSide.current = shown.current;
          hiddenAt.current = performance.now();
          shown.current = "none";
          setSide("none");
        }
        return;
      }

      const target: Placed = at > next ? "ahead" : "behind";
      if (shown.current === target) return;

      // The side being left: the one on screen, or the one just left if the
      // reader is crossing through the anchor in one motion.
      const now = performance.now();
      let dismissed: Placed | null = null;
      if (shown.current !== "none") dismissed = shown.current;
      else if (
        lastSide.current &&
        lastSide.current !== target &&
        now - hiddenAt.current < CROSS_WINDOW
      ) {
        dismissed = lastSide.current;
      }

      shown.current = target;
      lastSide.current = target;
      setSide(target);

      if (reduced()) {
        setThumb(target, "shown");
        return;
      }

      const into = thumbRect(target);
      if (!into || !ghost.current) {
        // Not mounted yet: mount everything now and skip this one flight.
        if (stageRef.current < 3) {
          stageRef.current = 3;
          setStage(3);
        }
        setThumb(target, "shown");
        return;
      }

      // A raise is origin to thumbnail. A flip is the old thumbnail into the
      // origin and out to the new one, as one path, so the hand-off keeps its arc.
      const origin = anchorRect.current();
      const old = dismissed ? thumbRect(dismissed) : null;
      const path = old ? [old, origin, into] : [origin, into];
      setThumb(target, "hidden");
      ghost.current.fly(path, { onReveal: () => setThumb(target, "shown") });
    },
    [setThumb, thumbRect],
  );

  const holdForReturn = useCallback(() => {
    returning.current = true;
  }, []);

  const finishReturn = useCallback(() => {
    returning.current = false;
    shown.current = "none";
    lastSide.current = null;
    setSide("none");
  }, []);

  const land = useCallback(() => {
    if (!returning.current) return;
    const placed = shown.current;
    if (placed === "none" || reduced()) {
      finishReturn();
      return;
    }
    const from = thumbRect(placed);
    if (!from || !ghost.current) {
      finishReturn();
      return;
    }
    setThumb(placed, "leaving");
    ghost.current.fly([from, anchorRect.current()], { onDone: finishReturn });
  }, [finishReturn, setThumb, thumbRect]);

  const cancelReturn = useCallback(() => {
    if (!returning.current) return;
    returning.current = false;
    ghost.current?.stop();
    const placed = shown.current;
    if (placed !== "none") setThumb(placed, "shown");
    if (anchor.current != null && viewing.current === anchor.current) {
      shown.current = "none";
      setSide("none");
    }
  }, [setThumb]);

  useImperativeHandle(
    ref,
    () => ({ open, close, view, holdForReturn, land, cancelReturn }),
    [open, close, view, holdForReturn, land, cancelReturn],
  );

  if (!active) return null;

  return (
    <>
      {stage >= 1 ? (
        <BackToPage
          ahead
          shown={side === "ahead"}
          page={geometry}
          column={column}
          pageNumber={pageNumber}
          bottom={bottom}
          thumbRef={aheadRef}
          thumbState={thumbs.ahead}
          onClick={onReturn}
        >
          {children}
        </BackToPage>
      ) : null}
      {stage >= 2 ? (
        <BackToPage
          ahead={false}
          shown={side === "behind"}
          page={geometry}
          column={column}
          pageNumber={pageNumber}
          bottom={bottom}
          thumbRef={behindRef}
          thumbState={thumbs.behind}
          onClick={onReturn}
        >
          {children}
        </BackToPage>
      ) : null}
      {/* The ghost lives in a layer the size of the reading viewport and clips to
          it, so it starts on the page's own card and can never draw beyond the
          page area. Its coordinates are the viewport's. */}
      {stage >= 3 ? (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
          <PageGhost ref={ghost} page={geometry} column={column} contentScale={contentScale}>
            {children}
          </PageGhost>
        </div>
      ) : null}
    </>
  );
});