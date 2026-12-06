import { Marked } from "marked";
import { markedTerminal } from "marked-terminal";

/**
 * Markdown → terminal.
 *
 * The agent answers in markdown and the library is markdown, so this is the one
 * place that turns it into something a person reads. Headings, bold, lists,
 * code, blockquotes, links and tables all come through `marked-terminal`.
 *
 * Width is clamped: a reflow at 80 columns reads well in a wide terminal and
 * still fits a narrow one.
 */

const width = Math.min(process.stdout.columns || 80, 100);

const marked = new Marked();
marked.use(
  markedTerminal({
    width,
    reflowText: true,
    tab: 2,
  }),
);

export function renderMarkdown(markdown: string): string {
  const out = marked.parse(markdown);
  return (typeof out === "string" ? out : markdown).trimEnd();
}

/**
 * One clean line from markdown, for a search excerpt.
 *
 * A passage is a slice of a document, so it can start mid-list or mid-quote.
 * Rendering it would show dangling markers; stripping reads better in a list of
 * results. Real rendering is what `read` is for.
 */
export function excerpt(markdown: string, max = 240): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

/**
 * Render a streamed markdown answer a block at a time.
 *
 * The model sends tokens, not blocks, so re-rendering everything on each token
 * would flicker. This holds the unfinished tail and renders each block once,
 * when a blank line closes it. The result streams and still gets full markdown.
 */
export class MarkdownStream {
  private buffer = "";

  push(chunk: string): void {
    this.buffer += chunk;
    const blocks = this.buffer.split(/\n{2,}/);
    this.buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      if (!block.trim()) continue;
      process.stdout.write(`${renderMarkdown(block)}\n\n`);
    }
  }

  flush(): void {
    if (this.buffer.trim()) process.stdout.write(`${renderMarkdown(this.buffer)}\n`);
    this.buffer = "";
  }
}
