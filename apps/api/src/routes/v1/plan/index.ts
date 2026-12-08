import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { buildPlan, getPlan } from "@curio/core/plan/plan";
import { deliverPlan } from "@curio/core/plan/deliver";
import { getPlanSettings, recipientFor, savePlanSettings } from "@curio/core/plan/settings";
import { env } from "@curio/core/platform/config";
import { withIdentity } from "@curio/core/platform/observability";
import { authOf } from "../../../plugins/auth";
import { commonErrors } from "../../../schemas/response";

/**
 * The reading plan: the agent's own daily pick, and the reader's controls for it.
 *
 * GET reads what the scheduled run already wrote, so opening the app costs no
 * model call. POST writes a new one now. PATCH changes when the briefing runs
 * and where it goes — the reader's call, not the deploy's.
 */
const planRoute: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.get(
    "/plan",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["agent"],
        summary: "Today's reading plan",
        description:
          "The agent's pick for today: one piece to read and one highlight to " +
          "remember, each with the reason and the line to open at, plus the " +
          "reader's briefing settings. Null until the first run.",
        security: [{ bearerAuth: [] }],
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const [stored, settings] = await Promise.all([getPlan(scope), getPlanSettings(scope)]);
      useLogger().set({ plan: { present: Boolean(stored), at: stored?.at ?? null } });
      return {
        data: {
          plan: stored?.plan ?? null,
          at: stored?.at ?? null,
          settings,
          // The agent's own address — where newsletters arrive and replies are
          // answered. A deploy constant, null when no inbox is configured.
          agentAddress: env.CURIO_INBOX || null,
        },
      };
    },
  );

  fastify.post(
    "/plan",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 4, timeWindow: "1 minute" } },
      schema: {
        tags: ["agent"],
        summary: "Write today's plan now",
        description:
          "Regenerate the plan from the current library. Pass `deliver` to email it " +
          "as well, which is what the reader means by \"send it now\". Costs a model " +
          "call; the scheduled run costs the reader nothing.",
        security: [{ bearerAuth: [] }],
        body: Type.Object({ deliver: Type.Optional(Type.Boolean()) }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const { deliver } = request.body as { deliver?: boolean };
      const [plan, settings] = await Promise.all([
        withIdentity(
          {
            endUserId: user.id,
            sessionFeatureName: "plan",
            sessionEntryPoint: "POST /api/v1/plan",
            endUserMetadata: { libraryId: scope.libraryId },
          },
          () => buildPlan(scope, { force: true }),
        ),
        getPlanSettings(scope),
      ]);
      // Sending is a separate act from writing. A reader who taps refresh is
      // looking at the plan; a reader who taps send wants it in their inbox.
      const delivery =
        deliver && plan ? await deliverPlan(plan, await recipientFor(scope)).catch(() => "none" as const) : "none";
      useLogger().set({ plan: { generated: Boolean(plan), delivery } });
      return {
        data: {
          plan,
          at: plan ? new Date() : null,
          settings,
          delivery,
          agentAddress: env.CURIO_INBOX || null,
        },
      };
    },
  );

  fastify.patch(
    "/plan/settings",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["agent"],
        summary: "When the briefing runs, and where it goes",
        description:
          "The reader's controls: on or off, the local hour and zone it runs in, " +
          "and the address it is emailed to. Unset fields are left alone.",
        security: [{ bearerAuth: [] }],
        body: Type.Object({
          enabled: Type.Optional(Type.Boolean()),
          hour: Type.Optional(Type.Integer({ minimum: 0, maximum: 23 })),
          timezone: Type.Optional(Type.String({ maxLength: 64 })),
          email: Type.Optional(Type.Union([Type.String({ maxLength: 254 }), Type.Null()])),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const settings = await savePlanSettings(scope, request.body);
      useLogger().set({ plan: { settings } });
      return { data: settings };
    },
  );
};

export default planRoute;
