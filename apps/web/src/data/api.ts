import {
  ApiError,
  createCurioApi,
  type Annotation,
  type AnnotationChange,
  type AnnotationSummary,
  type AvatarLook,
  type Connections,
  type DiscoverList,
  type DocumentChange,
  type DocumentDetail,
  type FeedHighlight,
  type GuestRead,
  type LibraryItem,
  type ListAuthor,
  type ListCopy,
  type ListInput,
  type ListItemInput,
  type Me,
  type MyList,
  type ApiKey,
  type CreatedApiKey,
  type PlanDelivery,
  type PlanSettings,
  type PublicList,
  type PublicListItem,
  type PublicProfile,
  type ReaderHighlight,
  type ReaderCard,
  type ReadingPlan,
  type ReadingPlanRead,
  type ReadingPlanRemember,
  type ReadingPlanState,
  type ReviewCard,
  type ReviewGrade,
  type ReviewStats,
  type SavedList,
  type SearchHit,
  type Suggestion,
  type SyncMutation,
  type ThreadMessage,
  type ThreadSummary,
  type TopicCount,
} from "@curio/api-client";

export type {
  Annotation,
  AnnotationChange,
  AnnotationSummary,
  AvatarLook,
  Connections,
  DiscoverList,
  DocumentChange,
  DocumentDetail,
  GuestRead,
  LibraryItem,
  ListAuthor,
  ListCopy,
  ListInput,
  ListItemInput,
  Me,
  MyList,
  ApiKey,
  CreatedApiKey,
  PlanDelivery,
  PlanSettings,
  PublicList,
  PublicListItem,
  PublicProfile,
  FeedHighlight,
  ReaderCard,
  ReaderHighlight,
  ReadingPlan,
  ReadingPlanRead,
  ReadingPlanRemember,
  ReadingPlanState,
  ReviewCard,
  ReviewGrade,
  ReviewStats,
  SavedList,
  SearchHit,
  Suggestion,
  SyncMutation,
  ThreadMessage,
  ThreadSummary,
  TopicCount,
};

/**
 * The web's one door to the API. The endpoints live in `@curio/api-client`, so
 * the web owns no fetch of its own — only the two things the client cannot own:
 * the auth endpoints (they set the cookie on this origin) and reading the
 * agent's stream.
 *
 * `baseUrl: ""` means same-origin: Next forwards `/api/*` to the API, which
 * keeps the session cookie working without CORS or SameSite=None.
 */
const api = createCurioApi({ baseUrl: "", credentials: "include" });

export async function me(): Promise<Me | null> {
  try {
    return await api.me.get();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** Change the display name, the handle, the bio, the avatar look, or sharing. */
export const updateMe = (patch: {
  name?: string;
  handle?: string;
  bio?: string | null;
  look?: AvatarLook | null;
  /** Take this reader's highlights out of every public count, or put them back. */
  shareHighlights?: boolean;
}): Promise<Me & { ok: boolean; reason?: string }> => api.me.update(patch);

// ── reading lists ─────────────────────────────────────────────────────────────

/** Published lists from every reader, newest first. Public. */
export const discoverLists = (limit?: number): Promise<DiscoverList[]> => api.lists.discover(limit);

/** Published lists by the readers the reader follows. */
export const followingLists = (limit?: number): Promise<DiscoverList[]> =>
  api.lists.following(limit);

/** The reader's own lists, published or not. */
export const myLists = (): Promise<MyList[]> => api.lists.mine();

/** One of the reader's own lists with its pieces, for the edit screen. */
export const myListWithItems = (id: number): Promise<{ list: MyList; items: ListItemInput[] }> =>
  api.lists.mineOne(id);

/** One published list. Public — the shareable link. */
export const getPublicList = (slug: string): Promise<PublicList> => api.lists.get(slug);

/** Publish a new list. */
export const publishList = (
  body: ListInput,
): Promise<{ list: MyList; url: string; handle: string }> => api.lists.publish(body);

/** Edit an existing list. The slug never moves. */
export const editList = (
  id: number,
  body: ListInput,
): Promise<{ list: MyList; url: string; handle: string }> => api.lists.edit(id, body);

/** Take the page down; the pieces stay in the library. */
export const unpublishList = (id: number): Promise<{ ok: boolean }> => api.lists.unpublish(id);

/** Add every piece in a list to the reader's library. */
export const saveList = (slug: string): Promise<SavedList> => api.lists.save(slug);

/**
 * The quiet model call behind the composer: a title and a one-line description
 * for the picked pieces, written from what those pieces already say. Null when
 * there is nothing to write from or no model is wired.
 */
export const suggestListCopy = (documentIds: number[]): Promise<ListCopy | null> =>
  api.lists.suggest(documentIds);

/** Readers to follow, most recent first. */
export const listReaders = (limit?: number): Promise<ReaderCard[]> => api.profiles.list(limit);

/** A reader's public profile. */
export const getProfile = (handle: string): Promise<PublicProfile> => api.profiles.get(handle);

/** Follow a reader. Their published lists show up under Following. */
export const followReader = (handle: string): Promise<{ ok: boolean; following: boolean }> =>
  api.profiles.follow(handle);

/** Stop following a reader. */
export const unfollowReader = (handle: string): Promise<{ ok: boolean; following: boolean }> =>
  api.profiles.unfollow(handle);

/**
 * The OAuth continuation, when there is one.
 *
 * A sign-in that carries `oauth_query` makes better-auth's OAuth provider store
 * the pending authorization and continue it, so the reply is the next URL to
 * visit rather than a plain session.
 */
async function oauthNext(res: Response): Promise<{ url?: string } | undefined> {
  const data = (await res
    .clone()
    .json()
    .catch(() => null)) as { url?: string } | null;
  return data && typeof data.url === "string" ? { url: data.url } : undefined;
}

export async function signIn(
  email: string,
  password: string,
  oauthQuery?: string,
): Promise<{ url?: string } | undefined> {
  const res = await fetch("/api/auth/sign-in/email", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      ...(oauthQuery ? { oauth_query: oauthQuery } : {}),
    }),
  });
  if (!res.ok) throw new Error("Wrong email or password.");
  return oauthNext(res);
}

export async function signUp(
  email: string,
  password: string,
  name: string,
  oauthQuery?: string,
): Promise<{ url?: string } | undefined> {
  const res = await fetch("/api/auth/sign-up/email", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      name,
      ...(oauthQuery ? { oauth_query: oauthQuery } : {}),
    }),
  });
  if (!res.ok) throw new Error("Could not create the account.");
  return oauthNext(res);
}

/**
 * Ask for a reset link.
 *
 * The answer is the same whether or not the address exists, so the endpoint
 * cannot be used to discover who has an account here.
 */
export async function forgotPassword(email: string): Promise<void> {
  const res = await fetch("/api/auth/forget-password", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, redirectTo: "/reset-password" }),
  });
  if (!res.ok) throw new Error("Could not send the reset link. Try again.");
}

/** Set a new password from the link's token. */
export async function resetPassword(newPassword: string, token: string): Promise<void> {
  const res = await fetch("/api/auth/reset-password", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ newPassword, token }),
  });
  if (!res.ok) throw new Error("That link is invalid or has expired.");
}

/** The whole library, as one JSON object. */
export async function exportLibrary(): Promise<unknown> {
  const res = await fetch("/api/v1/me/export", { credentials: "include" });
  if (!res.ok) throw new Error("Could not export the library.");
  const body = (await res.json()) as { data: unknown };
  return body.data;
}

/** Delete the account and everything in it. */
export async function deleteAccount(): Promise<void> {
  const res = await fetch("/api/auth/delete-user", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error("Could not delete the account.");
}

/** Clear the session cookie. better-auth owns the endpoint; we own the call. */
export async function signOut(): Promise<void> {
  await fetch("/api/auth/sign-out", { method: "POST", credentials: "include" });
}

export interface LibraryCounts {
  all: number;
  unread: number;
  reading: number;
  read: number;
  archived: number;
  starred: number;
}

export const listDocuments = (
  params: {
    state?: string;
    kind?: string;
    sort?: "newest" | "oldest";
    favorite?: boolean;
    topic?: string;
  } = {},
): Promise<{ documents: LibraryItem[]; counts: LibraryCounts }> =>
  api.library.list(params).then((r) => {
    const c = r.meta?.counts ?? {};
    return {
      documents: r.data,
      counts: {
        all: c.all ?? 0,
        unread: c.unread ?? 0,
        reading: c.reading ?? 0,
        read: c.read ?? 0,
        archived: c.archived ?? 0,
        starred: c.starred ?? 0,
      },
    };
  });

export const getDocument = (id: number): Promise<DocumentDetail> => api.documents.get(id);

/** Just the stored markdown — the content cache's fetch. */
export const getBody = (id: number): Promise<{ markdown: string | null }> => api.documents.body(id);

/** What other readers highlighted in this document. */
export const getReaderHighlights = (id: number): Promise<ReaderHighlight[]> =>
  api.documents.highlights(id);

/**
 * The same, for a reader with no library copy: named by URL.
 *
 * A guest's reading never reaches the server, so there is no document id to ask
 * about. The URL is the identity they have.
 */
export const getReaderHighlightsByUrl = (url: string): Promise<ReaderHighlight[]> =>
  api.highlights.byUrl(url);

/** Marked lines across every reader, most-marked first. Public. */
export const highlightsFeed = (limit?: number): Promise<FeedHighlight[]> =>
  api.highlights.feed(limit);

/**
 * Read a link with no account.
 *
 * The guest reader's only server call: get + read, nothing stored. The guest
 * library keeps the result on the device, so a piece read before signing up is
 * still there when the guest comes back.
 */
export const guestRead = (url: string): Promise<GuestRead> => api.guest.read({ url });

/** One client event, for the guest funnel. Fire-and-forget. */
export const trackEvent = (
  name: string,
  props?: Record<string, string | number | boolean>,
): Promise<{ ok: boolean }> => api.events.send({ name, props });

/** Edges the agent drew from this document to others, in both directions. */
export const getConnections = (id: number): Promise<Connections> => api.documents.connections(id);

/** Paste a link: the API fetches and reads it with the pipeline. */
export const addLink = (url: string): Promise<{ id: number; read: string }> =>
  api.documents.create({ url });

/** Bring many links in at once, with the server's bounded concurrency. */
export const importLinks = (
  links: { url: string; kind?: string; title?: string; author?: string; sourceHandle?: string }[],
): Promise<{ results: { url: string; id: number | null; created: boolean; ok: boolean }[] }> =>
  api.library.import(links);

export const saveAnnotation = (
  documentId: number,
  input: Parameters<typeof api.documents.saveAnnotation>[1],
): Promise<{ id: number }> => api.documents.saveAnnotation(documentId, input);

export const markRead = (id: number, state: "read" | "unread"): Promise<unknown> =>
  api.documents.patch(id, { readState: state });

export const setFavorite = (id: number, favorite: boolean): Promise<unknown> =>
  api.documents.patch(id, { favorite });

export const setReadState = (
  id: number,
  state: "unread" | "reading" | "read" | "archived",
): Promise<unknown> => api.documents.patch(id, { readState: state });

export const archiveDocument = (id: number): Promise<unknown> => setReadState(id, "archived");

export const recolorAnnotation = (clientId: string, hue: number): Promise<unknown> =>
  api.annotations.recolor(clientId, hue);

export const deleteAnnotation = (clientId: string): Promise<unknown> =>
  api.annotations.remove(clientId);

/** The outbox → server. Idempotent on each mutation. */
export const syncPush = (mutations: SyncMutation[]) => api.sync.push(mutations);

/** The server → local feed, per entity. A null cursor is a full pull. */
export const syncPullAnnotations = (
  cursor: string | null,
): Promise<{ cursor: string | null; hasMore: boolean; annotations: AnnotationChange[] }> =>
  api.sync.pullAnnotations(cursor);

export const syncPullDocuments = (
  cursor: string | null,
): Promise<{ cursor: string | null; hasMore: boolean; documents: DocumentChange[] }> =>
  api.sync.pullDocuments(cursor);

export const search = (query: string, mode: "hybrid" | "exact" = "hybrid"): Promise<SearchHit[]> =>
  api.search.query({ q: query, mode });

/** The marks due for recall, and the counts. */
export const listReviews = (): Promise<{ cards: ReviewCard[]; stats: ReviewStats }> =>
  api.reviews.list();

/** Grade a recall card; the server schedules when it returns. */
export const gradeReview = (clientId: string, grade: ReviewGrade) =>
  api.reviews.grade(clientId, grade);

/** A document's conversation so far — the co-reader beside an article. */
export const getThread = (
  documentId: number,
): Promise<{ threadId: number | null; messages: ThreadMessage[] }> =>
  api.threads.byDocument(documentId);

/** Forget a document's conversation. */
export const clearThread = (documentId: number) => api.threads.clearDocument(documentId);

/** Library-wide conversations, newest first. */
export const listThreads = (): Promise<ThreadSummary[]> => api.threads.list();

/** Start a library-wide conversation. */
export const createThread = (): Promise<{ id: number }> => api.threads.create();

/** One conversation by id. */
export const getThreadById = (id: number) => api.threads.get(id);

/** Forget a conversation. */
export const deleteThread = (id: number) => api.threads.remove(id);

/** The ways into this reader's library. */
export const listSuggestions = (): Promise<Suggestion[]> => api.suggestions.list();

/** Today's reading plan, as the agent's scheduled run wrote it. No model call. */
export const getPlan = (): Promise<ReadingPlanState> => api.plan.get();

/** Write a new plan now. `deliver` also emails it. */
export const refreshPlan = (deliver = false): Promise<ReadingPlanState> =>
  api.plan.refresh(deliver);

/** Your keys for agents. Creating one returns the key exactly once. */
export const listApiKeys = (): Promise<ApiKey[]> => api.keys.list();

export const createApiKey = (name: string): Promise<CreatedApiKey> => api.keys.create(name);

export const deleteApiKey = (id: number) => api.keys.remove(id);

/** Change when the briefing runs, and where it goes. */
export const updatePlanSettings = (patch: Partial<PlanSettings>): Promise<PlanSettings> =>
  api.plan.updateSettings(patch);

/**
 * Ask the agent. The endpoint streams a UIMessage response; this reads the text
 * deltas out of it, and the citations out of the tool results.
 *
 * Citations come from tool output, never from the model's prose. A document or
 * line the retrieval did not return cannot appear as a source — the same
 * structural guarantee the agent loop makes on the server.
 */
export interface AgentSource {
  documentId: number;
  title: string;
  url: string;
  startLine: number;
  endLine: number;
  /** The first words of the actual span, so the source is recognisable. */
  snippet: string;
}

/**
 * A write the agent made while answering. The transcript shows these as actions
 * under the answer, and a reading-state change carries the state it replaced so
 * the UI can offer an undo.
 */
export interface AgentAction {
  /** The tool call id, unique within the turn. Keys the undone set. */
  id: string;
  kind: "read_state" | "annotation" | "connection" | "saved";
  /** The sentence shown on the action strip. */
  label: string;
  /** Present on a read-state change: the document it moved. */
  documentId?: number;
  /** The state to restore on undo. Null when the document could not be read. */
  previousState?: string | null;
  /** The state the agent wrote. */
  readState?: string;
}

export interface AskHandlers {
  onDelta?: (text: string) => void;
  onSources?: (sources: AgentSource[]) => void;
  /** Writes the agent made, as they happen. */
  onActions?: (actions: AgentAction[]) => void;
  /** The tool calls the agent made, so the UI can show its work. */
  onSteps?: (steps: AgentStep[]) => void;
  /** What the agent is doing right now, or null once the answer starts. */
  onPhase?: (phase: string | null) => void;
  /** Abort the stream — the composer's stop button. */
  signal?: AbortSignal;
}

/**
 * One tool call in the agent's work, as the transcript shows it. Reads only:
 * a write also becomes an `AgentAction` with an undo, so it is not listed twice.
 */
export interface AgentStep {
  id: string;
  tool: string;
  label: string;
  /** What the call returned, in one phrase: "4 results", "lines 120–133". */
  detail?: string;
  status: "running" | "done" | "error";
}

/** The tools that write. They are shown as actions, not as steps. */
const WRITE_TOOLS = new Set([
  "set_read_state",
  "save_annotation",
  "connect",
  "save_document",
  "save_note",
  "save_persona",
]);

/**
 * A sentence for a failed turn. A dropped stream is the common case — a proxy
 * closed a long, quiet request — and the raw "network error" is not the
 * reader's to decode. Never blame the model key unless that is what failed.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong. Try again.";
  if (/network error|failed to fetch|load failed|networkerror/i.test(error.message)) {
    return "The connection dropped before the answer finished. Try again.";
  }
  return error.message || "Something went wrong. Try again.";
}

/** A plain-language label for the wait a tool call creates. */
function phaseForTool(tool: string | undefined, input: unknown): string {
  const query =
    input && typeof input === "object" && typeof (input as { query?: unknown }).query === "string"
      ? (input as { query: string }).query
      : null;
  const host = (() => {
    const url =
      input && typeof input === "object" && typeof (input as { url?: unknown }).url === "string"
        ? (input as { url: string }).url
        : null;
    if (!url) return null;
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  })();

  switch (tool) {
    case "search_library":
      return query ? `Searching for “${query}”…` : "Searching the library…";
    case "read_passage":
      return "Reading…";
    case "search_annotations":
      return query ? `Reading your marks on “${query}”…` : "Reading your marks…";
    case "list_library":
      return "Looking through your library…";
    case "get_document":
      return "Opening the document…";
    case "list_topics":
      return "Reading the shape of your library…";
    case "review_queue":
      return "Finding what is due…";
    case "scout_web":
      return query ? `Scouting the web for “${query}”…` : "Scouting the web…";
    case "plan_reading":
      return "Writing today's plan…";
    case "save_document":
      return host ? `Saving ${host}…` : "Saving that link…";
    case "save_note":
      return "Writing that into your library…";
    case "save_annotation":
      return "Saving your note…";
    case "connect":
      return "Drawing a connection…";
    case "set_read_state":
      return "Updating your library…";
    case "use_skill":
      return "Picking a playbook…";
    default:
      return "Working…";
  }
}

/** A tool output, normalised into the action the transcript shows. */
function actionFrom(tool: string | undefined, output: unknown, id: string): AgentAction | null {
  if (!output || typeof output !== "object") return null;
  const o = output as Record<string, unknown>;

  if (tool === "set_read_state") {
    const documentId = typeof o.documentId === "number" ? o.documentId : undefined;
    const readState = typeof o.readState === "string" ? o.readState : undefined;
    if (documentId === undefined || !readState) return null;
    const title = typeof o.title === "string" && o.title ? o.title : `Document ${documentId}`;
    return {
      id,
      kind: "read_state",
      documentId,
      readState,
      previousState: typeof o.previousState === "string" ? o.previousState : null,
      label: labelReadState(readState, title),
    };
  }

  if (tool === "save_annotation") {
    const saved = o.saved as { documentId?: number; kind?: string } | undefined;
    if (!saved || typeof saved.documentId !== "number") return null;
    return {
      id,
      kind: "annotation",
      documentId: saved.documentId,
      label: saved.kind === "note" ? "Saved a note" : "Saved a highlight",
    };
  }

  if (tool === "connect") {
    return { id, kind: "connection", label: "Drew a connection" };
  }

  if (tool === "save_document") {
    return { id, kind: "saved", label: "Saved a link" };
  }

  if (tool === "save_note") {
    return { id, kind: "saved", label: "Wrote a note into the library" };
  }

  return null;
}

/** The action strip's sentence for one reading-state change. */
function labelReadState(state: string, title: string): string {
  switch (state) {
    case "archived":
      return `Archived ${title}`;
    case "reading":
      return `Marked ${title} as reading`;
    case "read":
      return `Marked ${title} as read`;
    default:
      return `Moved ${title} back to unread`;
  }
}

/** A tool output, normalised into the one-phrase detail the activity list shows. */
function stepDetail(tool: string, output: unknown): string | undefined {
  if (!output || typeof output !== "object") return undefined;
  const o = output as Record<string, unknown>;
  const count = (value: unknown, one: string, many: string): string | undefined => {
    if (!Array.isArray(value)) return undefined;
    return `${value.length} ${value.length === 1 ? one : many}`;
  };
  switch (tool) {
    case "search_library":
      return count(o.matches, "result", "results") ?? undefined;
    case "search_annotations":
      return count(o.annotations, "mark", "marks") ?? undefined;
    case "list_library":
      return count(o.documents, "document", "documents") ?? undefined;
    case "list_topics":
      return Array.isArray(o) ? `${o.length} topics` : undefined;
    case "read_passage":
      return typeof o.startLine === "number"
        ? `lines ${o.startLine}–${typeof o.endLine === "number" ? o.endLine : o.startLine}`
        : undefined;
    case "scout_web":
      return count(o.added, "page added", "pages added") ?? undefined;
    case "plan_reading":
      return o.plan ? "written" : "nothing to plan";
    case "review_queue":
      return count(o.cards, "mark due", "marks due") ?? undefined;
    default:
      return undefined;
  }
}

/** Keep a source preview to one readable line; the text itself is a click away. */
function snippetOf(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, 160);
}

/** One persisted tool call, as the assistant message carries it. */
export interface AgentTraceEntry {
  toolCallId: string;
  toolName: string;
  input: unknown;
  output: unknown;
}

/** The trace a stored assistant message carries, or empty when it has none. */
export function traceFromParts(parts: unknown[]): AgentTraceEntry[] {
  const part = (parts as { type?: string }[]).find(
    (candidate) => candidate.type === "data-curio-trace",
  ) as { data?: { trace?: unknown } } | undefined;
  const trace = part?.data?.trace;
  return Array.isArray(trace) ? (trace as AgentTraceEntry[]) : [];
}

/**
 * Rebuild the turn's citations, activity and writes from a persisted trace.
 * Same helpers the live stream uses, so a reloaded turn reads the same as it did
 * when it arrived.
 */
export function actionsFromTrace(trace: AgentTraceEntry[]): AgentAction[] {
  return trace
    .map((entry) => actionFrom(entry.toolName, entry.output, entry.toolCallId))
    .filter((action): action is AgentAction => action !== null);
}

export function stepsFromTrace(trace: AgentTraceEntry[]): AgentStep[] {
  return trace
    .filter((entry) => !WRITE_TOOLS.has(entry.toolName))
    .map((entry) => ({
      id: entry.toolCallId,
      tool: entry.toolName,
      label: phaseForTool(entry.toolName, entry.input).replace(/…$/, ""),
      detail: stepDetail(entry.toolName, entry.output),
      status: "done" as const,
    }));
}

export function sourcesFromTrace(trace: AgentTraceEntry[]): AgentSource[] {
  const sources = new Map<string, AgentSource>();
  for (const entry of trace) {
    for (const source of citationsFrom(entry.toolName, entry.output)) {
      sources.set(`${source.documentId}:${source.startLine}:${source.endLine}`, source);
    }
  }
  return [...sources.values()];
}

/** The citations a tool's output carries, normalized to line spans. */
function citationsFrom(tool: string | undefined, output: unknown): AgentSource[] {
  if (!output || typeof output !== "object") return [];
  const o = output as Record<string, unknown>;

  if (tool === "search_library") {
    const matches = Array.isArray(o.matches) ? o.matches : [];
    return matches.flatMap((raw) => {
      const doc = raw as {
        documentId?: number;
        title?: string;
        url?: string | null;
        passages?: { startLine?: number; endLine?: number; text?: string }[];
      };
      if (typeof doc.documentId !== "number") return [];
      return (doc.passages ?? [])
        .filter((p) => typeof p.startLine === "number" && p.startLine > 0)
        .map((p) => ({
          documentId: doc.documentId!,
          title: doc.title ?? "",
          url: doc.url ?? "",
          startLine: p.startLine!,
          endLine: p.endLine ?? p.startLine!,
          snippet: snippetOf(p.text),
        }));
    });
  }

  if (tool === "read_passage") {
    if (typeof o.documentId !== "number" || typeof o.startLine !== "number") return [];
    return [
      {
        documentId: o.documentId,
        title: typeof o.title === "string" ? o.title : "",
        url: typeof o.url === "string" ? o.url : "",
        startLine: o.startLine,
        endLine: typeof o.endLine === "number" ? o.endLine : o.startLine,
        snippet: snippetOf(o.text),
      },
    ];
  }

  if (tool === "search_annotations") {
    const annotations = Array.isArray(o.annotations) ? o.annotations : [];
    return annotations.flatMap((raw) => {
      const ann = raw as {
        documentId?: number;
        title?: string;
        url?: string | null;
        quote?: string;
        startLine?: number | null;
        endLine?: number | null;
      };
      if (typeof ann.documentId !== "number" || typeof ann.startLine !== "number") return [];
      return [
        {
          documentId: ann.documentId,
          title: ann.title ?? "",
          url: ann.url ?? "",
          startLine: ann.startLine,
          endLine: ann.endLine ?? ann.startLine,
          snippet: snippetOf(ann.quote),
        },
      ];
    });
  }

  return [];
}

export async function ask(
  target: { threadId?: number; documentId?: number },
  question: string,
  handlers: AskHandlers = {},
): Promise<number | null> {
  const res = await api.ask.stream(
    {
      ...target,
      message: {
        id: crypto.randomUUID(),
        role: "user",
        parts: [{ type: "text", text: question }],
      },
    },
    { signal: handlers.signal },
  );

  // The server names the thread on a header, so a brand-new conversation can be
  // continued without a round trip before the first answer.
  const threadId = Number(res.headers.get("x-curio-thread")) || null;

  const reader = res.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder();
  let buffer = "";
  // A tool's name rides on its input chunk; the output chunk carries only the
  // call id. Track the pair so a result can be read as the tool that made it.
  const toolNames = new Map<string, string>();
  const sources = new Map<string, AgentSource>();
  const actions = new Map<string, AgentAction>();
  const steps = new Map<string, AgentStep>();
  const emit = () => handlers.onSources?.([...sources.values()]);
  const emitActions = () => handlers.onActions?.([...actions.values()]);
  const emitSteps = () => handlers.onSteps?.([...steps.values()]);

  // The answer only starts after the model decides to search, the tool runs and
  // the model writes its first token — ten seconds of nothing, without this.
  handlers.onPhase?.("Thinking…");

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let part: {
        type?: string;
        delta?: string;
        toolCallId?: string;
        toolName?: string;
        input?: unknown;
        output?: unknown;
        errorText?: string;
      };
      try {
        part = JSON.parse(payload);
      } catch {
        continue; // keep-alives and non-JSON frames
      }
      if (part.type === "text-delta" && part.delta) {
        handlers.onPhase?.(null);
        handlers.onDelta?.(part.delta);
      } else if (part.type === "tool-input-available" && part.toolCallId && part.toolName) {
        toolNames.set(part.toolCallId, part.toolName);
        handlers.onPhase?.(phaseForTool(part.toolName, part.input));
        if (!WRITE_TOOLS.has(part.toolName)) {
          steps.set(part.toolCallId, {
            id: part.toolCallId,
            tool: part.toolName,
            label: phaseForTool(part.toolName, part.input).replace(/…$/, ""),
            status: "running",
          });
          emitSteps();
        }
      } else if (part.type === "tool-output-error" && part.toolCallId) {
        const step = steps.get(part.toolCallId);
        if (step) {
          steps.set(part.toolCallId, {
            ...step,
            status: "error",
            detail: part.errorText?.slice(0, 80),
          });
          emitSteps();
        }
      } else if (part.type === "tool-output-available" && part.toolCallId) {
        const tool = toolNames.get(part.toolCallId);
        const step = steps.get(part.toolCallId);
        if (step && tool) {
          steps.set(part.toolCallId, {
            ...step,
            status: "done",
            detail: stepDetail(tool, part.output),
          });
          emitSteps();
        }
        for (const source of citationsFrom(tool, part.output)) {
          sources.set(`${source.documentId}:${source.startLine}:${source.endLine}`, source);
        }
        emit();
        const action = actionFrom(tool, part.output, part.toolCallId);
        if (action) {
          actions.set(part.toolCallId, action);
          emitActions();
        }
        handlers.onPhase?.("Writing…");
      }
    }
  }

  return threadId;
}
