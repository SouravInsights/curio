import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { createError } from "evlog";
import { useLogger } from "evlog/fastify";
import { getPage, isHtml } from "@curio/core/kb/get";
import { readPage } from "@curio/core/kb/read";
import { commonErrors } from "../../../schemas/response";

/**
 * The guest reader.
 *
 * A visitor with no account can read a piece from a published list inside
 * Curio, not just click out to it. This runs only the two network verbs of the
 * pipeline (get, then read) and writes nothing: no library row, no summary,
 * no embedding, no model call. So it costs a fetch and a parse, and there is
 * nothing to leak.
 *
 * It is the one unauthenticated fetcher in the API, which is exactly why it is
 * guarded and rate-limited: an open fetcher is an SSRF primitive and a proxy.
 */
const guest: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.post(
    "/guest/read",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["guest"],
        summary: "Read a link without an account",
        description:
          "Fetches a URL and extracts its markdown, for the guest reader. Get + read " +
          "only: no document is stored and no model is called. Public and rate-limited.",
        body: Type.Object({
          url: Type.String({ minLength: 4, maxLength: 2000 }),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { url } = request.body;
      await assertPublicUrl(url);

      const got = await getPage(url);
      if (!got.ok) {
        throw createError({
          status: 502,
          message: "could not read that link",
          why: `The fetch failed (${got.reason}).`,
          fix: "Check the address, or open it in a browser to see what changed.",
        });
      }
      if (!isHtml(got.contentType)) {
        throw createError({
          status: 415,
          message: "not a readable page",
          why: "The link is not HTML: a PDF, an image or a file.",
          fix: "Pieces in a list should point at an HTML page.",
        });
      }

      const page = await readPage(got.html, got.finalUrl);
      if (!page) {
        throw createError({
          status: 422,
          message: "nothing readable on that page",
          why: "The extractor found no article content: a wall, an empty page, or script-only markup.",
          fix: "Open the original link instead.",
        });
      }

      useLogger().set({
        guest: { url: got.finalUrl, words: page.wordCount, htmlChars: got.html.length },
      });
      return {
        data: {
          url: got.finalUrl,
          title: page.title,
          author: page.author,
          site: page.site,
          description: page.description,
          markdown: page.markdown,
          wordCount: page.wordCount,
        },
      };
    },
  );
};

/**
 * Refuse a URL that resolves to somewhere private.
 *
 * The initial host is checked; `getPage` follows redirects without a re-check,
 * which is the same trust the authenticated add-link path has. This closes the
 * obvious door for an anonymous caller (loopback, the cloud metadata address,
 * and the RFC1918 ranges), and the rate limit bounds the rest.
 */
async function assertPublicUrl(input: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw badUrl("That is not a valid address.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw badUrl("Only http and https links can be read.");
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw badUrl("That address could not be found.");

  for (const { address } of addresses) {
    if (isPrivateAddress(address)) throw badUrl("That address is not on the public internet.");
  }
}

function badUrl(why: string) {
  return createError({
    status: 400,
    message: "that link cannot be read",
    why,
    fix: "Use a public http or https page.",
  });
}

function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a, b] = address.split(".").map(Number) as [number, number];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    // IPv4-mapped and IPv4-compatible forms: judge the tail.
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped?.[1]) return isPrivateAddress(mapped[1]);
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // unique local
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb"))
      return true; // link-local
    return false;
  }
  return true;
}

export default guest;
