import { toMarkdownBytes } from "@firecrawl/anydoc";

/**
 * A file into markdown. One seam: the caller hands bytes, the converter answers
 * with markdown or a typed reason. The vendor is named here and nowhere else, so
 * replacing it touches this file alone.
 */

/** Why a file did not become markdown. */
export type ConvertError =
  | "unsupported"
  | "encrypted"
  | "needsOcr"
  | "malformed"
  | "resourceLimit"
  | "missingPart"
  | "io"
  | "hosted"
  | "unknown";

export type ConvertResult = { ok: true; markdown: string } | { ok: false; reason: ConvertError };

/** The codes the converter can name. Anything else is `unknown`. */
const ERRORS: ConvertError[] = [
  "unsupported",
  "encrypted",
  "needsOcr",
  "malformed",
  "resourceLimit",
  "missingPart",
  "io",
  "hosted",
];

function reasonOf(error: unknown): ConvertError {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && (ERRORS as string[]).includes(code)
    ? (code as ConvertError)
    : "unknown";
}

/**
 * The converter this file speaks to. Stored on a book so a later change to the
 * converter can be told apart from a change to the reader's copy.
 */
export const CONVERTER_VERSION = "anydoc@0.2.5";

/** Convert a file's bytes to markdown. Never throws. */
export async function convertToMarkdown(bytes: Uint8Array): Promise<ConvertResult> {
  try {
    const markdown = await toMarkdownBytes(bytes);
    return { ok: true, markdown };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}
