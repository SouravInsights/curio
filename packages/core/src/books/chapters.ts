import { fromMarkdown } from "mdast-util-from-markdown";
import { toString } from "mdast-util-to-string";
import type { Heading, Root } from "mdast";

/**
 * A book's markdown into its chapters.
 *
 * A chapter is a top-level heading and everything under it. The boundaries come
 * from a markdown parse, not a line scan, so a `#` inside a fenced block is not
 * a chapter. This is a structural split of the book's own headings, not semantic
 * chunking: the chapter is the unit the reader navigates by.
 *
 * A book whose chapters sit at another level, or whose headings are unreliable,
 * is why the converter is one seam. The EPUB spine is the fallback.
 */

export interface Chapter {
  /** The heading text, without the marker. */
  title: string;
  /** The chapter body, its heading included. */
  markdown: string;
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
    const body = markdown.trim();
    return body ? [{ title: "", markdown: body }] : [];
  }

  const chapters: Chapter[] = [];
  for (let i = 0; i < heads.length; i++) {
    const start = heads[i]!.position?.start.offset ?? 0;
    const end = heads[i + 1]?.position?.start.offset ?? markdown.length;
    const body = markdown.slice(start, end).trim();
    if (body) chapters.push({ title: toString(heads[i]!), markdown: body });
  }
  return chapters;
}
