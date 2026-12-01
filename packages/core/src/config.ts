/**
 * The one place environment is read. Everything else imports from here, so a
 * deploy surface names its inputs once and no module reaches into process.env.
 *
 * This file deliberately does **not** load `.env` files. Reading them means
 * `fs`, and this module is in the web app's module graph (better-auth reads the
 * database URL through it) — a dynamic `fs` path there makes Turbopack trace the
 * whole project into the server bundle and the build fails. The Node entry
 * points call `loadEnvFiles()` from `@curio/core/env` instead; the web relies on
 * Next's own env loading.
 *
 * Nothing throws at import time: a script that never opens the DB should not die
 * because DATABASE_URL is unset. Required values are asserted where used.
 */

/**
 * A value from the environment, without the quotes some writers leave on it.
 * `neon env pull` writes `DATABASE_URL="postgres://…"`; dotenv strips the quotes
 * and `docker --env-file` / Fly do not, so the same file produces a working app
 * locally and `ERR_INVALID_URL` in a container. Strip them here instead.
 */
function str(value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  const quoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"));
  return quoted ? trimmed.slice(1, -1) : trimmed;
}

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const env = {
  DATABASE_URL: str(process.env.DATABASE_URL),
  OPENROUTER_API_KEY: str(process.env.OPENROUTER_API_KEY),
  /** On a Sprite: the OpenRouter connector gateway base. Replaces the key. */
  SPRITES_GATEWAY_URL: str(process.env.SPRITES_GATEWAY_URL),
  EMBEDDING_DIM: num(process.env.EMBEDDING_DIM, 1536),
  /**
   * How hard the chat model reasons before answering. The agent mostly retrieves
   * and cites, so the default is the fastest setting, `minimal`; raise it for a
   * harder question, or set `none` to turn reasoning off. Valid values are the
   * OpenRouter efforts: xhigh, high, medium, low, minimal, none.
   */
  CHAT_REASONING_EFFORT: str(process.env.CHAT_REASONING_EFFORT),
  /** Model ids. Unset uses the defaults in `kb/model.ts`. */
  CHAT_MODEL_ID: str(process.env.CHAT_MODEL_ID),
  PIPELINE_MODEL_ID: str(process.env.PIPELINE_MODEL_ID),
  PORT: num(process.env.PORT, 8787),
  /**
   * Public base URL of the app that serves the auth routes — the web origin,
   * not the API's. better-auth uses it for callbacks and as a trusted origin.
   */
  BETTER_AUTH_URL: str(process.env.BETTER_AUTH_URL),
  /**
   * Extra browser origins allowed to call auth, comma-separated. A browser sends
   * an `Origin` header; a server-to-server call does not, which is why an origin
   * mismatch only shows up in the browser ("Invalid origin").
   */
  BETTER_AUTH_TRUSTED_ORIGINS: str(process.env.BETTER_AUTH_TRUSTED_ORIGINS),
  BETTER_AUTH_SECRET: str(process.env.BETTER_AUTH_SECRET),
  CHROME_PATH: str(process.env.CHROME_PATH),
  /**
   * Which library the CLI and a stdio MCP client act on, since neither has a
   * session. Unset falls back to the first library.
   */
  CURIO_LIBRARY_ID: str(process.env.CURIO_LIBRARY_ID),
  /**
   * Where the daily plan is emailed from. `CURIO_FROM_EMAIL` sets the sender.
   *
   * The recipient is the reader's own address — their account email, or the
   * override they set in Settings. The way out is the Resend connector
   * (`SPRITES_EMAIL_URL`, no key on the box) or a direct `RESEND_API_KEY`.
   * Unset, the plan is still written and shown in the Today destination.
   */
  CURIO_FROM_EMAIL: str(process.env.CURIO_FROM_EMAIL),
  SPRITES_EMAIL_URL: str(process.env.SPRITES_EMAIL_URL),
  RESEND_API_KEY: str(process.env.RESEND_API_KEY),
  /**
   * The agent's own inbox — the way newsletters and the reader's mail come in,
   * and the way the briefing goes back out (a reply lands here). AgentMail:
   * `CURIO_INBOX` is the inbox address; the transport is the AgentMail
   * connector (`SPRITES_AGENTMAIL_URL`, no key on the box) or a direct
   * `AGENTMAIL_API_KEY`.
   */
  CURIO_INBOX: str(process.env.CURIO_INBOX),
  SPRITES_AGENTMAIL_URL: str(process.env.SPRITES_AGENTMAIL_URL),
  AGENTMAIL_API_KEY: str(process.env.AGENTMAIL_API_KEY),
  /** Svix signing secret for the AgentMail webhook endpoint (whsec_…). */
  AGENTMAIL_WEBHOOK_SECRET: str(process.env.AGENTMAIL_WEBHOOK_SECRET),
  /**
   * The scout's way out to the open web. Firecrawl search: the connector
   * (`SPRITES_FIRECRAWL_URL`, no key on the box) or a direct `FIRECRAWL_API_KEY`.
   */
  SPRITES_FIRECRAWL_URL: str(process.env.SPRITES_FIRECRAWL_URL),
  FIRECRAWL_API_KEY: str(process.env.FIRECRAWL_API_KEY),
  NODE_ENV: str(process.env.NODE_ENV) || "development",
} as const;

/** Keys whose value is a string, so `required` never returns a number. */
type StringKey = { [K in keyof typeof env]: (typeof env)[K] extends string ? K : never }[keyof typeof env];

/** Read a required value, naming it in the error so a deploy fails legibly. */
export function required(name: StringKey): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
