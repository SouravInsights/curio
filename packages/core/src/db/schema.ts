import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

/**
 * The library.
 *
 * The decision that makes this a library and not a list of links:
 * a **document** is any reading item — article, newsletter, book, PDF, note —
 * identified by `(library_id, external_id)`. A URL is one kind of external id,
 * not the identity. Everything downstream (passages, annotations, retrieval)
 * is source-agnostic.
 *
 * Embedding width is fixed here at 1536 (`text-embedding-3-small`). Changing the
 * model means changing this column and re-embedding — one migration, one run.
 */

// ── identity ────────────────────────────────────────────────────────────────
// Owned by better-auth (see auth-schema.ts). Re-exported so drizzle-kit sees
// them from the one schema file.

export * from "./auth-schema";
import { user } from "./auth-schema";

/**
 * The reading plan: the agent's own daily pick, written on a schedule instead of
 * asked for. One thing to read, one thing to remember, each with the reason this
 * reader is getting it. The two halves are pointers, not prose, so the app can
 * open the exact document and the exact mark.
 */
export interface ReadingPlan {
  /** One or two sentences to the reader. The nudge, not a report. */
  message: string;
  read: {
    documentId: number;
    title: string;
    url: string | null;
    kind: string;
    /** Why this one, for this reader. Specific, not praise. */
    why: string;
    /** Reading time from the stored word count, not from the model. */
    minutes: number | null;
    /** The line to open at, so the nudge lands on the sentence that matters. */
    startLine: number | null;
    /** How far in, when the pick is one they already started. */
    progress: number | null;
  } | null;
  remember: {
    clientId: string;
    documentId: number;
    title: string;
    quote: string;
    /** Why it matters now, for this reader. */
    why: string;
    startLine: number | null;
    endLine: number | null;
  } | null;
}

/** A user's library. One per user today; the row keeps the door open for more. */
export const libraries = pgTable(
  "libraries",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull().default("My library"),
    /**
     * The reader's profile: a short, model-written portrait — interests, reading
     * behaviour, taste, and how to pitch to them. Written by the `build-persona`
     * skill through `save_persona`; injected into the agent's instructions so
     * personalization costs no search. Null until built.
     */
    profile: text("profile"),
    profileUpdatedAt: timestamp("profile_updated_at", { withTimezone: true }),
    /**
     * The Ask tab's questions: written from the library by a model, kept until
     * they go stale. A question that does not retrieve real material never
     * reaches here.
     */
    suggestions: text("suggestions").array(),
    suggestionsUpdatedAt: timestamp("suggestions_updated_at", { withTimezone: true }),
    /**
     * The daily plan, and when it was written. Null until the first run. A plan
     * is stale after a day, so the scheduled job regenerates rather than piling
     * up: today's pick replaces yesterday's.
     */
    plan: jsonb("plan").$type<ReadingPlan>(),
    planAt: timestamp("plan_at", { withTimezone: true }),
    /**
     * The briefing's controls, per reader.
     *
     * `planHour` is a local hour (0-23) in `planTimezone` (IANA), because "7am"
     * means the reader's 7am, not the server's. `planEmail` overrides the
     * address they signed up with; unset, the briefing goes to that one.
     */
    planEnabled: boolean("plan_enabled").notNull().default(true),
    planHour: smallint("plan_hour").notNull().default(7),
    planTimezone: text("plan_timezone").notNull().default("UTC"),
    planEmail: text("plan_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("libraries_user_unique").on(table.userId)],
);

// ── documents ────────────────────────────────────────────────────────────────

export const documents = pgTable(
  "documents",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    libraryId: bigint("library_id", { mode: "number" })
      .notNull()
      .references(() => libraries.id, { onDelete: "cascade" }),
    /** article | newsletter | book | pdf | note | video | thread | other */
    kind: text("kind").notNull().default("article"),
    /** The identity within the library — a normalized URL for web, `<source>:<id>` otherwise. */
    externalId: text("external_id").notNull(),
    url: text("url"),
    title: text("title").notNull().default(""),
    author: text("author").notNull().default(""),
    site: text("site").notNull().default(""),
    description: text("description").notNull().default(""),

    // read — the extracted text
    markdown: text("markdown"),
    wordCount: integer("word_count"),
    contentHash: text("content_hash"),
    readStatus: text("read_status").notNull().default("pending"),

    // understand — describe
    topics: text("topics").array(),
    summary: text("summary"),
    /** Starter questions the co-reader shows, written with the summary. */
    questions: text("questions").array(),
    promptVersion: smallint("prompt_version"),

    // reading state
    readState: text("read_state").notNull().default("unread"),
    favorite: boolean("favorite").notNull().default(false),
    /** How far in, 0–100. Written by the reader as it scrolls; 0 until opened. */
    readProgress: smallint("read_progress").notNull().default(0),
    /** When the reader last had it open. Feeds "continue reading" and the plan. */
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),

    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("documents_identity_unique").on(table.libraryId, table.externalId),
    check(
      "documents_kind_check",
      sql`${table.kind} in ('article','newsletter','book','pdf','note','video','thread','other')`,
    ),
    check(
      "documents_read_status_check",
      sql`${table.readStatus} in ('pending','ok','thin','failed')`,
    ),
    check(
      "documents_read_state_check",
      sql`${table.readState} in ('unread','reading','read','archived')`,
    ),
    index("documents_library_added_idx").on(table.libraryId, table.addedAt.desc(), table.id.desc()),
    // The pull: changes in a library, ordered by the (updated_at, id) cursor.
    index("documents_library_sync_idx").on(table.libraryId, table.updatedAt, table.id),
    index("documents_kind_idx").on(table.libraryId, table.kind),
    // "every word you've read": literal search over the whole stored page.
    index("documents_fts_idx").using("gin", sql`to_tsvector('english', ${table.markdown})`),
  ],
);

// ── passages ──────────────────────────────────────────────────────────────────

/**
 * A citable span. Every passage carries its offset and line range in the stored
 * markdown, so a citation can point at lines, not just a document.
 */
export const passages = pgTable(
  "passages",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    documentId: bigint("document_id", { mode: "number" })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    idx: smallint("idx").notNull(),
    content: text("content").notNull(),
    tokenCount: smallint("token_count").notNull().default(0),
    /** summary | prose | code — summaries are first class, code filterable. */
    unitType: text("unit_type").notNull().default("prose"),
    /** ATX heading path the passage sits under, e.g. "Exit animations › Timing". */
    heading: text("heading"),

    // line-level anchoring — the citation unit
    startOffset: integer("start_offset").notNull().default(0),
    endOffset: integer("end_offset").notNull().default(0),
    startLine: integer("start_line").notNull().default(0),
    endLine: integer("end_line").notNull().default(0),

    embedding: vector("embedding", { dimensions: 1536 }).notNull(),
  },
  (table) => [
    unique("passages_document_idx_unique").on(table.documentId, table.idx),
    index("passages_document_idx").on(table.documentId),
    index("passages_embedding_hnsw_idx").using("hnsw", table.embedding.op("vector_cosine_ops")),
    index("passages_fts_idx").using("gin", sql`to_tsvector('english', ${table.content})`),
  ],
);

// ── annotations ───────────────────────────────────────────────────────────────

/**
 * Highlights and notes. Generalizes the app's `highlights` (owner-only writes):
 * here `library_id` owns the mark, `kind` splits a highlight from a note, and a
 * note can carry `body`. Anchoring is unchanged — quote + prefix/suffix +
 * occurrence — so a mark re-finds its spot after a re-read, or goes `stale`.
 *
 * Two identities. `id` is the Postgres row and the target of `connections`'
 * FKs — internal. `client_id` is the mark's durable identity: the client mints
 * it (a UUID) before the server has ever seen the row, which is what lets an
 * offline highlight be created, synced idempotently, and named in the outbox.
 * Every surface outside this table addresses a mark by `client_id`.
 *
 * `updated_at` + `deleted_at` are the sync feed. A mark is never hard-deleted;
 * it gets a tombstone so a client that was away learns it is gone.
 */
export const annotations = pgTable(
  "annotations",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    /** The sync identity. Client-minted; the server upserts on it. */
    clientId: uuid("client_id").notNull().defaultRandom().unique(),
    documentId: bigint("document_id", { mode: "number" })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    libraryId: bigint("library_id", { mode: "number" })
      .notNull()
      .references(() => libraries.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("highlight"),
    quote: text("quote").notNull().default(""),
    prefix: text("prefix").notNull().default(""),
    suffix: text("suffix").notNull().default(""),
    occurrence: smallint("occurrence").notNull().default(0),
    startLine: integer("start_line"),
    endLine: integer("end_line"),
    hue: smallint("hue").notNull().default(3),
    /** A note's own words. Empty for a plain highlight. */
    body: text("body").notNull().default(""),
    stale: boolean("stale").notNull().default(false),

    // recall — spaced repetition over the reader's own marks. A null `review_due_at`
    // means never reviewed, which the queue treats as due. Grading sets the next
    // one; the history lives in `reading_events` (`kind = 'review'`).
    reviewDueAt: timestamp("review_due_at", { withTimezone: true }),
    reviewInterval: smallint("review_interval").notNull().default(0),
    reviewCount: smallint("review_count").notNull().default(0),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Soft delete — the sync feed must be able to report a removal. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    check("annotations_kind_check", sql`${table.kind} in ('highlight','note')`),
    index("annotations_document_idx").on(table.documentId),
    index("annotations_library_idx").on(table.libraryId),
    // The recall queue: due marks in a library.
    index("annotations_review_idx").on(table.libraryId, table.reviewDueAt),
    // The pull: changes in a library, ordered by the (updated_at, id) cursor.
    index("annotations_library_sync_idx").on(table.libraryId, table.updatedAt, table.id),
  ],
);

// ── reading history & connections ──────────────────────────────────────────────

/** What you actually did: opened, progressed, finished, highlighted. */
export const readingEvents = pgTable(
  "reading_events",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    documentId: bigint("document_id", { mode: "number" })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    libraryId: bigint("library_id", { mode: "number" })
      .notNull()
      .references(() => libraries.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** Free-form: percent read, the annotation id, the recall grade. */
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("reading_events_document_idx").on(table.documentId),
    index("reading_events_library_created_idx").on(table.libraryId, table.createdAt.desc()),
  ],
);

/** An edge the agent drew between two things you read. */
export const connections = pgTable(
  "connections",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    libraryId: bigint("library_id", { mode: "number" })
      .notNull()
      .references(() => libraries.id, { onDelete: "cascade" }),
    fromDocumentId: bigint("from_document_id", { mode: "number" })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    toDocumentId: bigint("to_document_id", { mode: "number" })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    fromAnnotationId: bigint("from_annotation_id", { mode: "number" }).references(
      () => annotations.id,
      { onDelete: "set null" },
    ),
    toAnnotationId: bigint("to_annotation_id", { mode: "number" }).references(() => annotations.id, {
      onDelete: "set null",
    }),
    /** agrees | contradicts | extends | references | related */
    kind: text("kind").notNull().default("related"),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("connections_library_idx").on(table.libraryId),
    index("connections_from_idx").on(table.fromDocumentId),
    index("connections_to_idx").on(table.toDocumentId),
  ],
);

// ── conversations ────────────────────────────────────────────────────────────

/**
 * A conversation about a document. One per (library, document), so opening a
 * piece resumes the thread you already had about it instead of starting over.
 * The agent reads the whole thread back on the next turn — that is what makes
 * it a companion and not a search box.
 */
export const threads = pgTable(
  "threads",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    libraryId: bigint("library_id", { mode: "number" })
      .notNull()
      .references(() => libraries.id, { onDelete: "cascade" }),
    documentId: bigint("document_id", { mode: "number" }).references(() => documents.id, {
      onDelete: "cascade",
    }),
    /** The first question, so a list of conversations is scannable. */
    title: text("title").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("threads_library_document_unique").on(table.libraryId, table.documentId),
    index("threads_library_idx").on(table.libraryId, table.updatedAt.desc()),
  ],
);

/**
 * One turn in a thread. `parts` is the UIMessage part list verbatim, so the
 * client can replay the conversation exactly as the model saw it. No tool
 * results are stored: they are live-only, and a citation is re-derived on the
 * next ask anyway.
 */
export const threadMessages = pgTable(
  "thread_messages",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    threadId: bigint("thread_id", { mode: "number" })
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    libraryId: bigint("library_id", { mode: "number" })
      .notNull()
      .references(() => libraries.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    parts: jsonb("parts").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("thread_messages_role_check", sql`${table.role} in ('user','assistant')`),
    index("thread_messages_thread_idx").on(table.threadId, table.createdAt),
  ],
);

// ── api keys ────────────────────────────────────────────────────────────────

/**
 * A key a machine uses instead of a browser session.
 *
 * The session cookie is for a browser, and an agent is not one. Before this, the
 * only way to reach the MCP endpoint was to hand over a session token, which is
 * the same credential the browser holds, lives as long as the browser session,
 * and can only be revoked by signing out.
 *
 * A key is the conventional answer, so it is called one: named, deleted on its
 * own without signing anyone out, and stored as a hash so a leaked row is not a
 * usable key.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** What the reader called it: "Claude", "Cursor", "the laptop". */
    name: text("name").notNull().default(""),
    /** sha256 of the key. The key itself is shown once and never stored. */
    keyHash: text("key_hash").notNull().unique(),
    /** The first few characters, so a list can tell two of them apart. */
    prefix: text("prefix").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("api_keys_user_idx").on(table.userId)],
);
