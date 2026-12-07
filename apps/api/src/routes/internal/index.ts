import { timingSafeEqual } from "node:crypto";
import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { env } from "@curio/core/platform/config";
import { runScheduledPlans } from "@curio/core/plan/deliver";
import { inboxConfigured, syncInbox } from "@curio/core/inbox";
import { resolveScope } from "@curio/core/account/resolve-scope";

/**
 * The scheduled jobs, as HTTP.
 *
 * The two things the agent does on a clock — write the daily plan, poll its
 * inbox — used to be `while(true)` loops in a process that never exited. Cloud
 * Run has no such process: it runs on request. So the loops became endpoints a
 * scheduler calls, and the endpoints are the jobs.
 *
 * Both are idempotent. `runScheduledPlans` skips a plan younger than a day, and
 * the inbox dedupes on the database's `(library, external_id)` — so a retry, or
 * two overlapping ticks, files nothing twice. That is what makes a scheduler
 * safe to aim here.
 *
 * The API is public because the web reaches it; these two routes are the part
 * that is not. A shared secret in `x-cron-secret` is the guard. A missing or
 * wrong one is a flat 401 with no detail.
 */
function authorized(header: string | undefined): boolean {
  const secret = env.INTERNAL_CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const unauthorized = {
  error: { code: "unauthorized", message: "Bad cron secret." },
} as const;

const internal: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.post(
    "/plan",
    {
      schema: {
        hide: true,
        summary: "Write today's plan for every reader whose hour has come",
        response: { 200: Type.Any(), 401: Type.Any() },
      },
    },
    async (request, reply) => {
      if (!authorized(request.headers["x-cron-secret"] as string | undefined)) {
        return reply.code(401).send(unauthorized);
      }
      const written = await runScheduledPlans(true);
      useLogger().set({ job: { name: "plan", written } });
      return { data: { written } };
    },
  );

  fastify.post(
    "/inbox",
    {
      schema: {
        hide: true,
        summary: "File new mail from the agent's address",
        response: { 200: Type.Any(), 401: Type.Any() },
      },
    },
    async (request, reply) => {
      if (!authorized(request.headers["x-cron-secret"] as string | undefined)) {
        return reply.code(401).send(unauthorized);
      }
      if (!inboxConfigured()) {
        return { data: { skipped: true, reason: "inbox not configured" } };
      }
      const scope = await resolveScope();
      const result = await syncInbox(scope);
      useLogger().set({
        job: {
          name: "inbox",
          added: result.added.length,
          answered: result.answered,
          held: result.held,
        },
      });
      return { data: result };
    },
  );
};

export default internal;
