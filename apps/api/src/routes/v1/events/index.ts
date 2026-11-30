import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { commonErrors } from "../../../schemas/response";

/**
 * Client events, for the funnel the server cannot see.
 *
 * It is public and unauthenticated, because the whole point is to hear from
 * people who do not have an account yet. To keep it from being an open log sink
 * it is a closed list of names and primitives-only props, and it is rate
 * limited per IP. An unknown name is accepted and dropped rather than rejected,
 * so a stale client never shows an error for a metric.
 */
const NAMES = new Set([
  "guest_landed",
  "nudge_shown",
  "nudge_signup",
  "gate_viewed",
  "gate_signup",
  "signup",
  "guest_migrated",
]);

const events: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.post(
    "/events",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        tags: ["events"],
        summary: "Record one client event",
        description:
          "Used by the web app to measure the guest funnel: landing, a note shown, " +
          "a gate reached, a sign-up, a migration. Public and fire-and-forget.",
        body: Type.Object({
          name: Type.String({ maxLength: 40 }),
          props: Type.Optional(
            Type.Record(
              Type.String({ maxLength: 40 }),
              Type.Union([Type.String({ maxLength: 200 }), Type.Number(), Type.Boolean()]),
            ),
          ),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { name, props } = request.body;
      if (!NAMES.has(name)) return { data: { ok: false } };
      useLogger().set({ client_event: { name, props: props ?? {} } });
      return { data: { ok: true } };
    },
  );
};

export default events;
