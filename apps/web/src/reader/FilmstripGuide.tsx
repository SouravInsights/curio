"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { BackToPage } from "./BackToPage";
import { GHOST_PEAK, PageGhost, type GhostHandle, type Rect } from "./PageFlight";
import type { PageGeometry } from "./PagePreview";

type Placed = "ahead" | "behind";
type Shown = Placed | "none";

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
  /** The return press: the card lifts off and flies to the page as the strip
   *  scrolls back to it. */
  returnHome(): void;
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
  /** The anchor page's card in the viewport's coordinates, right now. It is read
   *  every frame of a return, so it follows the strip as it scrolls. */
  getAnchorRect: () => Rect;
  onReturn: () => void;
  /** The anchor's chapter, parsed once by the stage. */
  children: ReactNode;
}

/**
 * The "Back to" cards and the page that flies between them and the strip.
 *
 * What Kindle does, and this follows:
 * - Scrubbing away: the page card lifts off as a translucent ghost wearing the
 *   ring, shrinks into the corner, and the card appears around it as it lands.
 *   No empty card is ever seen waiting.
 * - Crossing the anchor: the ghost is the anchor page, so it travels from the
 *   callout it was in, across the page card, into the callout on the other side,
 *   starting each leg from where the last one got to. Nothing restarts, so the
 *   thumbnail is never in two places at once.
 * - Coming back, by scrubbing or by pressing the card: the card goes as the
 *   ghost, which grows out of it and flies to the page card while the strip is
 *   still scrolling it into place.
 *
 * It owns its own state, so a scrub that crosses the anchor re-renders this and
 * nothing else. Both cards and the ghost are mounted once, a moment after the
 * filmstrip opens, and are only faded and flown afterwards: the scroll never
 * waits for a chapter to be laid out.
 */
export const FilmstripGuide = forwardRef<GuideHandle, FilmstripGuideProps>(function FilmstripGuide(
  { active, pageNumber, column, geometry, contentScale, bottom, viewportRef, getAnchorRect, onReturn, children },
  ref,
) {
  const [stage, setStage] = useState(0);
  /** Which card is on screen. It lags the side the view is on by the flight. */
  const [lit, setLit] = useState<Shown>("none");

  const stageRef = useRef(0);
  const anchor = useRef<number | null>(null);
  const viewing = useRef(0);
  /** The side the view is on, whether or not its card is up yet. */
  const shown = useRef<Shown>("none");
  const litRef = useRef<Shown>("none");
  /** Bumped by every change of plan, so a flight's late callbacks can tell. */
  const token = useRef(0);
  /**
   * The reader pressed the callout: the ghost is on its way to the page card and
   * the strip is scrolling that card in. Every page the strip crosses on the way
   * is the journey, not a new choice, so none of them starts a flight.
   */
  const home = useRef(false);
  const ghost = useRef<GhostHandle>(null);
  const thumbEls = useRef<Record<Placed, HTMLDivElement | null>>({ ahead: null, behind: null });
  const cardEls = useRef<Record<Placed, HTMLDivElement | null>>({ ahead: null, behind: null });
  const anchorRect = useRef(getAnchorRect);
  anchorRect.current = getAnchorRect;

  const aheadRef = useCallback((el: HTMLDivElement | null) => {
    thumbEls.current.ahead = el;
  }, []);
  const behindRef = useCallback((el: HTMLDivElement | null) => {
    thumbEls.current.behind = el;
  }, []);
  const aheadCardRef = useCallback((el: HTMLDivElement | null) => {
    cardEls.current.ahead = el;
  }, []);
  const behindCardRef = useCallback((el: HTMLDivElement | null) => {
    cardEls.current.behind = el;
  }, []);

  const light = useCallback((next: Shown) => {
    litRef.current = next;
    setLit(next);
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

  /**
   * The callout as a ghost stop: the whole card, so the ring closes on it, and
   * the share of it the page fills, so the page lands in the paper and not over
   * the label.
   */
  const cardRect = useCallback(
    (placed: Placed): Rect | null => {
      const viewport = viewportRef.current;
      const el = cardEls.current[placed];
      if (!viewport || !el) return null;
      const vp = viewport.getBoundingClientRect();
      const cb = el.getBoundingClientRect();
      const tb = thumbEls.current[placed]?.getBoundingClientRect();
      return {
        left: cb.left - vp.left,
        top: cb.top - vp.top,
        width: cb.width,
        height: cb.height,
        crop: tb && cb.height > 0 ? tb.height / cb.height : 1,
      };
    },
    [viewportRef],
  );

  const reset = useCallback(() => {
    token.current++;
    home.current = false;
    ghost.current?.stop();
    shown.current = "none";
    light("none");
  }, [light]);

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

  /**
   * The card goes and the page flies from it to the page card, which is still
   * moving. If the card never made it on screen, the page was still on its way
   * out, so the flight is simply cancelled.
   */
  const lift = useCallback(
    (placed: Placed) => {
      token.current++;
      const wasUp = litRef.current === placed;
      light("none");
      if (!wasUp) {
        ghost.current?.stop();
        return;
      }
      if (reduced() || !ghost.current) return;
      const from = ghost.current.rect() ?? cardRect(placed);
      // The callout is up and the ghost is not, so the ghost comes in at full
      // and fades out as it grows into the page card: the card is what is left.
      if (from) ghost.current.chase(from, () => anchorRect.current(), { from: GHOST_PEAK, fade: 0 });
    },
    [light, cardRect],
  );

  const view = useCallback(
    (next: number) => {
      const prev = viewing.current;
      if (next === prev) return;
      viewing.current = next;
      const at = anchor.current;
      if (at == null) return;

      // The callout was pressed. The ghost is already flying to the page card
      // and the strip is scrolling it in; the pages in between are the journey,
      // not a new choice. A move away from the anchor is the reader taking over
      // again, so that one is a real change and gets a flight.
      if (home.current) {
        const closing = Math.abs(next - at) < Math.abs(prev - at);
        if (closing) {
          if (next === at) home.current = false;
          return;
        }
        home.current = false;
      }

      // The ghost is the anchor page. It belongs on the page card while the
      // reader is on the anchor, and in the callout on the side the anchor lies
      // when they are not. It always travels to there from wherever it is:
      // crossing the anchor is then one move across the page, not a flight that
      // ends at one callout and a second that starts from it, which is what made
      // the thumbnail appear in several places at once.
      const target: Shown = next === at ? "none" : at > next ? "ahead" : "behind";
      if (shown.current === target) return;
      shown.current = target;

      const mine = ++token.current;
      // The old card goes at once; the new one appears when the page lands.
      light("none");
      const lightUp = () => {
        if (token.current === mine && target !== "none") light(target);
      };

      if (reduced()) {
        lightUp();
        return;
      }

      const into = target === "none" ? anchorRect.current() : cardRect(target);
      const flying = ghost.current;
      if (!into || !flying) {
        // Not mounted yet: mount everything now and skip this one flight.
        if (stageRef.current < 3) {
          stageRef.current = 3;
          setStage(3);
        }
        lightUp();
        return;
      }

      const to = () => (target === "none" ? anchorRect.current() : cardRect(target) ?? into);
      // A leg starts where the ghost already is. At rest it is on the anchor's
      // own card, so the page lifts off the strip it was read on rather than
      // appearing in the corner it is travelling to.
      const from = flying.rect() ?? anchorRect.current();
      flying.chase(from, to, {
        fade: target === "none" ? 0 : undefined,
        onReveal: lightUp,
      });
    },
    [light, cardRect],
  );

  const returnHome = useCallback(() => {
    const placed = shown.current;
    if (placed === "none") return;
    home.current = true;
    shown.current = "none";
    lift(placed);
  }, [lift]);

  useImperativeHandle(ref, () => ({ open, close, view, returnHome }), [open, close, view, returnHome]);

  if (!active) return null;

  return (
    <>
      {stage >= 1 ? (
        <BackToPage
          ahead
          shown={lit === "ahead"}
          page={geometry}
          column={column}
          pageNumber={pageNumber}
          bottom={bottom}
          cardRef={aheadCardRef}
          thumbRef={aheadRef}
          onClick={onReturn}
        >
          {children}
        </BackToPage>
      ) : null}
      {stage >= 2 ? (
        <BackToPage
          ahead={false}
          shown={lit === "behind"}
          page={geometry}
          column={column}
          pageNumber={pageNumber}
          bottom={bottom}
          cardRef={behindCardRef}
          thumbRef={behindRef}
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