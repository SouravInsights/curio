import { and, eq, inArray } from "drizzle-orm";
import { env } from "@curio/core/config";
import { db } from "@curio/core/db/index";
import { documents } from "@curio/core/db/schema";
import { importExternalId } from "@curio/core/lib/identity";
import { readPage } from "@curio/core/kb/read";
import { buildDocument } from "@curio/core/kb/store";
import { addDocument, documentRow } from "@curio/core/imports/ingest";
import type { Scope } from "./scope";

/**
 * The inbox — the agent's own address.
 *
 * Newsletters and forwarded mail arrive at an address the agent owns, and the
 * agent files each one into the library itself: HTML in, markdown out through
 * the same `read` seam a web page takes, then the shared pipeline. The reader
 * never forwards, exports, or pastes anything.
 *
 * Two homes, chosen by env, not code — the same rule as email.ts:
 *
 *   connector : SPRITES_AGENTMAIL_URL is the gateway base. No key on the box.
 *   direct    : AGENTMAIL_API_KEY, sent to AgentMail itself.
 *
 * Dedupe is the database's job: identity is `newsletter:<message_id>`, so a
 * poller that re-lists the same mail is a no-op. No cursor table; the
 * documents table is the state.
 */

interface AgentMailListItem {
  message_id: string;
}

interface AgentMailMessage {
  message_id: string;
  subject?: string;
  from?: string;
  timestamp?: string;
  text?: string;
  html?: string;
  extracted_html?: string;
}

export interface InboxSyncResult {
  /** New issues filed into the library. */
  added: { documentId: number; title: string; from: string }[];
  /** Already filed — seen and skipped. */
  existing: number;
  /** Mail with no body worth filing. */
  skipped: number;
}

/** How many recent messages one sync looks at. A poll overlaps on purpose. */
const SYNC_WINDOW = 25;

/** Whether the inbox can be read at all — a way to reach the API, and an address. */
export function inboxConfigured(): boolean {
  return Boolean((env.SPRITES_AGENTMAIL_URL || env.AGENTMAIL_API_KEY) && env.CURIO_INBOX);
}

function baseAndKey(): { base: string; key: string } | null {
  if (env.SPRITES_AGENTMAIL_URL) {
    return { base: env.SPRITES_AGENTMAIL_URL.replace(/\/+$/, ""), key: "sprites-gateway" };
  }
  if (env.AGENTMAIL_API_KEY) {
    return { base: "https://api.agentmail.to", key: env.AGENTMAIL_API_KEY };
  }
  return null;
}

async function agentmail<T>(path: string): Promise<T | null> {
  const home = baseAndKey();
  if (!home) return null;
  const res = await fetch(`${home.base}/v0${path}`, {
    headers: { authorization: `Bearer ${home.key}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`agentmail ${path} → http ${res.status}`);
  return (await res.json()) as T;
}

/** "Display Name <addr@host>" → the display name, else the address. */
function senderName(from: string | undefined): string {
  if (!from) return "";
  const match = from.match(/^\s*"?([^"<]+?)"?\s*<[^>]+>\s*$/);
  return (match?.[1] ?? from).trim();
}

/** "Display Name <addr@host>" → just the address. */
function senderAddress(from: string | undefined): string {
  const match = from?.match(/<([^>]+)>/);
  return (match?.[1] ?? from ?? "").trim();
}

/** One email body through the read seam. HTML first, plain text as the floor. */
async function bodyToMarkdown(
  message: AgentMailMessage,
): Promise<{ markdown: string; title: string; author: string } | null> {
  const html = message.extracted_html || message.html;
  const fallbackTitle = message.subject ?? "";
  const fallbackAuthor = senderName(message.from);

  if (html) {
    const read = await readPage(html, "https://agentmail.to/");
    if (read?.markdown.trim()) {
      return {
        markdown: read.markdown,
        title: fallbackTitle || read.title,
        author: fallbackAuthor || read.author,
      };
    }
  }

  const text = message.text?.trim();
  if (!text) return null;
  return { markdown: text, title: fallbackTitle, author: fallbackAuthor };
}

/** File the mail that is new since the database last saw it. */
export async function syncInbox(scope: Scope, opts: { limit?: number } = {}): Promise<InboxSyncResult> {
  const limit = Math.max(1, Math.min(opts.limit ?? SYNC_WINDOW, 100));
  const result: InboxSyncResult = { added: [], existing: 0, skipped: 0 };

  const list = await agentmail<{ messages?: AgentMailListItem[] }>(
    `/inboxes/${encodeURIComponent(env.CURIO_INBOX)}/messages?limit=${limit}`,
  );
  const items = (list?.messages ?? []).toReversed(); // oldest first: library order = arrival order
  if (items.length === 0) return result;

  // One query for everything already filed; the rest is new.
  const ids = items.map((item) => importExternalId("newsletter", item.message_id));
  const seen = await db
    .select({ externalId: documents.externalId })
    .from(documents)
    .where(and(eq(documents.libraryId, scope.libraryId), inArray(documents.externalId, ids)));
  const filed = new Set(seen.map((row) => row.externalId));

  for (const item of items) {
    const externalId = importExternalId("newsletter", item.message_id);
    if (filed.has(externalId)) {
      result.existing++;
      continue;
    }

    const message = await agentmail<AgentMailMessage>(
      `/inboxes/${encodeURIComponent(env.CURIO_INBOX)}/messages/${encodeURIComponent(item.message_id)}`,
    );
    const body = message ? await bodyToMarkdown(message) : null;
    if (!body) {
      result.skipped++;
      continue;
    }

    const { id } = await addDocument(scope.libraryId, {
      kind: "newsletter",
      externalId,
      title: body.title,
      author: body.author,
      markdown: body.markdown,
      sourceHandle: senderAddress(message!.from) || undefined,
      addedAt: message?.timestamp ? new Date(message.timestamp) : undefined,
    });
    filed.add(externalId);

    const row = await documentRow(id);
    if (row) await buildDocument(row, {});
    result.added.push({ documentId: id, title: body.title, from: body.author });
  }

  return result;
}
