import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import type { FastifyReply, FastifyRequest } from "fastify";
import { useLogger } from "evlog/fastify";
import { fromNodeHeaders } from "better-auth/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { auth, MCP_CLIENT_RESOURCES, MCP_RESOURCE, MCP_SCOPES } from "@curio/core/auth/index";
import { env } from "@curio/core/platform/config";
import { createCurioServer } from "@curio/core/surfaces/mcp";
import type { Scope } from "@curio/core/account/scope";
import { resolveAuth, scopeForUserId } from "../../session";

/**
 * MCP over HTTP, for two kinds of caller:
 *
 * - a **web connector** (Claude, ChatGPT) sends an OAuth access token, and
 *   `requireMcpAuth` verifies it against the auth instance's JWKS;
 * - a **local agent** sends the API key the reader created, resolved by
 *   `resolveAuth`.
 *
 * Each web connector has its own resource URL, the pattern the directories use.
 * A token is bound to the URL the connector asked for, so Claude and ChatGPT are
 * separate audiences. See `docs/connectors.md`.
 */

/** A token must carry read to reach any tool today. */
const REQUIRED_SCOPE = "curio:read";

/** Path on this server → the resource (audience) it serves. */
const ROUTES: Record<string, string> = {
  "/mcp": MCP_RESOURCE,
  "/claude": MCP_CLIENT_RESOURCES.claude,
  "/chatgpt": MCP_CLIENT_RESOURCES.chatgpt,
};

/** OAuth path: verify the JWT for one audience, then serve tools for its user. */
function guardedFor(resource: string) {
  return requireMcpAuth(
    auth,
    async (request, claims) => {
      const context = await scopeForUserId(String(claims.sub));
      if (!context) {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "unknown user" }, id: null }),
          { status: 401, headers: { "content-type": "application/json" } },
        );
      }
      return serve(context.scope, request);
    },
    {
      resource,
      issuer: env.BETTER_AUTH_URL,
      requiredScopes: [REQUIRED_SCOPE],
      challengeScopes: [...MCP_SCOPES],
    },
  );
}

const GUARDED = Object.fromEntries(Object.entries(ROUTES).map(([path, resource]) => [path, guardedFor(resource)]));

/** One server per request; the modern protocol is stateless. */
function serve(scope: Scope, request: Request): Promise<Response> {
  const handler = createMcpHandler(() => createCurioServer(scope), {
    legacy: "reject",
    responseMode: "json",
  });
  return handler.fetch(request);
}

/** Fastify request → the web `Request` the handler and the guard expect. */
function toWebRequest(request: FastifyRequest): Request {
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  return new Request(new URL(request.url, MCP_RESOURCE), {
    method: request.method,
    headers: fromNodeHeaders(request.headers),
    body: hasBody ? JSON.stringify(request.body ?? {}) : undefined,
  });
}

/** Stream a web `Response` back over the raw socket. */
async function send(reply: FastifyReply, response: Response): Promise<void> {
  reply.hijack();
  reply.raw.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      reply.raw.write(value);
    }
  }
  reply.raw.end();
}

function metadata(resource: string) {
  return {
    resource,
    authorization_servers: [env.BETTER_AUTH_URL],
    scopes_supported: MCP_SCOPES.filter((scope) => scope !== "offline_access"),
    bearer_methods_supported: ["header"],
  };
}

const mcp: FastifyPluginAsyncTypebox = async (fastify) => {
  for (const [path, resource] of Object.entries(ROUTES)) {
    const guarded = GUARDED[path]!;
    fastify.post(path, { schema: { hide: true } }, async (request: FastifyRequest, reply: FastifyReply) => {
      useLogger().set({ mcp: { client: request.headers["user-agent"] ?? null, resource } });

      // A JWT has two dots; anything else is an API key or nothing. The key path
      // keeps existing local agents working; no credential falls through to the
      // OAuth challenge, which is how a web connector starts the flow.
      const bearer = request.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
      const isJwt = bearer.split(".").length === 3;
      if (!isJwt) {
        const context = await resolveAuth(request);
        if (context) return send(reply, await serve(context.scope, toWebRequest(request)));
      }
      return send(reply, await guarded(toWebRequest(request)));
    });
  }

  // RFC 9728. A connector fetches this after the 401 to find the authorization
  // server. Served here because the API is the resource server. The bare path
  // answers for the canonical resource; each connector path answers for its own.
  fastify.get("/.well-known/oauth-protected-resource", { schema: { hide: true } }, async () =>
    metadata(MCP_RESOURCE),
  );
  for (const [path, resource] of Object.entries(ROUTES)) {
    fastify.get(
      `/.well-known/oauth-protected-resource${path}`,
      { schema: { hide: true } },
      async () => metadata(resource),
    );
  }

  // OpenAI's plugin directory proves hostname ownership by fetching this exact
  // token as plain text. It answers 404 until a submission is in flight and the
  // token is set.
  fastify.get("/.well-known/openai-apps-challenge", { schema: { hide: true } }, async (_request, reply) => {
    if (!env.OPENAI_APPS_CHALLENGE) return reply.code(404).send();
    return reply.type("text/plain").send(env.OPENAI_APPS_CHALLENGE);
  });
};

export default mcp;
