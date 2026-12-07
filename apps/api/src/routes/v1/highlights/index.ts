import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { highlightsFeed, readerHighlightsByUrl } from "@curio/core/annotations/reader-highlights";
import { commonErrors } from "../../../schemas/response";

/**
 * Highlights across every reader, public.
 *
 * The same aggregation the reader layer uses, without a document to scope it:
 * the marked lines, most-marked first, each carrying the piece it came from.
 * Built for Discover; nothing renders it yet.
 */
const highlights: FastifyPluginAsyncTypebox = async (fastify) => {
  /**
   * One article, named by its URL.
   *
   * The guest reader has no library copy, so there is no id to name the article
   * with; the URL is what it has. Rate-limited for the same reason the guest
   * reader is: it is unauthenticated and takes a caller's input.
   */
  fastify.get(
    "/highlights/article",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        tags: ["highlights"],
        summary: "What readers highlighted in an article, by URL",
        description:
          "Public. The same aggregate the signed-in route returns: counts and " +
          "short quotations, no notes, and no names until a reader publishes a " +
          "handle.",
        querystring: Type.Object({
          url: Type.String({ minLength: 4, maxLength: 2000 }),
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200, default: 200 })),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { url, limit } = request.query as { url: string; limit?: number };
      const data = await readerHighlightsByUrl(url, limit ?? 200);
      useLogger().set({ reader_highlights: { url, spans: data.length } });
      return { data };
    },
  );

  fastify.get(
    "/highlights",
    {
      schema: {
        tags: ["highlights"],
        summary: "Marked lines across every reader, most-marked first",
        description:
          "Public. Counts and short quotations only: no notes, and no names. A " +
          "reader who turned sharing off is not in any count.",
        querystring: Type.Object({
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 30 })),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { limit } = request.query as { limit?: number };
      const data = await highlightsFeed(limit ?? 30);
      useLogger().set({ highlights: { feed: data.length } });
      return { data };
    },
  );
};

export default highlights;
