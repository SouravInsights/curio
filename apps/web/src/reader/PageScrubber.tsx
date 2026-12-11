"use client";

import {
  useRef,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type RefObject,
} from "react";

/**
 * The page scrubber: one rail, one thumb, one tick per chapter.
 *
 * The rail is the control. The whole width takes the pointer, the read portion
 * and the chapter ticks ride on it, and the ticks stand up when the rail is in
 * hand. The chapter and the page are named beside it, not inside it: a rail is
 * a line, and a slab with text in it reads as a card, not as a rail.
 *
 * A drag is precise and goes where the finger leaves it. A tap is generous and
 * lands on the nearest chapter, because a reader pointing at a rail is aiming
 * at a place in the book, not at a page number.
 *
 * The native range input is still the control underneath: it tracks the finger,
 * it carries the thumb's own hit slop, and it hands the keyboard and the screen
 * reader a slider for free. Everything drawn here sits behind it and is inert.
 */

/** How far a pointer may move and still be a tap rather than a drag. */
const TAP_SLOP = 6;

/** The thumb's width, so the rail's live width can be worked out from the input. */
const THUMB = 24;

/**
 * How near a mark a tap must land to be taken as that chapter.
 *
 * A zone, not the whole rail. On a book of thirty chapters the zones meet and a
 * tap always lands on one, which is right: the reader cannot aim between two
 * marks nine pixels apart. On a book of six they leave gaps, and a tap in a gap
 * lands on the page it was aimed at, which is also right.
 */
const SNAP_ZONE = 14;

export function PageScrubber({
  page,
  pages,
  starts,
  fillRef,
  sliderRef,
  onChange,
  onBegin,
  onEnd,
}: {
  page: number;
  pages: number;
  /** The page each chapter begins on, so the rail can mark them. */
  starts: number[];
  /** The read portion, written straight to the DOM while a finger is down. */
  fillRef?: Ref<HTMLSpanElement>;
  sliderRef?: RefObject<HTMLInputElement | null>;
  /** The value: live while a pointer is down, committed on release. */
  onChange: (value: number) => void;
  /** A pointer went down on the rail. */
  onBegin?: () => void;
  /** A pointer came up. `target` is the page to settle on: a tapped page, or
      the chapter a tap landed near. */
  onEnd?: (target: number) => void;
}) {
  const downX = useRef<number | null>(null);
  const last = Math.max(pages - 1, 0);
  const at = (value: number) => Math.min(Math.max(value, 0), last);
  const percent = pages > 1 ? (at(page) / last) * 100 : 100;

  function pointerDown(event: ReactPointerEvent<HTMLInputElement>) {
    downX.current = event.clientX;
    onBegin?.();
  }

  function pointerUp(event: ReactPointerEvent<HTMLInputElement>) {
    const start = downX.current;
    downX.current = null;
    const input = event.currentTarget;
    const tapped = Number(input.value);
    if (start == null || Math.abs(event.clientX - start) > TAP_SLOP) {
      onEnd?.(tapped);
      return;
    }
    // A tap near a mark lands on that chapter; a tap in the gap between two
    // marks lands where it was aimed. The zone is a fixed width on the rail, so
    // it is as generous on a book of six chapters as on one of thirty.
    const rect = input.getBoundingClientRect();
    const inner = Math.max(rect.width - THUMB, 1);
    const zone = (SNAP_ZONE / inner) * last;
    let target = tapped;
    let closest = zone;
    for (const mark of starts) {
      const distance = Math.abs(mark - tapped);
      if (distance <= closest) {
        closest = distance;
        target = mark;
      }
    }
    onEnd?.(target);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    const back = event.key === "ArrowLeft" || event.key === "PageUp";
    const forward = event.key === "ArrowRight" || event.key === "PageDown";
    const edge = event.key === "Home" || event.key === "End";
    if (!back && !forward && !edge) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? last : at(page + (back ? -1 : 1));
    onChange(next);
  }

  return (
    <div className="book-scrubber relative">
      {/* The rail. */}
      <span
        aria-hidden="true"
        className="book-track pointer-events-none absolute inset-x-0 top-1/2 h-[var(--rail)] -translate-y-1/2 rounded-full"
      />
      {/* The read portion and the chapter marks, inset by half the thumb so
          both ends land under it rather than past it. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[var(--thumb-r)] top-1/2 h-[var(--rail)] -translate-y-1/2"
      >
        <span
          ref={fillRef}
          className="book-fill absolute inset-y-0 left-0 block rounded-full"
          // The read portion stops short of the thumb, so the boundary is a
          // join rather than a cut.
          style={{ width: `calc(${percent}% - var(--thumb-r))` }}
        />
        {starts.map((start, index) => (
          <span
            key={`${start}-${index}`}
            className="book-tick absolute top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${last > 0 ? (at(start) / last) * 100 : 0}%` }}
          />
        ))}
      </span>
      <input
        ref={sliderRef}
        type="range"
        min={0}
        max={last}
        step="any"
        defaultValue={page}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerDown={pointerDown}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        onLostPointerCapture={pointerUp}
        onKeyDown={keyDown}
        aria-label="Page"
        className="book-slider relative block h-11 w-full cursor-pointer touch-none appearance-none bg-transparent"
      />
    </div>
  );
}
