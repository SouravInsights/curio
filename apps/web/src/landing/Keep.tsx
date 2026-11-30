"use client";

import { useEffect, useRef, useState } from "react";
import { ShareQuoteDialog } from "@curio/ui/quote/dialog";
import { addMark } from "./data";
import { MARKS_EVENT } from "./sections/Ending";

/**
 * The one mechanic nobody else ships: this page can be highlighted.
 *
 * Select any text and a quiet "Keep this" chip appears at the selection.
 * Clicking it opens Curio's real quote studio with the sentence — the
 * visitor has used the product before they have an account — and the line
 * is remembered for the visit's ending. The chip vanishes on collapse,
 * scroll, or anywhere outside the page column.
 *
 * Touch: long-press selects, the chip appears at the selection's end. The
 * gesture reads the same.
 */
export function Keep() {
  const [rect, setRect] = useState<{ x: number; y: number } | null>(null);
  const [text, setText] = useState("");
  const [context, setContext] = useState("");
  const [open, setOpen] = useState(false);
  const hideTimer = useRef<number>(0);

  useEffect(() => {
    const update = (): void => {
      const sel = window.getSelection();
      const quote = sel?.toString().trim() ?? "";
      if (!sel || sel.isCollapsed || quote.length < 24 || quote.length > 400) {
        setRect(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const block = range.commonAncestorContainer.parentElement;
      if (!block?.closest(".l-page")) {
        setRect(null);
        return;
      }
      const r = range.getBoundingClientRect();
      setText(quote);
      setContext(block.textContent?.slice(0, 600) ?? "");
      setRect({ x: r.left + r.width / 2, y: r.top });
    };

    const onChange = (): void => {
      window.clearTimeout(hideTimer.current);
      // Selection ends before the mouse reports up; a beat later keeps the
      // chip from flickering mid-gesture.
      hideTimer.current = window.setTimeout(update, 120);
    };
    const onUp = (): void => {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(update, 60);
    };
    document.addEventListener("selectionchange", onChange);
    window.addEventListener("pointerup", onUp);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      window.removeEventListener("pointerup", onUp);
      window.clearTimeout(hideTimer.current);
    };
  }, []);

  return (
    <>
      {rect && !open ? (
        <button
          type="button"
          className="l-keep"
          style={{ left: rect.x, top: rect.y, transform: "translate(-50%, calc(-100% - 10px))" }}
          onPointerDown={(e) => {
            // Keep the selection alive: the click must not collapse it.
            e.preventDefault();
          }}
          onClick={() => {
            addMark(text);
            window.dispatchEvent(new CustomEvent(MARKS_EVENT));
            setOpen(true);
            setRect(null);
          }}
        >
          Keep this
        </button>
      ) : null}
      <ShareQuoteDialog
        open={open}
        onOpenChange={setOpen}
        quote={text}
        title="From the Curio landing page"
        source="curio.souravinsights.com"
        context={context}
      />
    </>
  );
}
