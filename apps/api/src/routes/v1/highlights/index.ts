import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { highlightsFeed } from "@curio/core/services/annotations";
import { commonErrors } from "../../../schemas/response";

/**
 * Highlights across every reader, public.
 *
 * The same aggregation the reader layer uses, without a document to scope it:
 * the marked lines, most-marked first, each carrying the piece it came from.
 * Built for Discover; nothing renders it yet.
 */
const highlights: FastifyPluginAsyncTypebox = async (fastify) => {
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
