/**
 * What a book file is.
 *
 * One definition, because three places ask the same question: the picker that
 * offers it, the drop that takes it, and the check that a dropped file is one.
 * A file name is the reliable half — a browser does not always know an EPUB's
 * media type — and the type is the fallback for a file that was renamed.
 */

/** What the picker offers. */
export const EPUB_ACCEPT = ".epub,application/epub+zip";

/** Whether a file is a book Curio can read. */
export function isEpub(file: File): boolean {
  return file.name.toLowerCase().endsWith(".epub") || file.type === "application/epub+zip";
}
