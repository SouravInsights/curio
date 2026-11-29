import { and, eq, inArray } from "drizzle-orm";
import { env } from "@curio/core/config";
import { db } from "@curio/core/db/index";
import { documents, libraries, user } from "@curio/core/db/schema";
import { importExternalId } from "@curio/core/lib/identity";
import { readPage } from "@curio/core/kb/read";
import { buildDocument } from "@curio/core/kb/store";
import { addDocument, documentRow } from "@curio/core/imports/ingest";
import { askOnce } from "@curio/core/agent/agent";
import { agentmailConfigured, agentmailFetch, replyEmail } from "./email";
import type { Scope } from "./scope";

/**
 * The inbox — the agent's own address.
 *
 * Two kinds of mail arrive here, and they take two different paths:
 *
 *   - **Reading.** Newsletters and forwards (a `Fwd:` subject) are filed into
 *     the library: HTML in, markdown out through the same `read` seam a web
 *     page takes, then the shared pipeline.
 *   - **Conversation.** Mail from the reader's own address is a question for
 *     the agent: it runs through the same agent loop the app uses, and the
 *     answer goes back as a threaded reply from the agent's address. The
 *     exchange is then filed as a note — yesterday's emailed question is in
 *     today's library.
 *
 * Mail Agent Armor flags for review is held: never filed, never answered. A
 * newsletter is where a prompt-injection attack would arrive, and this inbox
 * is where it stops.
 *
 * Dedupe is the database's job: identity is `newsletter:<message_id>`, so a
 * poller that re-lists the same mail is a no-op. No cursor table; the
 * documents table is the state. Transport lives in email.ts.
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
  agent_armor?: { status: string; verdict?: string };
}

export interface InboxSyncResult {
  /** New issues filed into the library. */
  added: { documentId: number; title: string; from: string }[];
  /** Reader mails the agent answered. */
  answered: number;
  /** Mail Agent Armor flagged — held, neither filed nor answered. */
  held: number;
  /** Already filed — seen and skipped. */
  existing: number;
  /** Mail with no body worth filing. */
  skipped: number;
}

/** How many recent messages one sync looks at. A poll overlaps on purpose. */
const SYNC_WINDOW = 25;

/** The most an email tells the agent — quoted history can run long. */
const PROMPT_BODY_CAP = 8_000;

/** Whether the inbox can be read at all — a way to reach the API, and an address. */
export function inboxConfigured(): boolean {
  return agentmailConfigured();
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

/** The addresses this library's reader writes from: account email + plan override. */
async function readerAddresses(libraryId: number): Promise<Set<string>> {
  const [row] = await db
    .select({ email: user.email, planEmail: libraries.planEmail })
    .from(libraries)
    .innerJoin(user, eq(user.id, libraries.userId))
    .where(eq(libraries.id, libraryId))
    .limit(1);
  return new Set(
    [row?.email, row?.planEmail].filter(Boolean).map((address) => address!.toLowerCase()),
  );
}

/** A subject that announces a forward: filed as reading, not answered as mail. */
const FORWARD_RE = /^\s*(fwd?|fw)\s*:/i;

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

/**
 * Answer the reader's own email: the same agent loop the app uses, with the
 * question grounded in the library. The answer leaves as a threaded reply;
 * the exchange is filed as a note so the next poll does not answer it again —
 * and so it becomes searchable, like everything else the agent produces.
 */
async function answerReaderMail(scope: Scope, message: AgentMailMessage): Promise<string> {
  const body = (message.text ?? "").trim().slice(0, PROMPT_BODY_CAP);
  const answer = await askOnce(
    [
      "The reader emailed you. Answer as an email: plain prose, no markdown headings,",
      "no tables. Cite by document title and line numbers — the reader opens them in",
      "Curio. If the library has nothing, say so plainly and offer what it does have.",
      "",
      `Subject: ${message.subject ?? "(no subject)"}`,
      "",
      body || "(empty email)",
    ].join("\n"),
    scope,
  );
  await replyEmail(message.message_id, answer);
  return answer;
}

/** File the mail that is new since the database last saw it; answer the reader's. */
export async function syncInbox(scope: Scope, opts: { limit?: number } = {}): Promise<InboxSyncResult> {
  const limit = Math.max(1, Math.min(opts.limit ?? SYNC_WINDOW, 100));
  const result: InboxSyncResult = { added: [], answered: 0, held: 0, existing: 0, skipped: 0 };

  const list = await agentmailFetch<{ messages?: AgentMailListItem[] }>(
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
  const readers = await readerAddresses(scope.libraryId);

  for (const item of items) {
    const externalId = importExternalId("newsletter", item.message_id);
    if (filed.has(externalId)) {
      result.existing++;
      continue;
    }

    const message = await agentmailFetch<AgentMailMessage>(
      `/inboxes/${encodeURIComponent(env.CURIO_INBOX)}/messages/${encodeURIComponent(item.message_id)}`,
    );
    if (!message) {
      result.skipped++;
      continue;
    }

    // Mail flagged for review never enters the library or the agent's mouth.
    if (message.agent_armor?.status === "complete" && message.agent_armor.verdict === "review") {
      result.held++;
      continue;
    }

    // The reader, not a newsletter: this is a conversation, answered by the agent.
    if (
      readers.has(senderAddress(message.from).toLowerCase()) &&
      !FORWARD_RE.test(message.subject ?? "")
    ) {
      const answer = await answerReaderMail(scope, message);
      const { id } = await addDocument(scope.libraryId, {
        kind: "note",
        externalId,
        title: message.subject ?? "(no subject)",
        author: senderName(message.from),
        markdown: `## ${message.subject ?? "(no subject)"}\n\n${(message.text ?? "").trim()}\n\n---\n\n${answer}`,
        sourceHandle: senderAddress(message.from) || undefined,
        addedAt: message.timestamp ? new Date(message.timestamp) : undefined,
      });
      filed.add(externalId);
      const row = await documentRow(id);
      if (row) await buildDocument(row, {});
      result.answered++;
      continue;
    }

    const body = await bodyToMarkdown(message);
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
      sourceHandle: senderAddress(message.from) || undefined,
      addedAt: message.timestamp ? new Date(message.timestamp) : undefined,
    });
    filed.add(externalId);

    const row = await documentRow(id);
    if (row) await buildDocument(row, {});
    result.added.push({ documentId: id, title: body.title, from: body.author });
  }

  return result;
}
