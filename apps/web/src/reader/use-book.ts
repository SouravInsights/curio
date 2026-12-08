"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { sliceLines } from "@curio/core/platform/text";
import type { BookSection } from "@/data/api";

/**
 * The chapter a book is on.
 *
 * A book is one document and many chapters, and the reader shows one at a time.
 * This decides which: it opens at the chapter the reader left off in, follows
 * their jumps, and hands back that chapter's text.
 */

/** The chapter a line falls in. The first, when the line is past the end. */
function chapterAt(sections: BookSection[], line: number): number {
  const at = sections.findIndex((section) => line >= section.startLine && line <= section.endLine);
  return at === -1 ? 0 : at;
}

export interface Book {
  /** Which chapter, from zero. */
  index: number;
  count: number;
  current: BookSection | undefined;
  /** The chapter's text. Empty until the book and its chapters are here. */
  text: string;
  /** How far into the book this chapter begins, 0–100. */
  percent: number;
  /** The book's lines, so a position can be told as one number for the whole book. */
  total: number;
  open: (index: number) => void;
  next: () => void;
  previous: () => void;
}

export function useBook(
  markdown: string,
  sections: BookSection[],
  startPercent: number,
  docId: number,
): Book {
  const lines = useMemo(() => markdown.split("\n"), [markdown]);
  const total = lines.length;
  const [index, setIndex] = useState(0);
  // Where the reader left off is read once, when the chapters first arrive: the
  // stored position moves as they read, and re-reading it would drag them back.
  const opened = useRef<number | null>(null);

  useEffect(() => {
    if (!sections.length || opened.current === docId) return;
    opened.current = docId;
    const line = startPercent > 0 ? Math.round((startPercent / 100) * total) : 1;
    setIndex(chapterAt(sections, line));
  }, [sections, total, startPercent, docId]);

  const current = sections[index];
  const text = current ? sliceLines(markdown, current.startLine, current.endLine) : "";
  const percent = current && total > 0 ? Math.round((current.startLine / total) * 100) : 0;

  return {
    index,
    count: sections.length,
    current,
    text,
    percent,
    total,
    open: setIndex,
    next: () => setIndex((at) => Math.min(at + 1, sections.length - 1)),
    previous: () => setIndex((at) => Math.max(at - 1, 0)),
  };
}
