/**
 * The shapes the API returns. Kept in step with the route schemas by hand for
 * now; the raw OpenAPI document at `/documentation/json` is the source a
 * generated client would read when that becomes worth the machinery.
 */

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: { field: string; message: string }[];
    why?: string;
    fix?: string;
  };
}

/** Every non-2xx response, in one type. `status` and the body both survive. */
export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | null;

  constructor(status: number, body: ApiErrorBody | null) {
    super(body?.error?.message ?? `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export interface Me {
  id: string;
  email: string;
  name: string;
  /** The public handle, without the `@`. Null until the first publish. */
  handle: string | null;
  bio: string | null;
  /** The blobbies look, if the reader saved one. The handle seeds the rest. */
  look: AvatarLook | null;
  /** Whether this reader's highlights join the public counts. */
  shareHighlights: boolean;
}

/** The blobbies avatar override stored on the library row. */
export interface AvatarLook {
  color?: string;
  shape?: "tall" | "wide" | "squat" | "round" | "mid";
  expression?: string;
  blush?: boolean;
  tilt?: number;
  variant?: number;
}

export interface LibraryItem {
  id: number;
  externalId: string;
  title: string;
  url: string | null;
  site: string;
  author: string;
  /** The bibliographic fields a book carries; null on everything else. */
  publisher: string | null;
  publishedYear: number | null;
  language: string | null;
  /** Whether a cover image is stored; the bytes are served from the document's route. */
  hasCover: boolean;
  kind: string;
  readState: string;
  favorite: boolean;
  readProgress: number;
  lastReadAt: string | null;
  summary: string | null;
  topics: string[] | null;
  questions: string[] | null;
  wordCount: number | null;
  /** The handle a saved list came from, for the row's provenance line. */
  sourceHandle: string | null;
  addedAt: string;
}

/** A book's chapter: its title, its order, and the lines it covers. */
export interface BookSection {
  idx: number;
  title: string;
  startLine: number;
  endLine: number;
  wordCount: number;
}

/** What importing a book file answers with. */
export interface ImportedBook {
  id: number;
  created: boolean;
  chapters: number;
  words: number;
}

export interface Annotation {
  /** The mark's durable identity — client-minted, the name every surface uses. */
  clientId: string;
  id: number;
  documentId: number;
  kind: "highlight" | "note";
  quote: string;
  prefix: string;
  suffix: string;
  occurrence: number;
  hue: number;
  body: string;
  startLine: number | null;
  endLine: number | null;
}

export interface DocumentDetail {
  id: number;
  externalId: string;
  url: string | null;
  title: string;
  author: string;
  site: string;
  kind: string;
  summary: string | null;
  topics: string[] | null;
  questions: string[] | null;
  wordCount: number | null;
  readState: string;
  favorite: boolean;
  addedAt: string;
  markdown: string | null;
  annotations: Annotation[];
}

export interface SearchPassage {
  content: string;
  startLine: number;
  endLine: number;
  unitType: string;
  heading: string | null;
}

export interface SearchHit {
  documentId: number;
  externalId: string;
  url: string | null;
  title: string;
  kind: string;
  score: number;
  passages: SearchPassage[];
}

/** A page read for a guest: the pipeline's get + read, no stored document. */
export interface GuestRead {
  url: string;
  title: string;
  author: string;
  site: string;
  description: string;
  markdown: string;
  wordCount: number;
}

export interface AnnotationSummary {
  clientId: string;
  documentId: number;
  title: string;
  kind: string;
  quote: string;
  body: string;
  hue: number;
  startLine: number | null;
  endLine: number | null;
}

/**
 * A span other readers marked on the same text.
 *
 * The anchor is `(quote, occurrence)`, the same pair a mark stores, so the
 * reader places it with the engine it already has. `readers` counts readers, not
 * rows, and never includes the viewer.
 */
export interface ReaderHighlight {
  quote: string;
  occurrence: number;
  readers: number;
  /** Only readers who already publish a handle. Capped at three. */
  handles: string[];
}

/** A marked line in the public feed, with the piece it came from. */
export interface FeedHighlight {
  externalId: string;
  quote: string;
  occurrence: number;
  readers: number;
  title: string;
  url: string | null;
  site: string;
  author: string;
}

/** One door on the browse page: a topic, with how much is behind it. */
export interface TopicCount {
  name: string;
  count: number;
}

/** A mark waiting to be recalled, and how often it has been seen. */
export interface ReviewCard {
  clientId: string;
  documentId: number;
  title: string;
  site: string;
  author: string;
  quote: string;
  body: string;
  startLine: number | null;
  endLine: number | null;
  reviewCount: number;
  reviewInterval: number;
  /** What each grade would set next, as the buttons show it. */
  preview: Record<ReviewGrade, string>;
}

export interface ReviewStats {
  due: number;
  total: number;
}

export type ReviewGrade = "again" | "hard" | "good" | "easy";

/** One way into the library on the Ask tab. `action` is a skill; `subject` is the library's map. */
export interface Suggestion {
  kind: "action" | "subject";
  question: string;
}

/** The piece the agent picked to read today, and the line to open at. */
export interface ReadingPlanRead {
  documentId: number;
  title: string;
  url: string | null;
  kind: string;
  /** The reason to open it: the connection, the concrete handle, or why now. */
  why: string;
  minutes: number | null;
  startLine: number | null;
  /** How far in, when the pick is one the reader already started. */
  progress: number | null;
}

/** The reader's own highlight the agent brought back. */
export interface ReadingPlanRemember {
  clientId: string;
  documentId: number;
  title: string;
  quote: string;
  why: string;
  startLine: number | null;
  endLine: number | null;
}

/**
 * The agent's own pick for today, written on a schedule rather than asked for.
 * The two halves are pointers, so the app can open the exact document and line.
 */
export interface ReadingPlan {
  message: string;
  read: ReadingPlanRead | null;
  remember: ReadingPlanRemember | null;
}

/** A key an agent uses instead of a browser session. */
export interface ApiKey {
  id: number;
  name: string;
  /** The first characters, so a list can tell two apart. */
  prefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

/** Creating returns the key once. Only its hash is ever stored. */
export interface CreatedApiKey extends ApiKey {
  key: string;
}

/** The reader's controls for the briefing. */
export interface PlanSettings {
  enabled: boolean;
  /** Local hour, 0-23, in `timezone`. */
  hour: number;
  /** IANA zone, e.g. Asia/Kolkata. */
  timezone: string;
  /** Overrides the account address. Null sends it to the account email. */
  email: string | null;
}

/** Whether a write also put the plan in the reader's inbox. */
export type PlanDelivery = "email" | "none";

/** The plan, when it was written, and the reader's controls. */
export interface ReadingPlanState {
  plan: ReadingPlan | null;
  at: string | null;
  settings: PlanSettings;
  /** The agent's own mail address on this deployment. Null when unconfigured. */
  agentAddress: string | null;
  /** Only on a write: where it went, if it went anywhere. */
  delivery?: PlanDelivery;
}

/** One turn in a document's conversation. `parts` is the UIMessage part list. */
export interface ThreadMessage {
  id: string;
  role: "user" | "assistant";
  parts: unknown[];
}

/** A library-wide conversation, as the list shows it. */
export interface ThreadSummary {
  id: number;
  title: string;
  updatedAt: number;
  preview: string;
}

/** An edge the agent drew between two documents, and the other end's metadata. */
export interface ConnectionEdge {
  id: number;
  fromDocumentId: number;
  toDocumentId: number;
  kind: string;
  note: string;
}

export interface ConnectedDocument {
  id: number;
  title: string;
  url: string | null;
}

// ── sync ──────────────────────────────────────────────────────────────────────

/** One row of the pull feed. A removed mark arrives as `deleted: true`, not absent. */
export interface AnnotationChange {
  clientId: string;
  documentId: number;
  kind: "highlight" | "note";
  quote: string;
  prefix: string;
  suffix: string;
  occurrence: number;
  hue: number;
  body: string;
  startLine: number | null;
  endLine: number | null;
  stale: boolean;
  deleted: boolean;
  updatedAt: number;
}

/** One row of the document pull feed — the library list's local row. */
/**
 * A change to the library list. `hidden: true` means delete the row. It arrives
 * when a document is deleted or stops being a library item, so a device that
 * already had it learns to let go.
 */
export type DocumentChange =
  | { id: number; hidden: true; updatedAt: number }
  | {
      id: number;
      hidden: false;
      externalId: string;
      title: string;
      url: string | null;
      site: string;
      author: string;
      /** The bibliographic fields a book carries; null on everything else. */
      publisher: string | null;
      publishedYear: number | null;
      language: string | null;
      /** Whether a cover image is stored; the bytes are served from its route. */
      hasCover: boolean;
      kind: string;
      readState: string;
      favorite: boolean;
      readProgress: number;
      lastReadAt: number | null;
      summary: string | null;
      topics: string[] | null;
      questions: string[] | null;
      wordCount: number | null;
      /** The handle a saved list came from, for the row's provenance line. */
      sourceHandle: string | null;
      addedAt: number;
      updatedAt: number;
    };

/** A local mutation on its way to the server. Idempotent. */
export type SyncMutation =
  | {
      seq: number;
      entity: "annotation";
      op: "upsert" | "delete";
      id: string;
      payload?: Record<string, unknown>;
    }
  | {
      seq: number;
      entity: "document";
      op: "patch";
      id: string;
      payload: Record<string, unknown>;
    };

export interface Connections {
  edges: ConnectionEdge[];
  documents: ConnectedDocument[];
}

// ── reading lists ─────────────────────────────────────────────────────────────

/** A reader's public identity: the handle, the display name, the avatar look. */
export interface ListAuthor {
  handle: string;
  name: string;
  look: AvatarLook | null;
}

/** One piece on a public list page. Never the owner's library row. */
export interface PublicListItem {
  position: number;
  title: string;
  url: string | null;
  site: string;
  author: string;
  kind: string;
  note: string;
}

/** The public page: `/l/<slug>`. */
export interface PublicList {
  slug: string;
  title: string;
  description: string;
  publishedAt: string | null;
  author: ListAuthor;
  items: PublicListItem[];
}

/** A card in Discover. */
export interface DiscoverList {
  slug: string;
  title: string;
  description: string;
  publishedAt: string | null;
  itemCount: number;
  preview: string[];
  author: ListAuthor;
}

/** One of the reader's own lists, published or not. */
export interface MyList {
  id: number;
  slug: string;
  title: string;
  description: string;
  published: boolean;
  /** Whether a private link exists. Never exposed on someone else's profile. */
  shared: boolean;
  publishedAt: string | null;
  itemCount: number;
  updatedAt: string;
}

/** One piece when publishing a list. */
export interface ListItemInput {
  documentId?: number | null;
  externalId?: string;
  kind?: string;
  title: string;
  url?: string | null;
  site?: string;
  author?: string;
  note?: string;
}

/** The private address of a shared list, minted once and revocable. */
export interface ShareLink {
  token: string;
  url: string;
}

/** A list waiting in the reader's tray, from another reader. */
export interface ReceivedShare {
  listId: number;
  slug: string;
  title: string;
  description: string;
  handle: string;
  name: string;
  look: AvatarLook | null;
  itemCount: number;
  preview: string[];
  sharedAt: string;
}

/** The body of publish and edit — the same shape, because it is the same screen. */
export interface ListInput {
  title: string;
  description?: string;
  items: ListItemInput[];
  /** Defaults to true. A share saves the same list private instead. */
  published?: boolean;
}

/** What a save reports back, piece by piece. */
export interface SavedList {
  handle: string;
  title: string;
  added: number;
  skipped: number;
  pieces: { title: string; id: number | null; created: boolean; ok: boolean }[];
}

/** The quiet model call's answer: a title and a one-line description. */
export interface ListCopy {
  title: string;
  description: string;
  /** `model` when the model wrote it, `fallback` when the topics did. */
  source: "model" | "fallback";
}

/** A public profile: `@handle`, the lists behind it, and the viewer's edge. */
export interface PublicProfile {
  handle: string;
  name: string;
  bio: string | null;
  look: AvatarLook | null;
  followers: number;
  followingCount: number;
  /** Whether the viewer follows them. False for a signed-out visitor. */
  following: boolean;
  lists: MyList[];
}

/**
 * A reader in Discover's people list. They are only here because they published
 * at least one list — the directory is output, not sign-ups.
 */
export interface ReaderCard {
  handle: string;
  name: string;
  bio: string | null;
  look: AvatarLook | null;
  listCount: number;
  followers: number;
  following: boolean;
  latestAt: string | null;
}
