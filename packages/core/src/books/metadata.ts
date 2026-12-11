import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { initEpubFile, type EpubFile, type ManifestItem } from "@lingo-reader/epub-parser";

/**
 * An EPUB's own cover and byline: the publisher, the year, the author, and the
 * image the designer made for the front.
 *
 * The parser is the EPUB library (`@lingo-reader/epub-parser`); the vendor is
 * named here and nowhere else. Cover resolution follows the three conventions
 * the format grew over time — the EPUB 3 `cover-image` manifest property, the
 * EPUB 2 `<meta name="cover">` id, and the guide's `cover` page — then falls
 * back to a filename that says "cover", then to the first image in the book.
 *
 * The parser unpacks a book's images to a scratch directory as a side effect of
 * initializing. That directory is ours and temporary, and it is removed before
 * this function returns. Reading the cover means reading the file the parser
 * already wrote, whose name is the manifest href with its slashes flattened.
 */

/** The cover image, in the format the book carried it. */
export interface BookCover {
  mediaType: string;
  data: Uint8Array;
}

export interface BookMetadata {
  title?: string;
  author?: string;
  publisher?: string;
  /** The publication year, when the book names a parseable one. */
  publishedYear?: number;
  language?: string;
  isbn?: string;
  description?: string;
  cover?: BookCover;
}

const IMAGE_TYPES = /^image\//;
const COVER_PAGE_TYPES = /(xhtml|html)/;

/** A cover image's media type from its extension, for a file with no manifest entry. */
function mediaTypeOf(href: string): string {
  const ext = href.slice(href.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "gif") return "image/gif";
  if (ext === "webp") return "image/webp";
  if (ext === "svg") return "image/svg+xml";
  return "application/octet-stream";
}

/** The scratch path the parser writes a manifest item to. */
function savedPath(resourceSaveDir: string, href: string): string {
  return join(resourceSaveDir, href.replace(/\//g, "_"));
}

/**
 * Read the image a cover page points at.
 *
 * A cover is frequently an XHTML page holding one `<img>`, not the image
 * itself. `loadChapter` rewrites that image's src to the file the parser
 * already unpacked, which is exactly the bytes we want.
 */
async function coverFromPage(epub: EpubFile, id: string): Promise<BookCover | undefined> {
  let html: string;
  try {
    html = (await epub.loadChapter(id)).html;
  } catch {
    return undefined;
  }
  const src = html.match(/<img[^>]*\ssrc="([^"]+)"/i)?.[1];
  if (!src) return undefined;
  try {
    const data = readFileSync(src);
    return { mediaType: mediaTypeOf(src), data };
  } catch {
    return undefined;
  }
}

/** Read a manifest image item's unpacked bytes. */
function coverFromImage(
  resourceSaveDir: string,
  item: ManifestItem,
): BookCover | undefined {
  const direct = savedPath(resourceSaveDir, item.href);
  try {
    return { mediaType: item.mediaType || mediaTypeOf(item.href), data: readFileSync(direct) };
  } catch {
    // The parser may have flattened the name differently; fall back to a scan.
    const wanted = basename(item.href).replace(/[^a-z0-9.]+/gi, "_").toLowerCase();
    for (const name of readdirSync(resourceSaveDir)) {
      if (name.toLowerCase().endsWith(wanted)) {
        try {
          return { mediaType: item.mediaType || mediaTypeOf(name), data: readFileSync(join(resourceSaveDir, name)) };
        } catch {
          return undefined;
        }
      }
    }
    return undefined;
  }
}

/** The item to read the cover from, by the format's own conventions. */
async function findCover(
  epub: EpubFile,
  resourceSaveDir: string,
  metadata: { metas?: Record<string, string> },
): Promise<BookCover | undefined> {
  const manifest = epub.getManifest();
  const items = Object.values(manifest);

  /** Read whichever kind of item this is — an image, or a page holding one. */
  const read = async (item: ManifestItem | undefined): Promise<BookCover | undefined> => {
    if (!item) return undefined;
    if (IMAGE_TYPES.test(item.mediaType) || /\.(jpe?g|png|gif|webp|svg)$/i.test(item.href)) {
      return coverFromImage(resourceSaveDir, item);
    }
    if (COVER_PAGE_TYPES.test(item.mediaType) || /\.(x?html?|xhtml)$/i.test(item.href)) {
      return coverFromPage(epub, item.id);
    }
    return undefined;
  };

  // EPUB 3: the manifest says which item is the cover.
  const declared = items.find((item) => (item.properties ?? "").includes("cover-image"));
  const fromDeclared = await read(declared);
  if (fromDeclared) return fromDeclared;

  // EPUB 2: `<meta name="cover" content="<manifest id>">`, which the parser
  // collects under `metas`.
  const metaId = Object.entries(metadata.metas ?? {}).find(
    ([key]) => key.toLowerCase() === "cover",
  )?.[1];
  if (typeof metaId === "string") {
    const fromMeta = await read(manifest[metaId]);
    if (fromMeta) return fromMeta;
  }

  // The guide's cover reference, as a page or an image.
  const guideRef = epub.getGuide().find((ref) => ref.type === "cover");
  if (guideRef) {
    const resolved = epub.resolveHref(guideRef.href);
    const fromGuide = await read(resolved ? manifest[resolved.id] : undefined);
    if (fromGuide) return fromGuide;
  }

  // A filename that says "cover", then the first image in the spine's order.
  const named = items.find(
    (item) =>
      IMAGE_TYPES.test(item.mediaType) && /(^|[^a-z])cover([^a-z]|$)/i.test(basename(item.href)),
  );
  const firstName = items.find((item) => IMAGE_TYPES.test(item.mediaType));
  return (await read(named)) ?? (await read(firstName));
}

/** The author from the EPUB's creator list, its first author when it names several. */
function authorOf(metadata: { creator?: { contributor: string; role?: string }[] }): string | undefined {
  const author = metadata.creator?.find((entry) => entry.role === "aut") ?? metadata.creator?.[0];
  return author?.contributor?.trim() || undefined;
}

/** The ISBN or another identifier, from whichever identifier the book carries. */
function identifierOf(metadata: { identifier?: { id: string }; packageIdentifier?: { id: string } }): string | undefined {
  for (const id of [metadata.identifier?.id, metadata.packageIdentifier?.id]) {
    if (!id) continue;
    const isbn = id.match(/(?:isbn[:\s]*)?(97[89][\d-]{10,}|[\d-]{9}[\dXx])/);
    if (isbn) return isbn[1]!.replace(/-/g, "");
  }
  return undefined;
}

/** The publication year from the book's dates, picking the earliest stated one. */
function yearOf(dates: Record<string, string> | undefined): number | undefined {
  if (!dates) return undefined;
  const years = Object.values(dates)
    .map((value) => value.match(/\b(1\d{3}|20\d{2})\b/)?.[1])
    .filter((year): year is string => Boolean(year))
    .map(Number);
  return years.length ? Math.min(...years) : undefined;
}

/**
 * An EPUB file's metadata and cover. Never throws: a file the parser cannot
 * open answers with nothing, and the import continues with the title it found
 * in the text and a cover drawn from the title.
 */
export async function readBookMetadata(bytes: Uint8Array): Promise<BookMetadata> {
  const scratch = mkdtempSync(join(tmpdir(), "curio-book-"));
  let epub: EpubFile | undefined;
  try {
    epub = await initEpubFile(bytes, scratch);
    const metadata = epub.getMetadata() as unknown as Record<string, unknown> & {
      title?: string;
      publisher?: string;
      language?: string;
      description?: string;
      date?: Record<string, string>;
      creator?: { contributor: string; role?: string }[];
      metas?: Record<string, string>;
      identifier?: { id: string };
      packageIdentifier?: { id: string };
    };
    return {
      title: metadata.title?.trim() || undefined,
      author: authorOf(metadata),
      publisher: metadata.publisher?.trim() || undefined,
      publishedYear: yearOf(metadata.date),
      language: metadata.language?.trim() || undefined,
      isbn: identifierOf(metadata),
      description: metadata.description?.trim() || undefined,
      cover: await findCover(epub, scratch, metadata),
    };
  } catch {
    return {};
  } finally {
    epub?.destroy();
    rmSync(scratch, { recursive: true, force: true });
  }
}
