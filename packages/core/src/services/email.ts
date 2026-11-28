import { env } from "@curio/core/config";

/**
 * Email — the plan's way out of the app.
 *
 * A reading agent's reader already lives in their inbox: that is where the
 * newsletters arrive. So the plan goes back the same way, instead of into a
 * work tool nobody opens on a Sunday.
 *
 * One POST, two homes, chosen by env, not code:
 *
 *   connector : SPRITES_EMAIL_URL is the Resend gateway base. No key on the box.
 *   direct    : RESEND_API_KEY, posted to Resend itself.
 *
 * Both speak the same Resend shape (`POST /emails`), so the only difference is
 * the base and the credential.
 */

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Whether email can be sent at all — a way to reach the API. */
export function emailConfigured(): boolean {
  return Boolean(env.SPRITES_EMAIL_URL || env.RESEND_API_KEY);
}

/** Send one email. Returns false when it is not configured or the API refuses. */
export async function sendEmail(email: Email): Promise<boolean> {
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

/** Escape the four characters that would break out of text or an attribute. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
