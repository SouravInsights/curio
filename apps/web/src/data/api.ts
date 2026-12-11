import {
  ApiError,
  createCurioApi,
  type Annotation,
  type AnnotationChange,
  type AnnotationSummary,
  type AvatarLook,
  type BookSection,
  type Connections,
  type DiscoverList,
  type DocumentChange,
  type DocumentDetail,
  type FeedHighlight,
  type GuestRead,
  type ImportedBook,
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
  type ShareLink,
  type ReceivedShare,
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
  BookSection,
  Connections,
  DiscoverList,
  DocumentChange,
  DocumentDetail,
  GuestRead,
  ImportedBook,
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
  ShareLink,
  ReceivedShare,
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
export const api = createCurioApi({ baseUrl: "", credentials: "include" });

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

/** One privately shared list, by its token. Public: the token is the key. */
export const getSharedList = (token: string): Promise<PublicList> => api.lists.getShared(token);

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

/** Mint a list's private link, or return the one it already has. */
export const shareList = (
  id: number,
  handles: string[] = [],
): Promise<ShareLink & { shared: number }> => api.lists.share(id, handles);

/** Lists other readers shared with this reader, not yet accepted or dismissed. */
export const receivedShares = (): Promise<ReceivedShare[]> => api.lists.received();

/** Accept a named share: every piece into the library. */
export const acceptReceivedShare = (id: number): Promise<SavedList> => api.lists.acceptShare(id);

/** Dismiss a named share: it leaves the tray. */
export const dismissReceivedShare = (id: number): Promise<{ ok: boolean }> =>
  api.lists.dismissShare(id);

/** Revoke a list's private link. The list and its public address stay. */
export const unshareList = (id: number): Promise<{ ok: boolean }> => api.lists.unshare(id);

/** Add every piece in a list to the reader's library. */
export const saveList = (slug: string): Promise<SavedList> => api.lists.save(slug);

/** Accept a privately shared list. */
export const saveSharedList = (token: string): Promise<SavedList> => api.lists.saveShared(token);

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

/** A book's chapters: title and line span, in reading order. */
export const getSections = (id: number): Promise<BookSection[]> => api.documents.sections(id);

/** Bring a book file in. Returns the book it made. */
export const importBook = (file: File): Promise<ImportedBook> => api.books.import(file);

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
