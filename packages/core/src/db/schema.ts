import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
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

/** A raw byte string, for an image stored in the database. */
const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
});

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
 * reader is getting it. Each half names a document and, for the highlight, a
 * mark, so the app opens exactly that.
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

/**
 * The blobbies look a reader saved, if any.
 *
 * Every field is optional and the handle seeds the rest, so a reader who never
 * opens the picker still has a stable, recognisable face. It is one JSON column:
 * no upload, no object storage, no moderation of images.
 */
export interface AvatarLook {
  color?: string;
  shape?: "tall" | "wide" | "squat" | "round" | "mid";
  expression?: string;
  blush?: boolean;
  tilt?: number;
  variant?: number;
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
     * The public identity. `handle` is asked for once, at the moment the reader
     * first publishes — never before — and is the seed for the avatar. Nullable
     * because most readers never publish, and an account should not need a
     * profile to hold a library.
     */
    handle: text("handle"),
    bio: text("bio"),
    /** The avatar override. Null means the handle's seeded look. */
    look: jsonb("look").$type<AvatarLook>(),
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
    /**
     * Whether this reader's highlights join the public counts. On by default,
     * because the count carries no name and no note; off means their marks are
     * absent from every aggregate.
     */
    shareHighlights: boolean("share_highlights").notNull().default(true),
    planHour: smallint("plan_hour").notNull().default(7),
    planTimezone: text("plan_timezone").notNull().default("UTC"),
    planEmail: text("plan_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("libraries_user_unique").on(table.userId),
    unique("libraries_handle_unique").on(table.handle),
  ],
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
    /**
     * The bibliographic fields a book carries and a web page does not. Null on
     * everything that is not a book, and often null on a book that does not
     * state them. They exist so a shelf can show a byline instead of a URL.
     */
    publisher: text("publisher"),
    publishedYear: smallint("published_year"),
    language: text("language"),
    isbn: text("isbn"),
    /**
     * Whether a cover image is stored for this document. The bytes live in
     * `book_covers`, apart from the row, so the list feed never carries them.
     */
    hasCover: boolean("has_cover").notNull().default(false),

    // read — the extracted text
    markdown: text("markdown"),
    wordCount: integer("word_count"),
    contentHash: text("content_hash"),
    /**
     * The converter that produced `markdown`, when the text came from a file.
     * The hash says the text changed; this says what changed it. Null for a page
     * we fetched ourselves.
     */
    converterVersion: text("converter_version"),
    readStatus: text("read_status").notNull().default("pending"),

    // understand — describe
    topics: text("topics").array(),
    summary: text("summary"),
    /** Starter questions the co-reader shows, written with the summary. */
    questions: text("questions").array(),
    promptVersion: smallint("prompt_version"),

    /**
     * Provenance: the handle whose list this piece arrived from. One column, and
     * it is what makes a saved list feel like a recommendation rather than an
     * import. Null for anything the reader added themselves.
     */
    sourceHandle: text("source_handle"),

    /**
     * Which path put this row here: web | agent | scout | inbox | import | plan |
     * note. The library id already scopes a row to one person; this is the audit
     * trail that says how it arrived, so a stray row can be traced to the loop
     * that made it instead of guessed at.
     */
    origin: text("origin"),

    /**
     * Whether this row is the reader's reading or the agent's own material.
     *
     * `library` is what the reader added, forwarded or imported: it is what the
     * list, the counts, the filters, topics, search and the plan read. `agent`
     * is the agent's own — a filed email exchange, a system notice — kept for it
     * to read, never shown in the library whatever the read state. The row still
     * carries a read state; it is simply not a library item. This is the
     * structural rule that keeps a briefing or a bounce out of the reader's
     * shelves, so a filter bug cannot put one back.
     */
    visibility: text("visibility").notNull().default("library"),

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
    check("documents_visibility_check", sql`${table.visibility} in ('library','agent')`),
    index("documents_library_added_idx").on(table.libraryId, table.addedAt.desc(), table.id.desc()),
    // Reader highlights: every library that holds this article, found by the
    // one identity they share.
    index("documents_external_idx").on(table.externalId),
    // The pull: changes in a library, ordered by the (updated_at, id) cursor.
    index("documents_library_sync_idx").on(table.libraryId, table.updatedAt, table.id),
    index("documents_kind_idx").on(table.libraryId, table.kind),
    // The library reads: only rows the reader added, never the agent's own.
    index("documents_library_visibility_idx").on(table.libraryId, table.visibility, table.addedAt.desc()),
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

// ── book covers ───────────────────────────────────────────────────────────────

/**
 * The cover the book's own file carried, kept as it was.
 *
 * A separate table, not a column, so the document row stays a row of metadata
 * and the sync feed can say `has_cover` in one boolean. The image is served from
 * its own route and cached by the browser, never pulled through the list.
 */
export const bookCovers = pgTable("book_covers", {
  documentId: bigint("document_id", { mode: "number" })
    .primaryKey()
    .references(() => documents.id, { onDelete: "cascade" }),
  mediaType: text("media_type").notNull(),
  data: bytea("data").notNull(),
});

// ── book sections ─────────────────────────────────────────────────────────────

/**
 * A book's chapters.
 *
 * A book is one document with many chapters. Each row records one chapter: its
 * title, its order, and the lines it covers. The text is not stored here; it is
 * part of the book's markdown, and the row says which lines are the chapter. So
 * the book's text is stored once, and search, export and line citations work on
 * a book the same as on an article.
 *
 * The reader lists the chapters and shows one at a time. `start_line` and
 * `end_line` are 1-based and include both ends, the same unit passages and
 * annotations use, so a citation opens the chapter it lands in.
 */
export const bookSections = pgTable(
  "book_sections",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    documentId: bigint("document_id", { mode: "number" })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    /** The chapter's place in the book, zero-based. */
    idx: smallint("idx").notNull(),
    /** The heading text, without the marker. Empty for front matter. */
    title: text("title").notNull().default(""),
    startLine: integer("start_line").notNull().default(0),
    endLine: integer("end_line").notNull().default(0),
    wordCount: integer("word_count").notNull().default(0),
  },
  (table) => [unique("book_sections_document_idx_unique").on(table.documentId, table.idx)],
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
 * it is marked deleted so a client that was away learns it is gone.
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
    /**
     * The cross-reader identity of a span: the quote lowercased, whitespace
     * collapsed, trailing punctuation trimmed. Two readers who mark the same
     * sentence produce the same key, which is what makes a count a count.
     * Generated in the database so no client has to agree on a normalizer.
     */
    anchorKey: text("anchor_key").generatedAlwaysAs(
      sql`lower(regexp_replace(btrim(btrim(quote), '.,;:!?'), '[[:space:]]+', ' ', 'g'))`,
    ),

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
    // Reader highlights: the spans of one article, grouped by their shared key.
    index("annotations_anchor_idx").on(table.anchorKey),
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
    toAnnotationId: bigint("to_annotation_id", { mode: "number" }).references(
      () => annotations.id,
      {
        onDelete: "set null",
      },
    ),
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

// ── reading lists ────────────────────────────────────────────────────────────

/**
 * A reading list. Public, or shared with named readers.
 *
 * The rule the whole feature is built on: *nothing arrives that the reader did
 * not choose.* A list is a finished thing a person made, not a stream, so there
 * is no feed here, no ranking, and nothing that grows on its own. Neither
 * publishing nor sharing is a commitment: a list can be renamed, reordered,
 * unshared or taken down at any time, and the slug keeps working.
 *
 * `slug` is the public address (`/l/<slug>`), minted once from the title;
 * renaming the list does not move the link. `shareToken` is the private address
 * (`/s/<token>`), minted on first share and cleared on unshare. `visibility` is
 * the only thing standing between the owner's private library and another
 * reader.
 */
export const readingLists = pgTable(
  "reading_lists",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The public address: `/l/<slug>`. Stable across a rename. */
    slug: text("slug").notNull().unique(),
    title: text("title").notNull().default(""),
    description: text("description").notNull().default(""),
    /**
     * Who may read it. `private` is the default. A private list with a
     * `shareToken` is shared with named readers or a link; a private list
     * without one is a draft. `public` is Discover and the profile.
     *
     * This replaces the old `published` boolean, which could not name a
     * shared-but-not-public list honestly: it read `false` for a list that was
     * live to two people.
     */
    visibility: text("visibility").notNull().default("private"),
    /**
     * The private address: `/s/<token>`. Unguessable, because it is a
     * capability: whoever holds it may read. Minted on first share, cleared on
     * unshare. Null for a public list and for a draft.
     */
    shareToken: text("share_token").unique(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("reading_lists_visibility_check", sql`${table.visibility} in ('private','public')`),
    // Discover: public lists, newest first.
    index("reading_lists_public_idx").on(table.visibility, table.publishedAt.desc()),
    // A profile: this reader's lists.
    index("reading_lists_user_idx").on(table.userId, table.updatedAt.desc()),
  ],
);

/**
 * One piece in a list, as the public page renders it.
 *
 * A snapshot, not a join into the owner's library. The page shows the title, the
 * source and the note the author wrote, and nothing else — never the owner's
 * highlights, notes, reading state or persona. Keeping the fields here is what
 * makes that privacy line structural rather than a promise about which columns a
 * query selects.
 *
 * `documentId` is a convenience for the owner's edit screen; it is nullable and
 * the public page never reads it.
 */
export const readingListItems = pgTable(
  "reading_list_items",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    listId: bigint("list_id", { mode: "number" })
      .notNull()
      .references(() => readingLists.id, { onDelete: "cascade" }),
    /** The reading order. This is the one editorial decision a list has. */
    position: integer("position").notNull().default(0),
    /** The identity a save reuses, so a piece already in your library is a no-op. */
    externalId: text("external_id").notNull(),
    kind: text("kind").notNull().default("article"),
    title: text("title").notNull().default(""),
    url: text("url"),
    site: text("site").notNull().default(""),
    author: text("author").notNull().default(""),
    /** The author's one line about this piece. Optional. */
    note: text("note").notNull().default(""),
    /** The owner's own row, when the piece came from their library. */
    documentId: bigint("document_id", { mode: "number" }).references(() => documents.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("reading_list_items_list_idx").on(table.listId, table.position)],
);

/**
 * One reader a list is shared with, by name.
 *
 * The tray is a place, not a notification: a named share sits here until the
 * reader accepts it into their library or dismisses it. A list can reach people
 * two ways and they are independent: this table is the named audience, and
 * `reading_lists.share_token` is the link audience.
 *
 * `state` is what the tray reads. Accepting leaves the row, so the same list is
 * not offered twice and the reader can still see where a piece came from.
 */
export const listRecipients = pgTable(
  "list_recipients",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    listId: bigint("list_id", { mode: "number" })
      .notNull()
      .references(() => readingLists.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** pending | accepted | dismissed */
    state: text("state").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // A second share to the same reader is a no-op, the shape `follows` uses.
    unique("list_recipients_pair_unique").on(table.listId, table.userId),
    // The tray: this reader's pending shares, newest first.
    index("list_recipients_user_idx").on(table.userId, table.state, table.createdAt.desc()),
    check("list_recipients_state_check", sql`${table.state} in ('pending','accepted','dismissed')`),
  ],
);

// ── follows ──────────────────────────────────────────────────────────────────

/**
 * One reader follows another.
 *
 * This is the *subscription* case, the one the product rule allows: the reader
 * chose the source. Following someone means their new lists show up under
 * Following in Discover — nothing else. No notifications, no unread count, no
 * algorithm, and nothing arrives that the reader did not ask for.
 *
 * The edge is between **users**, because a reading list belongs to a user; it is
 * not a library id, which is an implementation detail of where the documents
 * live. The unique pair makes a double-follow a no-op rather than a duplicate,
 * and both directions are indexed so a follower list and a followers count are
 * both cheap.
 */
export const follows = pgTable(
  "follows",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    /** The reader doing the following. */
    followerUserId: text("follower_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The reader being followed. */
    followedUserId: text("followed_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The pair is unique, and its index also serves "who do I follow"; the
    // reverse index is what a followers count reads.
    unique("follows_pair_unique").on(table.followerUserId, table.followedUserId),
    index("follows_followed_idx").on(table.followedUserId),
  ],
);
