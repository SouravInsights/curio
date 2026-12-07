/**
 * Auth, via better-auth. It owns identity: `user`, `session`, `account`,
 * `verification`. Nothing here hand-rolls a password hash or a session token.
 *
 * Two credential shapes, both from one library:
 * - the **app** uses the session cookie better-auth sets;
 * - the **harness** (CLI, MCP clients like pi/Codex/Claude) uses a bearer
 *   token, which is what the `bearer` plugin is for.
 *
 * Rate limiting is better-auth's own and is on by default: 3 attempts per 10s
 * on the sign-in, sign-up and password routes, and its global limit elsewhere.
 * It keys on the client IP, which is what `ipAddress` below is about.
 *
 * Schema: `npx @better-auth/cli generate --config src/auth/index.ts` writes
 * `src/db/auth-schema.ts`. Regenerate after changing plugins.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, deviceAuthorization, jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { db } from "@curio/core/db/index";
import { env } from "@curio/core/platform/config";
import { sendEmail } from "@curio/core/adapters/email";

/**
 * Origins a browser may call auth from. `BETTER_AUTH_URL` is the app's own
 * origin; the extra list covers the dev server, a preview deploy and any second
 * hostname. Without this a request carrying an `Origin` the server does not
 * recognise is rejected as `INVALID_ORIGIN` — and only a browser sends one, so
 * the failure never appears in a curl or a server-side call.
 */
const trustedOrigins = [env.BETTER_AUTH_URL, ...env.BETTER_AUTH_TRUSTED_ORIGINS.split(",")]
  .map((origin) => origin.trim())
  .filter(Boolean);

/**
 * The MCP protected resource. One canonical URL for local agents and any client
 * that is not a known web connector, and the audience a token is bound to when
 * nothing more specific is asked for (RFC 8707).
 */
export const MCP_RESOURCE = "https://mcp.heycurio.app/mcp";

/**
 * One resource per web connector, the pattern the directories use. A token is
 * bound to the URL the connector asked for, so Claude and ChatGPT are separate
 * audiences and can be given different tools or scopes later. These are the URLs
 * to submit as the connector URL in each directory.
 */
export const MCP_CLIENT_RESOURCES = {
  claude: "https://mcp.heycurio.app/claude",
  chatgpt: "https://mcp.heycurio.app/chatgpt",
} as const;

/**
 * Scopes a connector can ask for. `curio:write` is a step up from
 * `curio:read`, not a superset, so read-only is a real choice. `offline_access`
 * is what yields a refresh token.
 */
export const MCP_SCOPES = ["curio:read", "curio:write", "offline_access"] as const;

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL || undefined,
  trustedOrigins,
  // The MCP proxy turns better-auth's own `/token` route off; the OAuth token
  // endpoint the connectors use is `/oauth2/token`.
  disabledPaths: ["/token"],
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: {
    enabled: true,
    // Account mail must never come from the agent's own inbox, so it goes
    // through Resend (the transport `sendEmail` falls back to when there is no
    // AgentMail). A failure to send is swallowed on purpose: the request must
    // not reveal whether the address exists.
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your Curio password",
        text: `Open this link to set a new password:\n\n${url}\n\nIf you did not ask for this, you can ignore this email.`,
        html: `<p>Open this link to set a new password:</p><p><a href="${url}">Reset your password</a></p><p>If you did not ask for this, you can ignore this email.</p>`,
      }).catch(() => false);
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    // Cache the session in a signed cookie. Without this, every API request
    // spends a database round-trip asking "is this session still valid", which
    // is the largest cost on a click. Five minutes of staleness is the trade.
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },
  advanced: {
    // The app's cookie style: revocable rows, SameSite=Lax, secure off only in dev.
    cookiePrefix: "curio",
    // Rate limits are keyed by client IP. Fly's edge writes the caller's
    // address to `Fly-Client-IP` and overwrites anything a client sends, so it
    // is the header that identifies a caller; `X-Forwarded-For` arrives
    // multi-hop, which better-auth will not trust on its own.
    ipAddress: {
      ipAddressHeaders: ["fly-client-ip", "x-forwarded-for"],
    },
  },
  plugins: [
    bearer(),
    // Signs the OAuth access tokens and publishes the JWKS the resource server
    // verifies against. The MCP flow takes its JWT from the OAuth token
    // response, not from a `set-auth-jwt` header. The issuer is the bare origin,
    // so discovery lands on `/.well-known/oauth-authorization-server` (see the
    // rewrite in `apps/web/next.config.mjs`) rather than a path-scoped URL.
    jwt({ jwt: { issuer: env.BETTER_AUTH_URL }, disableSettingJwtHeader: true }),
    // The OAuth 2.1 authorization server for MCP. Binds tokens to MCP_RESOURCE
    // and serves the RFC 9728 protected-resource metadata.
    mcp({
      resource: MCP_RESOURCE,
      // Claude and ChatGPT each get their own URL, the way the directories
      // expect. `enforcePerClientResources: false` lets any client request any
      // configured resource, so a CIMD or DCR client is not rejected for an
      // unlinked audience; the token is still bound to the URL and the reader
      // still consents.
      resources: Object.values(MCP_CLIENT_RESOURCES),
      enforcePerClientResources: false,
      scopes: [...MCP_SCOPES],
      loginPage: "/login",
      consentPage: "/consent",
      // Dynamic Client Registration, for clients that do not use a Client ID
      // Metadata Document (Claude does; ChatGPT may not). Open, because a
      // public MCP server cannot hand out initial access tokens; the user still
      // has to consent. `infer` lets native clients (Cursor, Claude Code) with
      // a loopback callback register without relaxing web-client redirect rules.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
      clientRegistrationDefaultResources: [MCP_RESOURCE, ...Object.values(MCP_CLIENT_RESOURCES)],
    }),
    // Client ID Metadata Documents, the registration Claude uses
    // (`client_id=https://claude.ai/...`).
    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
    }),
    // The CLI signs in with the device flow: it shows a short code, the reader
    // approves in the browser, and the CLI polls for a session token. No key to
    // copy. See `packages/cli`.
    deviceAuthorization({
      verificationUri: `${env.BETTER_AUTH_URL}/device`,
    }),
  ],
  // Deletion is the reader's call, made from settings. The session is the proof;
  // no password prompt on top of it. Deleting the user row cascades to the
  // library, its documents and its annotations.
  user: { deleteUser: { enabled: true } },
});

export type Auth = typeof auth;
