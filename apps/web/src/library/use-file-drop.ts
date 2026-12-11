"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Whether the pointer can drag a file: a mouse, not a finger.
 *
 * The answer arrives after mount, because the server has no pointer.
 */
export function useFinePointer(): boolean {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return fine;
}

/** Whether a drag carries files, rather than text or a link. */
function carriesFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

/**
 * Whether files are being dragged over the window, and what to do when they
 * land.
 *
 * The listener is the window, not an element: a file that is over the app is
 * over the target, wherever the pointer happens to be. `dragenter` and
 * `dragleave` fire again on every element the pointer crosses, so the answer is
 * a depth count, not the last event: up on the way in, down on the way out, and
 * only the outer edge changes what is on screen. Leaving the window is the one
 * exit with no target, and it resets the count outright. A drag that ends in
 * another app fires no leave at all, so the window losing focus is the second
 * reset.
 */
export function useFileDrop(active: boolean, onFiles: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false);
  // The latest callback without resubscribing the listeners on every render.
  const drop = useRef(onFiles);
  useEffect(() => {
    drop.current = onFiles;
  });

  useEffect(() => {
    if (!active) {
      setOver(false);
      return;
    }
    let depth = 0;
    const reset = () => {
      depth = 0;
      setOver(false);
    };
    const onEnter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth += 1;
      if (depth === 1) setOver(true);
    };
    const onOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      if (event.relatedTarget === null) {
        reset();
        return;
      }
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      const files = Array.from(event.dataTransfer?.files ?? []);
      reset();
      if (files.length) drop.current(files);
    };

    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("blur", reset);
    window.addEventListener("dragend", reset);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("blur", reset);
      window.removeEventListener("dragend", reset);
    };
  }, [active]);

  return over;
}
