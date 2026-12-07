import { and, eq, inArray } from "drizzle-orm";
import { env } from "@curio/core/platform/config";
import { db } from "@curio/core/db/index";
import { documents, libraries, user } from "@curio/core/db/schema";
import { importExternalId } from "@curio/core/platform/identity";
import { readPage } from "@curio/core/ingest/read";
import { buildDocument } from "@curio/core/documents/store";
import { addDocument, documentRow } from "@curio/core/ingest/add";
import { askOnce } from "@curio/core/agent/agent";
import { agentmailConfigured, agentmailFetch, replyEmail } from "@curio/core/adapters/email";
import type { Scope } from "@curio/core/account/scope";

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
  thread_id?: string;
  from?: string;
  subject?: string;
}

interface AgentMailMessage {
  message_id: string;
  subject?: string;
  from?: string;
  timestamp?: string;
  text?: string;
  html?: string;
  extracted_text?: string;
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

/**
 * Identity and fetch. A message_id is the RFC Message-ID, which can carry angle
 * brackets and `=`, so it is never put in a URL path. The body comes from the
 * thread instead: `/threads/{thread_id}` — always a plain UUID — returns every
 * message whole, and the external_id is the message_id with brackets stripped,
 * so a poll and a direct fetch can never disagree on identity.
 */
const normalizeMessageId = (messageId: string): string => messageId.replace(/[<>]/g, "");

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
export async function readerAddresses(libraryId: number): Promise<Set<string>> {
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

/**
 * Mail that is not reading.
 *
 * The agent's address is public by nature, so bounces, platform mail and
 * notification mail all arrive at it. Filing a delivery-status report as a
 * newsletter is exactly what put bounce reports and junk in the reader's
 * library; a machine sender or a machine subject is never a newsletter.
 */
const MACHINE_SENDER_RE = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|notifications?)/i;
const MACHINE_SUBJECT_RE =
  /delivery status notification|undeliverable|mail delivery (failed|failure)|returned mail|failure notice|message not delivered|auto-?reply|out of office|read receipt/i;

/** True for mail that should never become a library row. */
export function isMachineMail(message: { from?: string; subject?: string }): boolean {
  const from = senderAddress(message.from).toLowerCase();
  if (!from) return true;
  if (MACHINE_SENDER_RE.test(from)) return true;
  // The agent platform's own mail (welcome, quota, security) is not reading.
  if (/@agentmail\.to$/i.test(from)) return true;
  if (MACHINE_SUBJECT_RE.test(message.subject ?? "")) return true;
  return false;
}

/** Reader mail, by its envelope: from a known address, and not a forward. */
export function isReaderMail(
  readers: Set<string>,
  from: string | undefined,
  subject: string | undefined,
): boolean {
  return readers.has(senderAddress(from).toLowerCase()) && !FORWARD_RE.test(subject ?? "");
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

/**
 * Answer the reader's own email: the same agent loop the app uses, with the
 * question grounded in the library. The answer leaves as a threaded reply;
 * the exchange is filed as a note so the next poll does not answer it again —
 * and so it becomes searchable, like everything else the agent produces.
 */
async function answerReaderMail(scope: Scope, message: AgentMailMessage): Promise<string> {
  // extracted_text is the question with quoted history already stripped.
  const body = (message.extracted_text || message.text || "").trim().slice(0, PROMPT_BODY_CAP);
  const answer = await askOnce(
    [
      "The reader emailed you. Answer as an email: plain prose, no markdown headings,",
      "no tables, no greeting, no sign-off. Cite document titles and line numbers;",
      "the reader opens them in Curio. If the library has nothing useful, say so",
      "plainly and offer what it does have. Their message is quoted below; answer",
      "it, but do not restate it.",
      "",
      `Subject: ${message.subject ?? "(no subject)"}`,
      "",
      "<reader-mail>",
      body || "(empty email)",
      "</reader-mail>",
    ].join("\n"),
    scope,
  );
  await replyEmail(
    {
      id: message.message_id,
      subject: message.subject ?? "(no subject)",
      to: senderAddress(message.from),
    },
    answer,
  );
  return answer;
}

/**
 * One reader mail, answered — the whole conversation flow, shared by the poll
 * and the signed webhook. The answer lives in email, not in the library: the
 * agent's own words are not reading, so the exchange leaves only a hidden
 * dedupe record (one mail, one answer, never a second) — no passages, no row
 * in anyone's pane. A collision between the poll and the webhook ends at the
 * unique (library, external_id), and the loser just counts a skip.
 */
export async function handleReaderMail(
  scope: Scope,
  message: AgentMailMessage,
): Promise<"answered" | "skipped"> {
  const externalId = importExternalId("newsletter", normalizeMessageId(message.message_id));
  const [existing] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.libraryId, scope.libraryId), eq(documents.externalId, externalId)))
    .limit(1);
  if (existing) return "skipped";

  const answer = await answerReaderMail(scope, message);
  await addDocument(scope.libraryId, {
    kind: "note",
    externalId,
    title: message.subject ?? "(no subject)",
    author: senderName(message.from),
    markdown: `## ${message.subject ?? "(no subject)"}\n\n${(message.extracted_text ?? message.text ?? "").trim()}\n\n---\n\n${answer}`,
    sourceHandle: senderAddress(message.from) || undefined,
    origin: "inbox",
    // A reader-mail exchange is the agent's material, never a library item. It
    // is the dedupe record and the conversation, not something to read.
    visibility: "agent",
    addedAt: message.timestamp ? new Date(message.timestamp) : undefined,
    hidden: true,
  });
  return "answered";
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
  const ids = items.map((item) => importExternalId("newsletter", normalizeMessageId(item.message_id)));
  const seen = await db
    .select({ externalId: documents.externalId })
    .from(documents)
    .where(and(eq(documents.libraryId, scope.libraryId), inArray(documents.externalId, ids)));
  const filed = new Set(seen.map((row) => row.externalId));
  const readers = await readerAddresses(scope.libraryId);

  const ownAddress = env.CURIO_INBOX.toLowerCase();

  /** Fetch the thread and pick out this message. Thread ids are plain UUIDs. */
  async function fetchMessage(item: AgentMailListItem): Promise<AgentMailMessage | null> {
    if (!item.thread_id) return null;
    const thread = await agentmailFetch<{ messages?: AgentMailMessage[] }>(
      `/inboxes/${encodeURIComponent(env.CURIO_INBOX)}/threads/${encodeURIComponent(item.thread_id)}`,
    );
    return thread?.messages?.find((m) => m.message_id === item.message_id) ?? null;
  }

  const fresh = items.filter((item) => !filed.has(importExternalId("newsletter", normalizeMessageId(item.message_id))));
  result.existing += items.length - fresh.length;

  /**
   * Conversation first, filing second. A reader who wrote to their agent gets
   * an answer in minutes; the newsletters wait behind it — they were not going
   * to be read for hours either way.
   */
  /* Route from the list row alone — no fetch to classify. The agent's own
     sent mail rides the same list; filing the briefing would be noise. */
  const isConversation = (item: AgentMailListItem): boolean =>
    readers.has(senderAddress(item.from).toLowerCase()) && !FORWARD_RE.test(item.subject ?? "");
  const isOwn = (item: AgentMailListItem): boolean =>
    senderAddress(item.from).toLowerCase() === ownAddress;

  // Conversations first: the reader wrote to their agent, so answer in minutes.
  for (const item of fresh.filter((entry) => !isOwn(entry) && isConversation(entry))) {
    try {
      const message = await fetchMessage(item);
      if (!message) {
        result.skipped++;
        continue;
      }
      if ((await handleReaderMail(scope, message)) === "answered") result.answered++;
      else result.existing++;
    } catch (error) {
      console.warn("inbox sync: answering a mail failed", {
        messageId: item.message_id,
        error: error instanceof Error ? error.message : String(error),
      });
      result.skipped++;
    }
  }

  // Then the reading, oldest first.
  for (const item of fresh) {
    const externalId = importExternalId("newsletter", normalizeMessageId(item.message_id));
    if (filed.has(externalId)) {
      result.existing++;
      continue;
    }

    // One bad message (a vanished thread, a proxy hiccup) must not poison the
    // whole poll — skip it and let the rest through.
    try {
      // Own mail, reader mail and machine mail were routed above, without any
      // fetch. A bounce is not a newsletter, however much it looks like one.
      if (isOwn(item) || isConversation(item) || isMachineMail(item)) {
        result.skipped++;
        continue;
      }

      const message = await fetchMessage(item);
      if (!message) {
        result.skipped++;
        continue;
      }

      // Belt and braces: the full message can carry a subject the list omitted.
      if (isMachineMail(message)) {
        result.skipped++;
        continue;
      }

      // Mail flagged for review never enters the library or the agent's mouth.
      if (message.agent_armor?.status === "complete" && message.agent_armor.verdict === "review") {
        result.held++;
        continue;
      }

      const body = await bodyToMarkdown(message);
      if (!body) {
        result.skipped++;
        continue;
      }

      // A forward is the reader putting something in their own library; a
      // newsletter arriving at the agent's address is not. The former is a
      // library item, the latter only the agent's to read.
      const readerAdded = FORWARD_RE.test(message.subject ?? "");

      const { id } = await addDocument(scope.libraryId, {
        kind: "newsletter",
        externalId,
        title: body.title,
        author: body.author,
        markdown: body.markdown,
        sourceHandle: senderAddress(message.from) || undefined,
        origin: "inbox",
        visibility: readerAdded ? "library" : "agent",
        addedAt: message.timestamp ? new Date(message.timestamp) : undefined,
      });
      filed.add(externalId);

      const row = await documentRow(id);
      if (row) await buildDocument(row, {});
      result.added.push({ documentId: id, title: body.title, from: body.author });
    } catch (error) {
      console.warn("inbox sync: a message failed", {
        messageId: item.message_id,
        error: error instanceof Error ? error.message : String(error),
      });
      result.skipped++;
    }
  }

  return result;
}
