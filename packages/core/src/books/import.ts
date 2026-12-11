import { createHash } from "node:crypto";
import {
  CONVERTER_VERSION,
  convertToMarkdown,
  formatOf,
  type ConvertError,
} from "@curio/core/adapters/convert";
import { chaptersFromMarkdown, cleanChapters } from "@curio/core/books/chapters";
import { saveCover } from "@curio/core/books/covers";
import { readBookMetadata } from "@curio/core/books/metadata";
import { saveSections } from "@curio/core/books/sections";
import { addDocument } from "@curio/core/ingest/add";
import { countWords, plainText } from "@curio/core/platform/text";

/**
 * A book file into the library.
 *
 * The file's bytes become markdown, the markdown becomes chapters, and both go
 * into the library. No model runs. The text is stored here, and reading it needs
 * no key.
 *
 * The book's identity comes from its text, so importing the same file twice
 * finds the row rather than making a second one.
 */

export type ImportBookResult =
  | { ok: true; id: number; created: boolean; chapters: number; words: number }
  | { ok: false; reason: ConvertError };

export async function importBook(
  libraryId: number,
  input: { bytes: Uint8Array; title?: string; author?: string; origin?: string },
): Promise<ImportBookResult> {
  const converted = await convertToMarkdown(input.bytes);
  if (!converted.ok) return converted;

  // The file's own byline: the cover, the publisher, the year. Only an EPUB has
  // one, so the file is read a second time only when the converter sees an EPUB.
  // Best effort: a file the parser cannot open still imports, with the title
  // from its text.
  const meta = formatOf(input.bytes) === "epub" ? await readBookMetadata(input.bytes) : {};

  // A converted EPUB keeps empty anchors where the book linked to itself; they
  // are not text, and the reader escapes raw HTML so they print as garbage.
  const markdown = converted.markdown.replace(/<a\s+id="[^"]*"\s*>\s*<\/a>/gi, "");
  const found = chaptersFromMarkdown(markdown);
  const title = meta.title || found[0]?.title || input.title || "Book";
  const chapters = cleanChapters(found, title);
  // The book is the file, not the text we made of it. Hashing the markdown
  // meant a converter or cleanup change rewrote every book's identity, so the
  // same book arrived again as a second one. The bytes never move.
  const file = createHash("sha256").update(input.bytes).digest("hex");
  const hash = createHash("sha256").update(markdown).digest("hex");
  const words = countWords(markdown);

  const { id, created } = await addDocument(libraryId, {
    kind: "book",
    externalId: `book:${file}`,
    title,
    author: meta.author || input.author,
    description: meta.description ? plainText(meta.description).slice(0, 600) : undefined,
    publisher: meta.publisher,
    publishedYear: meta.publishedYear,
    language: meta.language,
    isbn: meta.isbn,
    markdown,
    origin: input.origin ?? "import",
    readStatus: "ok",
    wordCount: words,
    contentHash: hash,
    converterVersion: CONVERTER_VERSION,
  });

  if (meta.cover) await saveCover(id, meta.cover);

  const sections = await saveSections(id, chapters);
  return { ok: true, id, created, chapters: sections, words };
}
