/**
 * Text helpers shared across domains. Small and general, so they belong to the
 * platform, not to any one domain.
 */

/** URL- and handle-safe: lowercase, alphanumerics and single dashes. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The 1-based line a character offset falls on. */
export function lineOf(text: string, offset: number): number {
  let line = 1;
  const end = Math.min(offset, text.length);
  for (let i = 0; i < end; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** How many words a passage of text holds. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Text with any markup taken off: tags dropped and the entities a description
 * or a title commonly carries resolved. For a blurb, never for a page.
 */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** The lines from `startLine` to `endLine`, both 1-based and inclusive. */
export function sliceLines(text: string, startLine: number, endLine: number): string {
  return text.split("\n").slice(startLine - 1, endLine).join("\n");
}
