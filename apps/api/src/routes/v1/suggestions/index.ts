import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { suggestions } from "@curio/core/documents/suggestions";
import { authOf } from "../../../plugins/auth";
import { commonErrors } from "../../../schemas/response";

/** The ways into this reader's library, derived from the library itself. */
const suggestionsRoute: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.get(
    "/suggestions",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["agent"],
        summary: "Suggested questions",
        description:
          "Question chips derived from the reader's own topics and reading formats. " +
          "Each chip is written from the library and checked by retrieval, then by a " +
          "model that reads it against the passages it found. Cached; templates when no " +
          "model is wired.",
        security: [{ bearerAuth: [] }],
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const chips = await suggestions(scope);
      useLogger().set({ suggestions: chips.length });
      return { data: chips };
    },
  );
};

export default suggestionsRoute;
