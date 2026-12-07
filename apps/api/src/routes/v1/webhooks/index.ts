import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { env } from "@curio/core/platform/config";
import {
  handleReaderMail,
  isReaderMail,
  readerAddresses,
} from "@curio/core/inbox";
import { resolveScope } from "@curio/core/account/resolve-scope";
import { commonErrors } from "../../../schemas/response";

/**
 * The instant half of the inbox. AgentMail delivers a signed `message.received`
 * the moment mail lands; this route checks the signature (Svix shape:
 * HMAC-SHA256 over `id.timestamp.body`), answers 200 at once — Svix retries on
 * anything slow — and works in the background after the connection is closed.
 *
 * Only one kind of mail is handled here: the reader's own. Everything else is
 * the poll's job; an instant filing changes nothing about a newsletter. The
 * signature IS the authentication: without it this endpoint is a stranger
 * writing prompts to the agent, so a bad one is a flat 401, no detail.
 */

const TOLERANCE_S = 300;

interface ReceivedEvent {
  event_type?: string;
  event_id?: string;
  message?: {
    message_id: string;
    thread_id: string;
    from?: string;
    subject?: string;
    timestamp?: string;
    text?: string;
    html?: string;
    extracted_text?: string;
    extracted_html?: string;
    body_url?: string;
    agent_armor?: { status: string; verdict?: string };
  };
}

const webhooks: FastifyPluginAsyncTypebox = async (fastify) => {
  // The raw body is the thing the signature signs; JSON.parse comes after.
  fastify.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (_request, body, done) => done(null, body),
  );

  fastify.post(
    "/webhooks/agentmail",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        tags: ["webhooks"],
        summary: "AgentMail events",
        description:
          "Signed message.received delivery. The reader's mail is answered in " +
          "the background; everything else is left to the inbox poll.",
        body: Type.Any(),
        response: { ...commonErrors, 200: Type.Any(), 401: Type.Any() },
      },
    },
    async (request, reply) => {
      const id = String(request.headers["svix-id"] ?? "");
      const timestamp = String(request.headers["svix-timestamp"] ?? "");
      const signatures = String(request.headers["svix-signature"] ?? "");
      const raw = typeof request.body === "string" ? request.body : JSON.stringify(request.body);

      const secret = env.AGENTMAIL_WEBHOOK_SECRET;
      if (!secret || !id || !timestamp || !signatures) {
        return reply.code(401).send({ error: { code: "unauthorized", message: "Bad webhook signature." } });
      }
      if (!/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > TOLERANCE_S) {
        return reply.code(401).send({ error: { code: "unauthorized", message: "Bad webhook signature." } });
      }
      const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
      const expected = Buffer.from(
        createHmac("sha256", key).update(`${id}.${timestamp}.${raw}`).digest("base64"),
      );
      const valid = signatures.split(" ").some((token) => {
        if (!token.startsWith("v1,")) return false;
        const candidate = Buffer.from(token.slice(3));
        return candidate.length === expected.length && timingSafeEqual(candidate, expected);
      });
      if (!valid) {
        return reply.code(401).send({ error: { code: "unauthorized", message: "Bad webhook signature." } });
      }

      let event: ReceivedEvent;
      try {
        event = JSON.parse(raw) as ReceivedEvent;
      } catch {
        return reply.code(400).send({ error: { code: "bad_request", message: "Not JSON." } });
      }

      useLogger().set({ webhook: { type: event.event_type ?? "unknown" } });

      // 200 now; the agent works after the connection has closed. Svix retries
      // anything slow, and a retry would be a second answer to the same mail.
      void work(event).catch((error) =>
        fastify.log.error({ err: error, event: event.event_id }, "webhook work failed"),
      );
      return reply.code(200).send({ data: { ok: true } });
    },
  );
};

async function work(event: ReceivedEvent): Promise<void> {
  if (event.event_type !== "message.received" || !event.message) return;
  const message = event.message;
  if (message.agent_armor?.status === "complete" && message.agent_armor.verdict === "review") return;

  const scope = await resolveScope();
  const readers = await readerAddresses(scope.libraryId);
  if (!isReaderMail(readers, message.from, message.subject)) return;
  if (message.from?.toLowerCase().includes(env.CURIO_INBOX.toLowerCase())) return;

  // The body is inline for small mail; a big one is behind its presigned URL.
  if (!message.extracted_text && !message.text && message.body_url) {
    const res = await fetch(message.body_url, { signal: AbortSignal.timeout(20_000) });
    if (res.ok) Object.assign(message, await res.json());
  }

  await handleReaderMail(scope, {
    message_id: message.message_id,
    subject: message.subject,
    from: message.from,
    timestamp: message.timestamp,
    text: message.text,
    html: message.html,
    extracted_text: message.extracted_text,
    extracted_html: message.extracted_html,
  });
}

export default webhooks;
