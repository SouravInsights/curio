import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { createError } from "evlog";
import { useLogger } from "evlog/fastify";
import { createKey, deleteKey, listKeys } from "@curio/core/services/keys";
import { authOf } from "../../../plugins/auth";
import { commonErrors } from "../../../schemas/response";

/**
 * API keys: what an agent uses to reach this library.
 *
 * Creating one returns the key once and never again, so the UI shows it exactly
 * once and says so. The list never carries one, because there is nothing to
 * carry: only a hash is kept.
 */
const keys: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.get(
    "/keys",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["harness"],
        summary: "Your API keys",
        description: "The keys you have created. Never the key itself.",
        security: [{ bearerAuth: [] }],
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { user } = authOf(request);
      const rows = await listKeys(user.id);
      useLogger().set({ keys: { count: rows.length } });
      return { data: rows };
    },
  );

  fastify.post(
    "/keys",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["harness"],
        summary: "Create an API key",
        description:
          "Creates a key for an agent. The key is in this response and nowhere " +
          "else; only its hash is stored.",
        security: [{ bearerAuth: [] }],
        body: Type.Object({ name: Type.Optional(Type.String({ maxLength: 60 })) }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { user } = authOf(request);
      const created = await createKey(user.id, request.body.name ?? "");
      useLogger().set({ key: { id: created.id } });
      return { data: created };
    },
  );

  fastify.delete(
    "/keys/:id",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["harness"],
        summary: "Delete an API key",
        description: "Deleting a key stops that agent and leaves you signed in everywhere else.",
        security: [{ bearerAuth: [] }],
        params: Type.Object({ id: Type.Integer({ minimum: 1 }) }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { user } = authOf(request);
      const { id } = request.params;
      const deleted = await deleteKey(user.id, id);
      if (!deleted) {
        throw createError({
          status: 404,
          message: "not found",
          why: "No key with that id.",
          fix: "Refresh the list and delete one of the keys in it.",
        });
      }
      useLogger().set({ key: { id, deleted: true } });
      return { data: { id, deleted: true } };
    },
  );
};

export default keys;
