import { fromMarkdown } from "mdast-util-from-markdown";
import { toString } from "mdast-util-to-string";
import { countWords, lineOf } from "@curio/core/platform/text";
import type { Heading, Root } from "mdast";

/**
 * A book's markdown into its chapters.
 *
 * A chapter is a heading and everything under it. The split follows a markdown
 * parse, so a `#` inside a code block is not mistaken for a chapter.
 *
 * Which heading level holds the chapters varies by how the book was made. A
 * converted EPUB usually opens with the title at `#` and puts the chapters at
 * `##`; some books put the chapters at `#` and nothing above them. Hardcoding
 * one level turns every book made the other way into a single chapter, so the
 * level is found rather than assumed.
 *
 * Some books have no usable headings at all; those import as one chapter. The
 * EPUB spine cannot replace this split on its own: the converter hands back one
 * markdown blob, and the spine is a page list that includes the cover and the
 * title page. Splitting by it would mean converting each page's HTML with a
 * second converter.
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

/** Letters and digits only, so a title is the same title however it is set. */
function bare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Whether a level is the book printing its own name, not a set of chapters.
 *
 * A converted book says its title more than once — the cover, the title page,
 * the running head — and one of them is often cut short ("Frankenstein;" above
 * "Frankenstein; or, The modern Prometheus"). Set beside real chapter headings
 * they read as two chapters; read together they are one title said twice.
 */
function isRepeatedTitle(headings: string[]): boolean {
  if (headings.length < 2) return false;
  const title = bare(headings[0]!);
  if (!title) return false;
  return headings.slice(1).every((heading) => {
    const other = bare(heading);
    if (!other) return false;
    return other === title || other.startsWith(title) || title.startsWith(other);
  });
}

/**
 * The heading level a book's chapters sit at, or null when it has none.
 *
 * A chapter is a thing there are several of, so the chapters are at the
 * shallowest level that repeats — once the level that is only the book's own
 * name is set aside. Taking the level with the most headings instead fails the
 * common shape of a title at `#` and subheadings at `##`, where the subheadings
 * outnumber the chapters and the book becomes its own table of contents.
 *
 * A book whose headings never repeat has one chapter, and it is that heading.
 */
function chapterDepth(root: Root): number | null {
  const byLevel = new Map<number, string[]>();
  for (const node of root.children) {
    if (node.type !== "heading") continue;
    const list = byLevel.get(node.depth);
    if (list) list.push(toString(node));
    else byLevel.set(node.depth, [toString(node)]);
  }
  const depths = [...byLevel.keys()].sort((a, b) => a - b);
  for (const depth of depths) {
    const headings = byLevel.get(depth)!;
    if (headings.length >= 2 && !isRepeatedTitle(headings)) return depth;
  }
  return depths[0] ?? null;
}

/**
 * The chapters of a book's markdown, in order.
 *
 * Text before the first chapter heading becomes a chapter with no title, so a
 * preface is not lost. When there is no heading at all, the whole text is one
 * chapter.
 */
export function chaptersFromMarkdown(markdown: string): Chapter[] {
  const root: Root = fromMarkdown(markdown);
  const depth = chapterDepth(root);

  if (depth === null) {
    const only = chapterOf(markdown, 0, markdown.length, "");
    return only ? [only] : [];
  }

  const heads = root.children.filter(
    (node): node is Heading => node.type === "heading" && node.depth === depth,
  );

  const chapters: Chapter[] = [];
  const first = heads[0]?.position?.start.offset ?? 0;
  if (first > 0) {
    const lead = chapterOf(markdown, 0, first, "");
    if (lead) chapters.push(lead);
  }
  for (let i = 0; i < heads.length; i++) {
    const start = heads[i]!.position?.start.offset ?? 0;
    const end = heads[i + 1]?.position?.start.offset ?? markdown.length;
    const chapter = chapterOf(markdown, start, end, toString(heads[i]!));
    if (chapter) chapters.push(chapter);
  }
  return chapters;
}

/**
 * Whether a chapter carries anything to read at all.
 *
 * A title page is a heading and nothing else: the book's own name, a by-line,
 * an edition note, a rule. The heading rules above cannot see it, because the
 * front matter is usually untitled — the title is what the first heading is,
 * not what the first chapter is called.
 */
function hasProse(chapter: Chapter): boolean {
  const body = chapter.markdown
    .split("\n")
    .filter((line) => {
      const text = line.trim();
      if (!text) return false;
      if (/^#{1,6}\s/.test(text)) return false;
      if (/^([-*_]\s*){3,}$/.test(text)) return false;
      return true;
    })
    .join(" ")
    .trim();
  return body.length > 0;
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
    // A page with nothing to read on it is a title page however it is titled:
    // no heading rule catches an untitled one, and no rule should try.
    if (!hasProse(chapter)) return false;
    return true;
  });
}
