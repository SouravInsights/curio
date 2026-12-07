import { fromMarkdown } from "mdast-util-from-markdown";
import { toString } from "mdast-util-to-string";
import { countWords, lineOf } from "@curio/core/platform/text";
import type { Heading, Root } from "mdast";

/**
 * A book's markdown into its chapters.
 *
 * A chapter is a top-level heading and everything under it. The split follows a
 * markdown parse, so a `#` inside a code block is not mistaken for a chapter.
 *
 * Some books put their chapters at a different heading level, or have no usable
 * headings at all. That is why the converter is one file: the EPUB spine is the
 * fallback.
 */

export interface Chapter {
  /** The heading text, without the marker. Empty for front matter. */
  title: string;
  /** The chapter body, its heading included. */
  markdown: string;
  /** 1-based, inclusive lines into the book's markdown. */
  startLine: number;
  endLine: number;
}

/** The chapter a slice of markdown is, with the lines it occupies. */
function chapterOf(markdown: string, start: number, end: number, title: string): Chapter | null {
  const body = markdown.slice(start, end);
  const trimmed = body.trim();
  if (!trimmed) return null;
  // The heading may not begin at the start of its line; the lead and tail keep
  // the line span on the text itself, so a slice of those lines is the chapter.
  const lead = start + (body.length - body.trimStart().length);
  const tail = start + body.trimEnd().length;
  return {
    title,
    markdown: trimmed,
    startLine: lineOf(markdown, lead),
    endLine: lineOf(markdown, Math.max(lead, tail - 1)),
  };
}

/**
 * The chapters of a book's markdown, in order.
 *
 * Text before the first heading becomes a chapter with no title, so a preface is
 * not lost. When there is no heading at all, the whole text is one chapter.
 */
export function chaptersFromMarkdown(markdown: string): Chapter[] {
  const root: Root = fromMarkdown(markdown);
  const heads = root.children.filter(
    (node): node is Heading => node.type === "heading" && node.depth === 1,
  );

  if (heads.length === 0) {
    const only = chapterOf(markdown, 0, markdown.length, "");
    return only ? [only] : [];
  }

  const chapters: Chapter[] = [];
  for (let i = 0; i < heads.length; i++) {
    const start = heads[i]!.position?.start.offset ?? 0;
    const end = heads[i + 1]?.position?.start.offset ?? markdown.length;
    const chapter = chapterOf(markdown, start, end, toString(heads[i]!));
    if (chapter) chapters.push(chapter);
  }
  return chapters;
}

/**
 * A book's chapters, with the parts that are not chapters left out.
 *
 * A converted book carries front matter: its title page, its own table of
 * contents, and dividers like a lone "I" before a part. None of those is
 * something to read, and all of them are noise in a list of chapters. A title
 * page is dropped only when it is short and carries the book's own title, so a
 * real first chapter is never mistaken for one.
 */
export function cleanChapters(chapters: Chapter[], bookTitle: string): Chapter[] {
  const title = bookTitle.trim().toLowerCase();
  return chapters.filter((chapter, index) => {
    const heading = chapter.title.trim();
    const words = countWords(chapter.markdown);
    // The book's own contents page duplicates the one the reader builds.
    if (/^(table of\s+)?contents$/i.test(heading)) return false;
    // A part divider: a bare number, or "Part I", with no text under it.
    if (words < 20 && (/^(part\s+)?[ivxlcdm]+\.?$/i.test(heading) || /^part\b/i.test(heading))) {
      return false;
    }
    // The title page, when the book opens on its own title and almost nothing.
    if (index === 0 && title && words < 120 && heading.toLowerCase() === title) return false;
    return true;
  });
}
