import { env } from "@curio/core/config";

/**
 * Mail — the agent's voice, in and out.
 *
 * Two transports, chosen by env, not code. Both keep their credential off the
 * box when they come through a Sprites connector:
 *
 *   agentmail : the agent's own inbox (`CURIO_INBOX`). Preferred for anything
 *               the reader might answer — a reply lands in the mailbox the
 *               inbox service already reads. The whole conversation lives
 *               under one identity.
 *   resend    : the fallback, and the future home for account mail (verify,
 *               reset) — that must never come from the agent's address.
 *
 * Each transport is a gateway base (`SPRITES_AGENTMAIL_URL`,
 * `SPRITES_EMAIL_URL`) or a direct key (`AGENTMAIL_API_KEY`,
 * `RESEND_API_KEY`). `agentmailFetch` is shared with the inbox service, which
 * reads the same mailbox this file sends from.
 */

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

interface Home {
  base: string;
  key: string;
}

function agentmailHome(): Home | null {
  if (env.SPRITES_AGENTMAIL_URL) {
    return { base: env.SPRITES_AGENTMAIL_URL.replace(/\/+$/, ""), key: "sprites-gateway" };
  }
  if (env.AGENTMAIL_API_KEY) {
    return { base: "https://api.agentmail.to", key: env.AGENTMAIL_API_KEY };
  }
  return null;
}

/** Whether the agent's own mailbox can be reached — an address and a way to it. */
export function agentmailConfigured(): boolean {
  return Boolean(agentmailHome() && env.CURIO_INBOX);
}

/** One request against the AgentMail API, through whichever home is set. */
export async function agentmailFetch<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T | null> {
  const home = agentmailHome();
  if (!home) return null;
  const res = await fetch(`${home.base}/v0${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${home.key}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`agentmail ${path} → http ${res.status}`);
  return (await res.json()) as T;
}

/** Whether any mail can leave at all — a way to reach one of the transports. */
export function emailConfigured(): boolean {
  return agentmailConfigured() || Boolean(env.SPRITES_EMAIL_URL || env.RESEND_API_KEY);
}

/** Send one email. The agent's address when it has one; Resend otherwise. */
export async function sendEmail(email: Email): Promise<boolean> {
  if (agentmailConfigured()) {
    // The free tier appends a "Sent via AgentMail" footer — honest, and it
    // names the partner. The `from` is the inbox itself; nothing to set.
    await agentmailFetch(`/inboxes/${encodeURIComponent(env.CURIO_INBOX)}/messages/send`, {
      method: "POST",
      body: { to: email.to, subject: email.subject, text: email.text, html: email.html },
    });
    return true;
  }

  const viaConnector = Boolean(env.SPRITES_EMAIL_URL);
  const key = viaConnector ? "sprites-gateway" : env.RESEND_API_KEY;
  if (!key) return false;

  const base = (viaConnector ? env.SPRITES_EMAIL_URL : "https://api.resend.com").replace(/\/+$/, "");
  const response = await fetch(`${base}/emails`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      from: env.CURIO_FROM_EMAIL || "Curio <onboarding@resend.dev>",
      to: [email.to],
      subject: email.subject,
      text: email.text,
      html: email.html,
    }),
  });
  return response.ok;
}

/**
 * Answer a message that arrived at the agent's address. The connector proxy
 * promises exactly three routes — auth/me, list, send — and a reply endpoint
 * is not one of them, so the reply is a send with threading headers. The
 * reader's client stitches it onto the briefing's thread; on the wire it is
 * the one write path the proxy promises.
 */
export async function replyEmail(
  message: { id: string; subject: string; to: string },
  text: string,
): Promise<boolean> {
  if (!agentmailConfigured()) return false;
  const subject = /^re\s*:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`;
  await agentmailFetch(`/inboxes/${encodeURIComponent(env.CURIO_INBOX)}/messages/send`, {
    method: "POST",
    body: {
      to: [message.to],
      subject,
      text,
      headers: { "In-Reply-To": message.id, References: message.id },
    },
  });
  return true;
}

/** Escape the four characters that would break out of text or an attribute. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
