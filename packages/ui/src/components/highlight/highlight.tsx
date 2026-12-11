"use client";

import { useReducedMotion } from "@curio/ui/hooks/use-reduced-motion";
import { unionRect, useTextSelection } from "@curio/ui/hooks/use-text-selection";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { HUES, paint, type Paint } from "@curio/ui/lib/highlight-palette";
import { createPortal } from "react-dom";
import { cut } from "@curio/ui/lib/highlight-anchor";
import { CLEAR, drawBars, drawReaderBars, playWave, type Under } from "./wave";
import type { HighlightRailItem } from "@curio/ui/components/highlight/highlight-rail";
import {
  HighlightContext,
  type HighlightContextValue,
  type HighlightMark as Mark,
  type HighlightOpen as Pop,
} from "./highlight-context";
import { HighlightToolbar } from "./highlight-toolbar";

/*
 * Highlights for the reader — a port of the palette, the bars and the wave
 * from github.com/SanyamPunia/www components/labs/highlight-wave, driven over
 * the rendered article rather than a fixed notes list.
 *
 * State lives here; paragraphs are rebuilt wholesale per change, exactly like
 * the original: overlapping marks are recomputed (`cut`) and the paragraph's
 * mark spans redrawn from state. New marks render instantly — persistence is
 * a background call that never blocks the wave.
 */

/** A mark's removal pass is capped here, however long the quote is. */
const REMOVE_MS = 420;

interface WaveRequest {
  id: number;
  from: Paint;
  under: Under[];
  hue: number;
  nonce: number;
}

/** A reader mark resolved onto the live text, ready to be measured. */
interface ResolvedReaderMark {
  mark: ReaderMark;
  para: number;
  range: Range;
}

/** The reader popover, with the box it hangs off. */
interface ReaderPop {
  mark: ReaderMark;
  left: number;
  top: number;
  /** Placed above the line when there is no room below. */
  above: boolean;
}

/** Roughly how tall the reader popover runs, for flipping it above the line. */
const READER_POP_HEIGHT = 120;

/** A stable empty default, so an omitted prop does not re-run the layer each render. */
const NO_READER_MARKS: ReaderMark[] = [];

export interface CreatePayload {
  quote: string;
  prefix: string;
  suffix: string;
  occurrence: number;
  hue: number;
}

export interface HighlightMark {
  /** DOM identity for this session — a number is enough, it never leaves the page. */
  id: number;
  /** The mark's durable identity (the client id), once it has one. */
  rowId?: string;
  quote: string;
  occurrence: number;
  hue: number;
}

/**
 * A span another reader marked.
 *
 * Not a mark of yours: it is drawn as a hairline underline, never a wash, and it
 * is never editable. The anchor is the same `(quote, occurrence)` your own marks
 * use, so it lands with the same placement.
 */
export interface ReaderMark {
  id: number;
  quote: string;
  occurrence: number;
  /** How many other readers marked this span. */
  readers: number;
  /** Their handles, for readers who already publish. Capped at three. */
  handles: string[];
}

interface Props {
  /** the element whose <p> children may be highlighted */
  containerRef: RefObject<HTMLElement | null>;
  /** the palette is offered — the owner in the reader, every visitor on the blog */
  editable: boolean;
  /** marks already stored, located into the paragraphs on mount */
  initialMarks?: HighlightMark[];
  /** controlled marks; when set, they replace initialMarks */
  marks?: HighlightMark[];
  onCreate?: (payload: CreatePayload) => Promise<string | null>;
  onRecolor?: (rowId: string, hue: number) => void;
  onDelete?: (rowId: string) => void;
  onMarksChange?: (marks: HighlightMark[]) => void;
  /** the palette's Share quote tool hands the words (and their paragraph) up */
  onShareQuote: (payload: { quote: string; context: string }) => void;
  /** the discovery popover's way into the Co-Reader's Notes tab */
  onOpenNotebook?: () => void;
  /** blog-only: copy a `#L12-L18` permalink for the blocks the words sit in */
  onCopyLink?: (range: Range | null) => Promise<boolean>;
  /** the tick data goes up so the reader can pin the rail outside the scroller */
  onTicks?: (ticks: HighlightRailItem[]) => void;
  /** Other readers' marks: a hairline underline, no wash, never editable. */
  readerMarks?: ReaderMark[];
  /** The switch in the reader popover. The toolbar's toggle is the same one. */
  onToggleReaderMarks?: () => void;
  /** Optional composed toolbar; defaults to HighlightToolbar. */
  children?: ReactNode;
}

/**
 * Whether the text a mark sits on sits on dark paper.
 *
 * The app's own `.dark` class is not the answer: a reader can set a Light or
 * Sepia paper while the app is dark, or the reverse, and the ink has to follow
 * the paper, not the chrome around it. The paper is the nearest ancestor that
 * carries a `data-theme`; with none, the app's own theme decides.
 */
function paperIsDark(container: HTMLElement | null): boolean {
  const paper = container?.closest<HTMLElement>("[data-theme]");
  if (paper) return paper.dataset.theme === "dark";
  return document.documentElement.classList.contains("dark");
}

export function Highlight({
  containerRef,
  editable,
  initialMarks = [],
  marks: controlledMarks,
  onCreate,
  onRecolor,
  onDelete,
  onMarksChange,
  onShareQuote,
  onTicks,
  onCopyLink,
  readerMarks = NO_READER_MARKS,
  onToggleReaderMarks,
  children,
}: Props): ReactElement | null {
  const reduce = useReducedMotion();
  const paras = useRef<HTMLElement[]>([]);
  const layers = useRef<HTMLElement[]>([]);
  /** The reader layer, one per paragraph, so rebuilding your marks never clears it. */
  const readerLayers = useRef<HTMLElement[]>([]);
  /** Reader marks resolved onto the live text. Rebuilt whenever the text is. */
  const readerSpans = useRef<ResolvedReaderMark[]>([]);
  const readerMarksRef = useRef<ReaderMark[]>(readerMarks);
  readerMarksRef.current = readerMarks;
  const pop = useRef<HTMLDivElement>(null);
  /** true when the current gesture was a double-click (word, not paragraph) */
  const wordSelect = useRef(false);

  const [marks, setMarks] = useState<Mark[]>([]);
  const [open, setOpen] = useState<Pop | null>(null);
  const [wave, setWave] = useState<WaveRequest | null>(null);
  const [readerPop, setReaderPop] = useState<ReaderPop | null>(null);
  const [dark, setDark] = useState(false);
  const [said, setSaid] = useState("");
  const lastTicksKey = useRef("");

  const nextId = useRef(1);
  const played = useRef(0);
  const nonce = useRef(0);
  const live = useRef({ marks, open });
  live.current = { marks, open };

  const textOf = (para: number) => paras.current[para]?.textContent ?? "";

  /** A live box for a mark, unioned across its inline segments. */
  const anchorForMark = useCallback(
    (id: number) => {
      return () => {
        const container = containerRef.current;
        if (!container) return null;
        const rects = Array.from(
          container.querySelectorAll<HTMLElement>(`[data-hl="${id}"]`),
        ).flatMap((span) => Array.from(span.getClientRects()));
        return unionRect(rects);
      };
    },
    [containerRef],
  );

  // Theme flips repaint every mark's ink/wash: the app's own class, and the
  // paper under the text, which can be a different theme altogether.
  useEffect(() => {
    const update = () => setDark(paperIsDark(containerRef.current));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    observer.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, [containerRef]);

  /*
   * Paragraph registry: every text block in the article gets ko-rning off (so a
   * run split into characters sets at exactly the width it had as plain text)
   * and an absolutely positioned layer behind its text for the bars. A block is
   * not only `p` — a list item, a heading, a quote or a table cell holds text a
   * reader can mark too, and a selection there must find a home.
   */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const blocks = Array.from(
      container.querySelectorAll<HTMLElement>(
        "p, li, blockquote, h1, h2, h3, h4, h5, h6, pre, td, th, figcaption, dd",
      ),
    );
    // Keep the leaves. A loose list renders `<li><p>`; if both were kept the
    // same text would be counted twice and every offset after it would drift.
    paras.current = blocks.filter((el) => !blocks.some((other) => other !== el && el.contains(other)));
    layers.current = paras.current.map((p) => {
      p.classList.add("relative", "isolate");
      p.style.fontKerning = "none";
      p.style.fontVariantLigatures = "none";
      const layer = document.createElement("span");
      layer.setAttribute("aria-hidden", "true");
      layer.className = "-z-10 pointer-events-none absolute inset-0";
      p.appendChild(layer);
      return layer;
    });
    // Appended after the wash layer, so a reader's underline paints over a mark
    // of your own rather than under it.
    readerLayers.current = paras.current.map((p) => {
      const layer = document.createElement("span");
      layer.setAttribute("aria-hidden", "true");
      layer.className = "-z-10 pointer-events-none absolute inset-0";
      p.appendChild(layer);
      return layer;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const base = (para: number): string => {
    const el = paras.current[para];
    return el ? getComputedStyle(el).color : "currentColor";
  };

  /* ---------------- mark DOM, built from state ------------------ */

  /**
   * Wrap the [start,end) run in [data-hl] spans whose words hold [data-ch]
   * characters, the wave's grid. Segment per existing text node so inline
   * elements (links, emphasis) stay intact under the mark.
   */
  const markDom = (para: HTMLElement, mark: Mark) => {
    const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let n: Node | null;
    while ((n = walker.nextNode())) nodes.push(n as Text);

    const p = paint(mark.hue, paperIsDark(containerRef.current));
    let offset = 0;
    const segments: { node: Text; from: number; to: number; at: number }[] = [];
    for (const node of nodes) {
      const next = offset + node.data.length;
      const from = Math.max(offset, mark.start);
      const to = Math.min(next, mark.end);
      if (from < to) segments.push({ node, from: from - offset, to: to - offset, at: from });
      if (next >= mark.end) break;
      offset = next;
    }

    // Wrap last-to-first so earlier offsets stay valid.
    for (const seg of [...segments].reverse()) {
      const range = document.createRange();
      range.setStart(seg.node, seg.from);
      range.setEnd(seg.node, seg.to);
      const span = document.createElement("span");
      span.dataset.hl = String(mark.id);
      // The durable id rides along so navigation can name a mark the session
      // number does not know — a jump from the highlights list, say.
      if (mark.rowId) span.dataset.hlRow = mark.rowId;
      span.dataset.wash = p.wash;
      span.style.color = p.ink;
      span.className =
        "cursor-pointer rounded-[0.22em] outline-none focus-visible:outline-2 focus-visible:outline-current focus-visible:outline-offset-2";
      span.setAttribute("role", "button");
      span.setAttribute("tabIndex", "0");
      span.setAttribute("aria-label", `Highlight in ${HUES[mark.hue].name}`);
      range.surroundContents(span);

      // Words hold whole, characters are inline blocks the wave can move.
      const text = span.textContent ?? "";
      span.textContent = "";
      let cursor = seg.at;
      for (const part of text.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          span.appendChild(document.createTextNode(part));
          cursor += part.length;
          continue;
        }
        const word = document.createElement("span");
        word.className = "whitespace-nowrap";
        Array.from(part).forEach((ch, j) => {
          const c = document.createElement("span");
          c.dataset.ch = "";
          c.dataset.at = String(cursor + j);
          c.className = "inline-block origin-[50%_70%]";
          // set on the character, never inherited (Chrome keeps the colour an
          // element had while animating otherwise)
          c.style.color = p.ink;
          c.textContent = ch;
          word.appendChild(c);
        });
        span.appendChild(word);
        cursor += part.length;
      }
    }
  };

  /** rebuild one paragraph's mark DOM wholesale from state */
  const rebuildParagraph = (para: number) => {
    const p = paras.current[para];
    const layer = layers.current[para];
    if (!p || !layer) return;
    for (const m of Array.from(p.querySelectorAll<HTMLElement>("[data-hl]"))) {
      m.replaceWith(document.createTextNode(m.textContent ?? ""));
    }
    p.normalize();
    for (const m of live.current.marks.filter((m) => m.para === para)) {
      markDom(p, m);
    }
    drawBars(p, layer);
  };

  /**
   * The discovery rail: one marker per paragraph that holds a highlight, at the
   * paragraph's own height in the article. Measured from the DOM rather than
   * computed from offsets, because line wrapping decides the real position.
   */
  const measureTicks = () => {
    const container = containerRef.current;
    if (!container) return;
    const box = container.getBoundingClientRect();
    if (box.height <= 0) return;
    const next: HighlightRailItem[] = [];
    for (const m of live.current.marks) {
      const span = container.querySelector<HTMLElement>(`[data-hl="${m.id}"]`);
      if (!span) continue;
      const rect = span.getBoundingClientRect();
      next.push({
        id: m.id,
        at: Math.max(0, Math.min(1, (rect.top - box.top + rect.height / 2) / box.height)),
        hue: m.hue,
        quote: textOf(m.para).slice(m.start, m.end),
      });
    }
    next.sort((a, b) => a.at - b.at);
    const key = next.map((t) => `${t.id}:${t.at.toFixed(4)}`).join(",");
    if (key === lastTicksKey.current) return;
    lastTicksKey.current = key;
    onTicks?.(next);
  };

  // Rebuild DOM when React state changes (single source of truth).
  //
  // This pass is declared *before* the bars/wave pass below and the order is
  // a contract, not a preference: layout effects run in declaration order,
  // and a mark and its wave arrive in the same commit (`pick` batches them).
  // The wave must find the fresh [data-hl] spans to animate — before this
  // reorder it ran first, spent its nonce on an empty paragraph, and the
  // mark snapped to its new ink with no wave at all.
  useLayoutEffect(() => {
    const dirty = new Set(live.current.marks.map((m) => m.para));
    // paragraphs that LOST all their marks need a rebuild too — tracked simply
    for (let i = 0; i < paras.current.length; i++) {
      const hasDom = paras.current[i]?.querySelector("[data-hl]");
      if (dirty.has(i) || hasDom) rebuildParagraph(i);
    }
    measureTicks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, dark]);

  /*
   * The bars are redrawn from the marks on every change and every resize, and
   * a pending wave plays on the bars this pass has just drawn.
   */
  useLayoutEffect(() => {
    paras.current.forEach((p, i) => {
      const layer = layers.current[i];
      if (p && layer) drawBars(p, layer);
    });

    if (!wave || wave.nonce === played.current) return;
    played.current = wave.nonce;
    if (reduce) return;
    const mark = live.current.marks.find((m) => m.id === wave.id);
    const p = mark ? paras.current[mark.para] : null;
    const layer = mark ? layers.current[mark.para] : null;
    if (!mark || !p || !layer) return;
    playWave(
      p,
      layer,
      mark.id,
      wave.from,
      paint(wave.hue, dark),
      HUES[wave.hue].swatch,
      false,
      wave.under,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, wave, dark]);

  /* ---------------- the reader layer ------------------ */

  /**
   * Resolve every reader mark onto the live text and draw its underline.
   *
   * Nothing is wrapped: the mark becomes a Range, and the boxes come from that.
   * Wrapping would fight the engine that splits the same text nodes for your own
   * marks, and two writers to one text node is where that ends badly.
   */
  const paintReader = useCallback(() => {
    const list = readerMarksRef.current;
    const parasNow = paras.current;
    const resolved: ResolvedReaderMark[] = [];

    if (list.length && parasNow.length) {
      const full = parasNow.map((_, i) => textOf(i)).join("");
      for (const mark of list) {
        const index = nthIndexOf(full, mark.quote, mark.occurrence);
        if (index === -1) continue; // lost anchor: stays hidden, like your own
        let acc = 0;
        for (let para = 0; para < parasNow.length; para++) {
          const len = textOf(para).length;
          if (index < acc + len) {
            const range = rangeWithin(
              parasNow[para]!,
              index - acc,
              index - acc + mark.quote.length,
            );
            if (range) resolved.push({ mark, para, range });
            break;
          }
          acc += len;
        }
      }
    }

    const byPara = new Map<number, { id: number; rects: DOMRect[] }[]>();
    for (const item of resolved) {
      const boxes = Array.from(item.range.getClientRects());
      if (!boxes.length) continue;
      const bucket = byPara.get(item.para) ?? [];
      bucket.push({ id: item.mark.id, rects: boxes });
      byPara.set(item.para, bucket);
    }

    readerLayers.current.forEach((layer) => layer.replaceChildren());
    for (const [para, bucket] of byPara) {
      const p = parasNow[para];
      const layer = readerLayers.current[para];
      if (p && layer) drawReaderBars(p, layer, bucket);
    }
    readerSpans.current = resolved;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef]);

  // The reader layer follows the text: your own marks rewrite it, the theme
  // repaints it, and the panel resize moves it.
  useLayoutEffect(() => {
    paintReader();
  }, [readerMarks, marks, dark, paintReader]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => paintReader());
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef, paintReader]);

  /**
   * A click on a reader mark opens its count.
   *
   * The boxes are measured **now**, never cached. `getClientRects` answers in
   * viewport coordinates, and the reader restores the saved scroll position just
   * after the layer paints — so any box stored at paint time is already wrong by
   * the time a reader clicks, and the hit test misses every time. The Range is
   * DOM-anchored, so it survives scrolling and re-measures correctly.
   *
   * Hit-tested at all because the dotted rule paints behind the text: the click
   * target is the text, never the rule.
   */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const click = (event: MouseEvent) => {
      const { clientX: x, clientY: y } = event;
      for (const item of readerSpans.current) {
        const boxes = Array.from(item.range.getClientRects());
        if (
          !boxes.some(
            (r) => x >= r.left && x <= r.right && y >= r.top - 2 && y <= r.bottom + 2,
          )
        )
          continue;
        const first = boxes[0]!;
        const above = first.bottom + READER_POP_HEIGHT > window.innerHeight;
        setOpen(null);
        setReaderPop({
          mark: item.mark,
          left: Math.max(8, Math.min(first.left, window.innerWidth - 296)),
          top: above ? first.top - 8 : first.bottom + 8,
          above,
        });
        return;
      }
    };
    container.addEventListener("click", click);
    return () => container.removeEventListener("click", click);
  }, [containerRef]);

  // Dismissal is on pointerdown, which arrives before the click that opens the
  // popover: on click, one gesture would close what it had just opened.
  useEffect(() => {
    if (!readerPop) return;
    const down = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.("[data-reader-pop]")) return;
      setReaderPop(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReaderPop(null);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
    };
  }, [readerPop]);

  // Bars follow the panel's own size (the resize handle moves the text).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      paras.current.forEach((p, i) => {
        const layer = layers.current[i];
        if (p && layer) drawBars(p, layer);
      });
      measureTicks();
    });
    observer.observe(container);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- locating stored marks ------------------ */

  // Server anchors (quote + occurrence in full article text) → para + offsets.
  const incoming = controlledMarks ?? initialMarks;
  const incomingKey = JSON.stringify(incoming);
  const locatedKey = useRef("");

  useEffect(() => {
    if (incomingKey === locatedKey.current) return;
    locatedKey.current = incomingKey;
    const full = paras.current.map((_, i) => textOf(i)).join("");
    const located: Mark[] = [];
    for (const stored of incoming) {
      const index = nthIndexOf(full, stored.quote, stored.occurrence);
      if (index === -1) continue; // anchor lost — stays hidden, never deleted
      let acc = 0;
      for (let para = 0; para < paras.current.length; para++) {
        const len = textOf(para).length;
        if (index < acc + len) {
          located.push({
            id: stored.id,
            rowId: stored.rowId,
            para,
            start: index - acc,
            end: index - acc + stored.quote.length,
            hue: stored.hue,
          });
          break;
        }
        acc += len;
      }
    }
    nextId.current = Math.max(1, ...incoming.map((m) => m.id)) + 1;
    setMarks(located);
  }, [incomingKey, incoming]);

  // Emit anchors after every internal change. The parent can store them or
  // feed them back through `marks`; its own echo is ignored by the effect above.
  const lastEmit = useRef("");
  useEffect(() => {
    if (!onMarksChange) return;
    const full = paras.current.map((_, i) => textOf(i)).join("");
    const next = marks.map((mark) => {
      const quote = textOf(mark.para).slice(mark.start, mark.end);
      const startGlobal =
        paras.current.slice(0, mark.para).reduce((n, _, i) => n + textOf(i).length, 0) + mark.start;
      return {
        id: mark.id,
        quote,
        occurrence: full.slice(0, startGlobal).split(quote).length - 1,
        hue: mark.hue,
      };
    });
    const key = JSON.stringify(next);
    if (key === lastEmit.current) return;
    lastEmit.current = key;
    onMarksChange(next);
  }, [marks, onMarksChange]);

  /* ---------------- reading a selection ------------------ */

  const readSelection = useTextSelection({
    containerRef,
    paragraphs: paras,
    wordSelect,
  });

  const read = useCallback((): Pop | null => {
    const selection = readSelection();
    if (!selection) return null;
    const { para, start, end, anchor } = selection;

    const same = live.current.marks.find(
      (m) => m.para === para && m.start === start && m.end === end,
    );
    if (same)
      return {
        kind: "edit",
        id: same.id,
        viaKey: false,
        anchor: anchorForMark(same.id),
      };

    if (!anchor()) return null;
    return { kind: "new", para, start, end, anchor };
  }, [anchorForMark, readSelection]);

  /* The same pointup/selectionchange pairing as the original. */
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !editable) return;
    let pressing = false;
    let timer = 0;

    const check = () => {
      const next = read();
      if (next) setOpen(next);
    };
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (pop.current?.contains(t)) return;
      if (live.current.open) {
        setOpen(null);
        // A stale selection would reopen the palette on pointerup.
        window.getSelection()?.removeAllRanges();
      }
      pressing = container.contains(t);
      wordSelect.current = e.detail >= 2;
    };
    const up = () => {
      if (!pressing) return;
      pressing = false;
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 0);
    };
    const changed = () => {
      // Not gated on `pressing`. On a phone, selecting text is a long press
      // and then dragging two handles, and the handles fire no pointerup, so
      // the flag stays down and the palette never opens. selectionchange is
      // the one signal that always arrives.
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 180);
    };

    document.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up);
    // A cancelled gesture must clear the flag too, or one interrupted touch
    // would leave it down for the rest of the session.
    window.addEventListener("pointercancel", up);
    document.addEventListener("selectionchange", changed);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.removeEventListener("selectionchange", changed);
    };
  }, [editable, containerRef, read]);

  const close = useCallback((restore: boolean) => {
    const was = live.current.open;
    setOpen(null);
    if (restore && was?.kind === "edit" && was.viaKey) {
      paras.current[live.current.marks.find((m) => m.id === was.id)?.para ?? -1]
        ?.querySelector<HTMLElement>(`[data-hl="${was.id}"]`)
        ?.focus({ preventScroll: true });
    }
  }, []);

  /* ---------------- actions ------------------ */

  const request = (id: number, from: Paint, hue: number, under: Under[] = []) => {
    nonce.current += 1;
    setWave({ id, from, under, hue, nonce: nonce.current });
  };

  const pick = (hue: number) => {
    const current = live.current.open;
    if (!current) return;

    if (current.kind === "new") {
      const { para, start, end } = current;
      const text = textOf(para);
      const quote = text.slice(start, end);
      const id = nextId.current++;
      const under = live.current.marks
        .filter((m) => m.para === para && m.start < end && m.end > start)
        .map((m) => ({
          start: Math.max(m.start, start),
          end: Math.min(m.end, end),
          paint: paint(m.hue, dark),
        }));

      // article-wide occurrence, for the stored anchor
      const full = paras.current.map((_, i) => textOf(i)).join("");
      const startGlobal =
        paras.current.slice(0, para).reduce((n, _, i) => n + textOf(i).length, 0) + start;
      const occurrence = full.slice(0, startGlobal).split(quote).length - 1;

      window.getSelection()?.removeAllRanges();
      const survivors = cut(live.current.marks, para, text, start, end, () => nextId.current++);
      // A mark this one swallowed whole is gone from the page, so it has to be
      // gone from the library too. `cut` only returns what survives; leaving the
      // dropped mark's row behind means the next sync pulls it back and the
      // reader is left with two marks over one span, which no gesture can make.
      for (const m of live.current.marks) {
        if (m.para !== para || m.end <= start || m.start >= end) continue;
        if (survivors.some((s) => s.id === m.id)) continue;
        if (m.rowId) onDelete?.(m.rowId);
      }
      setMarks([...survivors, { id, para, start, end, hue }]);
      request(id, { ink: base(para), wash: CLEAR }, hue, under);
      setOpen({ kind: "edit", id, viaKey: false, anchor: anchorForMark(id) });

      // Persistence never blocks the wave; the row id lands when it lands.
      const before = text.slice(Math.max(0, start - 40), start);
      const after = text.slice(end, end + 40);
      onCreate?.({ quote, prefix: before, suffix: after, occurrence, hue })?.then((rowId) => {
        if (rowId === null || rowId === undefined) return;
        setMarks((all) => all.map((m) => (m.id === id ? { ...m, rowId } : m)));
      });
    } else {
      const mark = live.current.marks.find((m) => m.id === current.id);
      if (!mark) return;
      setMarks((all) => all.map((m) => (m.id === mark.id ? { ...m, hue } : m)));
      request(mark.id, paint(mark.hue, dark), hue);
      if (mark.rowId) onRecolor?.(mark.rowId, hue);
    }
    setSaid(`Highlighted in ${HUES[hue].name}`);
  };

  const remove = () => {
    if (open?.kind !== "edit") return;
    const mark = live.current.marks.find((m) => m.id === open.id);
    if (!mark) return;
    close(false);
    setSaid("Highlight removed");
    const drop = () => {
      setMarks((all) => all.filter((m) => m.id !== mark.id));
      if (mark.rowId) onDelete?.(mark.rowId);
    };
    const p = paras.current[mark.para];
    const layer = layers.current[mark.para];
    if (reduce || !p || !layer) return drop();
    const ms = playWave(
      p,
      layer,
      mark.id,
      paint(mark.hue, dark),
      { ink: base(mark.para), wash: CLEAR },
      HUES[mark.hue].swatch,
      true,
      [],
      REMOVE_MS,
    );
    window.setTimeout(drop, ms);
  };

  /** the words the open palette is about — a fresh selection or a stored mark */
  const shareable = (): { quote: string; context: string } | null => {
    const current = live.current.open;
    if (!current) return null;
    if (current.kind === "new") {
      const context = textOf(current.para);
      const quote = context.slice(current.start, current.end);
      return quote.trim() ? { quote, context } : null;
    }
    const mark = live.current.marks.find((m) => m.id === current.id);
    if (!mark) return null;
    const context = textOf(mark.para);
    const quote = context.slice(mark.start, mark.end);
    return quote.trim() ? { quote, context } : null;
  };

  /** The live selection, or the open mark itself — what a permalink names. */
  const permalinkRange = (): Range | null => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount) return sel.getRangeAt(0);
    const current = live.current.open;
    if (current?.kind !== "edit") return null;
    const span = containerRef.current?.querySelector<HTMLElement>(`[data-hl="${current.id}"]`);
    if (!span) return null;
    const range = document.createRange();
    range.selectNode(span);
    return range;
  };

  const openMark = (id: number, viaKey: boolean) => {
    if (!editable) return;
    if (!viaKey && !window.getSelection()?.isCollapsed) return;
    setOpen({ kind: "edit", id, viaKey, anchor: anchorForMark(id) });
  };

  // Clicks on marks open the palette on them (event delegation on the stage).
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !editable) return;
    const click = (e: MouseEvent) => {
      const target = (e.target as Element).closest<HTMLElement>("[data-hl]");
      if (target) openMark(Number(target.dataset.hl), false);
    };
    const key = (e: Event) => {
      const ke = e as globalThis.KeyboardEvent;
      if (ke.key !== "Enter" && ke.key !== " ") return;
      const target = (ke.target as Element).closest<HTMLElement>("[data-hl]");
      if (target) {
        ke.preventDefault();
        openMark(Number(target.dataset.hl), true);
      }
    };
    container.addEventListener("click", click);
    container.addEventListener("keydown", key);
    return () => {
      container.removeEventListener("click", click);
      container.removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, containerRef, marks, open]);

  // A palette opened from the keyboard takes focus to its current colour.
  useEffect(() => {
    if (open?.kind !== "edit" || !open.viaKey) return;
    pop.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }, [open]);

  const focusPara =
    open?.kind === "new"
      ? open.para
      : open
        ? (marks.find((m) => m.id === open.id)?.para ?? null)
        : null;

  // Dim non-focused paragraphs while a palette is open.
  useEffect(() => {
    paras.current.forEach((p, i) => {
      p.classList.toggle("opacity-35", focusPara !== null && focusPara !== i);
      p.classList.toggle("transition-opacity", true);
      p.classList.toggle("duration-200", true);
    });
  }, [focusPara]);

  const current = open?.kind === "edit" ? marks.find((m) => m.id === open.id) : undefined;
  const ordered = [...marks].sort((a, b) => a.para - b.para || a.start - b.start);

  if (!editable && ordered.length === 0) return null;

  const selectMark = (id: number) => {
    const mark = live.current.marks.find((m) => m.id === id);
    if (!mark) return;
    window.getSelection()?.removeAllRanges();
    setOpen({ kind: "edit", id, viaKey: false, anchor: anchorForMark(id) });
    request(id, paint(mark.hue, dark), mark.hue);
  };

  const value: HighlightContextValue = {
    open,
    marks,
    current,
    ordered,
    said,
    setSaid,
    close,
    pick,
    remove,
    selectMark,
    shareable,
    permalinkRange,
    onShareQuote,
    onCopyLink,
    panelRef: pop,
    textOf,
  };

  return (
    <HighlightContext.Provider value={value}>
      {children ?? <HighlightToolbar />}
      {readerPop
        ? createPortal(
            // Portalled, because `fixed` is only viewport-fixed while no ancestor
            // has a transform. The reader sits inside resizable panels and, on a
            // phone, inside a sheet; both are free to grow one later.
            <div
              data-reader-pop
              role="dialog"
              aria-label="Highlights from other readers"
              className="fixed z-[var(--z-drop)] w-[288px] rounded-[var(--radius-card)] border border-border bg-popover p-3 text-popover-foreground shadow-[var(--shadow-popover)]"
              style={{
                left: readerPop.left,
                top: readerPop.top,
                transform: readerPop.above ? "translateY(-100%)" : undefined,
              }}
            >
              <p className="type-caption font-medium text-foreground">
                {readerPop.mark.readers === 1
                  ? "1 reader highlighted this"
                  : `${readerPop.mark.readers} readers highlighted this`}
              </p>
              {readerPop.mark.handles.length ? (
                <p className="mt-0.5 type-caption text-faint-foreground">
                  {readerPop.mark.handles.map((handle) => `@${handle}`).join(", ")}
                </p>
              ) : null}
              {onToggleReaderMarks ? (
                <button
                  type="button"
                  onClick={() => {
                    setReaderPop(null);
                    onToggleReaderMarks();
                  }}
                  className="mt-2.5 type-caption text-faint-foreground underline decoration-border underline-offset-2 hover:text-foreground"
                >
                  Hide highlights from other readers
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </HighlightContext.Provider>
  );
}

/** index of the `occurrence`-th appearance of `quote` in `text`, or -1 */
function nthIndexOf(text: string, quote: string, occurrence: number): number {
  let seen = 0;
  let at = -1;
  while (seen <= occurrence) {
    at = text.indexOf(quote, at + 1);
    if (at === -1) return -1;
    seen++;
  }
  return at;
}

/**
 * A Range over `[start, end)` of an element's own text, walked across whatever
 * nodes the engine has split it into. Null when the run is empty or runs past
 * the element.
 */
function rangeWithin(para: HTMLElement, start: number, end: number): Range | null {
  if (end <= start) return null;
  const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let acc = 0;
  let began = false;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node as Text;
    const next = acc + text.data.length;
    if (!began && start >= acc && start < next) {
      range.setStart(text, start - acc);
      began = true;
    }
    if (began && end <= next) {
      range.setEnd(text, end - acc);
      return range;
    }
    acc = next;
  }
  return null;
}

export {
  HighlightActions,
  HighlightColors,
  HighlightList,
  HighlightToolbar,
} from "./highlight-toolbar";
export { useHighlight } from "./highlight-context";
