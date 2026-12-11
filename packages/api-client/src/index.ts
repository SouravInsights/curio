import {
  ApiError,
  type AnnotationChange,
  type AnnotationSummary,
  type ApiErrorBody,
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
  type ListInput,
  type ListCopy,
  type ListItemInput,
  type Me,
  type MyList,
  type ApiKey,
  type CreatedApiKey,
  type PlanSettings,
  type PublicList,
  type PublicProfile,
  type ReaderHighlight,
  type ReaderCard,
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
} from "./types";

/**
 * A typed client for the Curio API.
 *
 * Deliberately thin: one `request` helper, one method per endpoint, no
 * framework. The web wraps these with its own state; a native client calls them
 * directly. Nothing here validates or authorises — the API is the only place
 * that does.
 */

/** `next` is Next.js's cache hint; a non-Next runtime ignores it. */
export type ApiFetchInit = RequestInit & {
  next?: { revalidate?: number | false; tags?: string[] };
};

export type ApiFetch = (input: string, init?: ApiFetchInit) => Promise<Response>;

export interface ApiClientOptions {
  /** Origin of the API. Empty string means same-origin (the Next rewrite). */
  baseUrl: string;
  /** Override `fetch` (tests, or a customised runtime). */
  fetch?: ApiFetch;
  /** Per-request headers: the session cookie on the server, a bearer token on native. */
  headers?: () => HeadersInit | Promise<HeadersInit>;
  /** `include` in the browser so the session cookie is sent. */
  credentials?: RequestCredentials;
  /** Init applied to every request before the per-call init. */
  defaultInit?: ApiFetchInit;
}

/**
 * A transient failure is not an answer. These statuses mean the request never
 * reached the handler — a proxy throttle (429), or a gateway that could not
 * reach the instance (502/503/504) — so a bounded retry is safe and turns a
 * blip into a slow read instead of an error the reader sees.
 */
const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

/** Honour `Retry-After` when the server sends it; otherwise back off with jitter. */
function retryDelayMs(response: Response, attempt: number): number {
  const header = response.headers.get("retry-after");
  const seconds = header ? Number(header) : Number.NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 10_000);
  return Math.min(300 * 2 ** (attempt - 1) + Math.random() * 200, 5_000);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createApiClient(options: ApiClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const doFetch: ApiFetch = options.fetch ?? ((input, init) => fetch(input, init));

  /** The raw response — for a caller that streams it (the agent). */
  async function requestRaw(path: string, init?: ApiFetchInit): Promise<Response> {
    const headers = new Headers(init?.headers);
    if (options.headers) {
      new Headers(await options.headers()).forEach((value, key) => headers.set(key, value));
    }

    const signal = init?.signal ?? options.defaultInit?.signal;
    for (let attempt = 1; ; attempt++) {
      const response = await doFetch(`${baseUrl}${path}`, {
        ...options.defaultInit,
        ...init,
        headers,
        credentials: options.credentials,
      });

      if (!RETRYABLE_STATUS.has(response.status) || attempt >= MAX_ATTEMPTS || signal?.aborted) {
        if (!response.ok) {
          let body: ApiErrorBody | null = null;
          try {
            body = (await response.json()) as ApiErrorBody;
          } catch {
            body = null;
          }
          throw new ApiError(response.status, body);
        }
        return response;
      }

      // Release the throttled response's body before waiting, or the socket
      // stays checked out until the next GC.
      await response.body?.cancel().catch(() => {});
      await sleep(retryDelayMs(response, attempt));
    }
  }

  async function request<T>(path: string, init?: ApiFetchInit): Promise<T> {
    const response = await requestRaw(path, init);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  return { request, requestRaw };
}

export function createCurioApi(options: ApiClientOptions) {
  const client = createApiClient(options);
  const query = (params: Record<string, string | number | boolean | undefined>) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) search.set(key, String(value));
    }
    const qs = search.toString();
    return qs ? `?${qs}` : "";
  };

  return {
    request: client.request,

    me: {
      get: (init?: ApiFetchInit) =>
        client.request<{ data: Me }>("/api/v1/me", init).then((r) => r.data),

      /** Change the display name, the handle, the bio or the avatar look. */
      update: (
        patch: { name?: string; handle?: string; bio?: string | null; look?: AvatarLook | null },
        init?: ApiFetchInit,
      ) =>
        client
          .request<{ data: Me & { ok: boolean; reason?: string } }>("/api/v1/me", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(patch),
            ...init,
          })
          .then((r) => r.data),
    },

    lists: {
      /** Published lists from every reader, newest first. Public. */
      discover: (limit?: number, init?: ApiFetchInit) =>
        client
          .request<{ data: DiscoverList[] }>(`/api/v1/lists/discover${query({ limit })}`, init)
          .then((r) => r.data),

      /** The reader's own lists, published or not. */
      mine: (init?: ApiFetchInit) =>
        client.request<{ data: MyList[] }>("/api/v1/lists/mine", init).then((r) => r.data),

      /** One of the reader's own lists with its pieces, for the edit screen. */
      mineOne: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: { list: MyList; items: ListItemInput[] } }>(
            `/api/v1/lists/mine/${id}`,
            init,
          )
          .then((r) => r.data),

      /** Published lists by the readers this reader follows. */
      following: (limit?: number, init?: ApiFetchInit) =>
        client
          .request<{ data: DiscoverList[] }>(
            `/api/v1/lists/following${query({ limit })}`,
            init,
          )
          .then((r) => r.data),

      /** One published list. Public — no credential needed. */
      get: (slug: string, init?: ApiFetchInit) =>
        client
          .request<{ data: PublicList }>(`/api/v1/lists/${encodeURIComponent(slug)}`, init)
          .then((r) => r.data),

      /** Publish a new list. */
      publish: (body: ListInput, init?: ApiFetchInit) =>
        client
          .request<{ data: { list: MyList; url: string; handle: string } }>("/api/v1/lists", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
            ...init,
          })
          .then((r) => r.data),

      /** Edit an existing list. The slug never moves. */
      edit: (id: number, body: ListInput, init?: ApiFetchInit) =>
        client
          .request<{ data: { list: MyList; url: string; handle: string } }>(`/api/v1/lists/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
            ...init,
          })
          .then((r) => r.data),

      /** Take the page down. The pieces stay in the library. */
      unpublish: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: { ok: boolean } }>(`/api/v1/lists/${id}`, {
            method: "DELETE",
            ...init,
          })
          .then((r) => r.data),

      /** Add every piece in a list to the reader's library. */
      save: (slug: string, init?: ApiFetchInit) =>
        client
          .request<{ data: SavedList }>(`/api/v1/lists/${encodeURIComponent(slug)}/save`, {
            method: "POST",
            ...init,
          })
          .then((r) => r.data),

      /** Mint a list's private link, or return the one it already has. */
      share: (id: number, handles: string[] = [], init?: ApiFetchInit) =>
        client
          .request<{ data: ShareLink & { shared: number } }>(`/api/v1/lists/${id}/share`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ handles }),
            ...init,
          })
          .then((r) => r.data),

      /** Lists other readers shared with this reader, not yet accepted or dismissed. */
      received: (init?: ApiFetchInit) =>
        client.request<{ data: ReceivedShare[] }>("/api/v1/shares", init).then((r) => r.data),

      /** Accept a named share: every piece into the library. */
      acceptShare: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: SavedList }>(`/api/v1/shares/${id}/accept`, {
            method: "POST",
            ...init,
          })
          .then((r) => r.data),

      /** Dismiss a named share: it leaves the tray. */
      dismissShare: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: { ok: boolean } }>(`/api/v1/shares/${id}/dismiss`, {
            method: "POST",
            ...init,
          })
          .then((r) => r.data),

      /** Revoke a list's private link. The list and its public address stay. */
      unshare: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: { ok: boolean } }>(`/api/v1/lists/${id}/share`, {
            method: "DELETE",
            ...init,
          })
          .then((r) => r.data),

      /** One privately shared list, by its token. Public: the token is the key. */
      getShared: (token: string, init?: ApiFetchInit) =>
        client
          .request<{ data: PublicList }>(
            `/api/v1/lists/shared/${encodeURIComponent(token)}`,
            init,
          )
          .then((r) => r.data),

      /** Accept a privately shared list: every piece into the library. */
      saveShared: (token: string, init?: ApiFetchInit) =>
        client
          .request<{ data: SavedList }>(
            `/api/v1/lists/shared/${encodeURIComponent(token)}/save`,
            { method: "POST", ...init },
          )
          .then((r) => r.data),

      /** A title and a description for the picked pieces, or null. */
      suggest: (documentIds: number[], init?: ApiFetchInit) =>
        client
          .request<{ data: ListCopy | null }>("/api/v1/lists/suggest", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ documentIds }),
            ...init,
          })
          .then((r) => r.data),
    },

    profiles: {
      /** Readers to follow, most recent first. Public; `following` needs a session. */
      list: (limit?: number, init?: ApiFetchInit) =>
        client
          .request<{ data: ReaderCard[] }>(`/api/v1/profiles${query({ limit })}`, init)
          .then((r) => r.data),

      /** A reader's public profile. Public. */
      get: (handle: string, init?: ApiFetchInit) =>
        client
          .request<{ data: PublicProfile }>(`/api/v1/profiles/${encodeURIComponent(handle)}`, init)
          .then((r) => r.data),

      /** Follow a reader. Idempotent. */
      follow: (handle: string, init?: ApiFetchInit) =>
        client
          .request<{ data: { ok: boolean; following: boolean } }>(
            `/api/v1/profiles/${encodeURIComponent(handle)}/follow`,
            { method: "POST", ...init },
          )
          .then((r) => r.data),

      /** Stop following a reader. */
      unfollow: (handle: string, init?: ApiFetchInit) =>
        client
          .request<{ data: { ok: boolean; following: boolean } }>(
            `/api/v1/profiles/${encodeURIComponent(handle)}/follow`,
            { method: "DELETE", ...init },
          )
          .then((r) => r.data),
    },

    library: {
      list: (
        params: {
          kind?: string;
          state?: string;
          limit?: number;
          sort?: "newest" | "oldest";
          favorite?: boolean;
          topic?: string;
        } = {},
        init?: ApiFetchInit,
      ) =>
        client.request<{
          data: LibraryItem[];
          meta: { counts: Record<string, number> };
        }>(`/api/v1/library${query(params)}`, init),

      /** Add many links at once. Idempotent by identity. */
      import: (
        links: {
          url: string;
          kind?: string;
          title?: string;
          author?: string;
          sourceHandle?: string;
        }[],
        init?: ApiFetchInit,
      ) =>
        client
          .request<{
            data: {
              results: { url: string; id: number | null; created: boolean; ok: boolean }[];
            };
          }>("/api/v1/library/import", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ links }),
            ...init,
          })
          .then((r) => r.data),
    },

    topics: {
      /** The subjects in the library, with counts — the browse index. */
      list: (init?: ApiFetchInit) =>
        client.request<{ data: TopicCount[] }>("/api/v1/topics", init).then((r) => r.data),
    },

    search: {
      query: (
        params: {
          q: string;
          mode?: "hybrid" | "semantic" | "exact";
          kind?: string;
          limit?: number;
        },
        init?: ApiFetchInit,
      ) =>
        client
          .request<{ data: SearchHit[] }>(`/api/v1/search${query(params)}`, init)
          .then((r) => r.data),
    },

    guest: {
      /** Read a link with no account: get + read, nothing stored. Public. */
      read: (input: { url: string }, init?: ApiFetchInit) =>
        client
          .request<{ data: GuestRead }>("/api/v1/guest/read", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
            ...init,
          })
          .then((r) => r.data),
    },

    events: {
      /** Record one client event. Public, fire-and-forget. */
      send: (
        body: { name: string; props?: Record<string, string | number | boolean> },
        init?: ApiFetchInit,
      ) =>
        client
          .request<{ data: { ok: boolean } }>("/api/v1/events", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
            ...init,
          })
          .then((r) => r.data),
    },

    books: {
      /**
       * Bring a book file in. The file becomes markdown, the markdown becomes
       * chapters, and the book is stored. No model runs.
       */
      import: (file: File, init?: ApiFetchInit) => {
        const form = new FormData();
        form.append("file", file, file.name);
        return client
          .request<{ data: ImportedBook }>("/api/v1/books", { method: "POST", body: form, ...init })
          .then((r) => r.data);
      },
    },

    documents: {
      /** Add a link; the API reads it and returns the new document. */
      create: (input: { url: string; kind?: string }, init?: ApiFetchInit) =>
        client
          .request<{ data: { id: number; created: boolean; read: string } }>("/api/v1/documents", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
            ...init,
          })
          .then((r) => r.data),

      list: (
        params: { kind?: string; state?: string; limit?: number; sort?: "newest" | "oldest" } = {},
        init?: ApiFetchInit,
      ) =>
        client
          .request<{ data: LibraryItem[] }>(`/api/v1/documents${query(params)}`, init)
          .then((r) => r.data),

      patch: (
        id: number,
        body: { readState?: string; favorite?: boolean; readProgress?: number },
        init?: ApiFetchInit,
      ) =>
        client.request<{ data: { ok: boolean } }>(`/api/v1/documents/${id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          ...init,
        }),

      get: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: DocumentDetail }>(`/api/v1/documents/${id}`, init)
          .then((r) => r.data),

      /** Just the stored markdown, for the reader's content cache. */
      body: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: { markdown: string | null } }>(`/api/v1/documents/${id}/body`, init)
          .then((r) => r.data),

      /** A book's chapters: title and line span, in reading order. */
      sections: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: BookSection[] }>(`/api/v1/documents/${id}/sections`, init)
          .then((r) => r.data),

      /** What other readers marked on the same text. The viewer's own marks are not here. */
      highlights: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: ReaderHighlight[] }>(`/api/v1/documents/${id}/highlights`, init)
          .then((r) => r.data),

      /** Edges the agent drew to other documents, in both directions. */
      connections: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: Connections }>(`/api/v1/documents/${id}/connections`, init)
          .then((r) => r.data),

      saveAnnotation: (
        id: number,
        input: {
          clientId?: string;
          quote?: string;
          prefix?: string;
          suffix?: string;
          occurrence?: number;
          hue?: number;
          startLine?: number;
          endLine?: number;
          body?: string;
          kind?: "highlight" | "note";
        },
        init?: ApiFetchInit,
      ) =>
        client
          .request<{ data: { id: number; clientId: string } }>(
            `/api/v1/documents/${id}/annotations`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(input),
              ...init,
            },
          )
          .then((r) => r.data),
    },

    annotations: {
      /** Addressed by the mark's client-minted identity, not the Postgres row. */
      recolor: (clientId: string, hue: number, init?: ApiFetchInit) =>
        client.request<{ data: { ok: boolean } }>(`/api/v1/annotations/${clientId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ hue }),
          ...init,
        }),

      remove: (clientId: string, init?: ApiFetchInit) =>
        client.request<{ data: { ok: boolean } }>(`/api/v1/annotations/${clientId}`, {
          method: "DELETE",
          ...init,
        }),

      list: (
        params: { q?: string; archived?: "library" | "archived" | "all" } = {},
        init?: ApiFetchInit,
      ) =>
        client
          .request<{ data: AnnotationSummary[] }>(`/api/v1/annotations${query(params)}`, init)
          .then((r) => r.data),
    },

    /** Marked lines across every reader. Public: counts and quotations, no names. */
    highlights: {
      feed: (limit?: number, init?: ApiFetchInit) =>
        client
          .request<{ data: FeedHighlight[] }>(`/api/v1/highlights${query({ limit })}`, init)
          .then((r) => r.data),

      /**
       * One article's marked lines, named by its URL. Public, and the only way
       * in for a reader with no library copy — a guest.
       */
      byUrl: (url: string, init?: ApiFetchInit) =>
        client
          .request<{ data: ReaderHighlight[] }>(
            `/api/v1/highlights/article${query({ url })}`,
            init,
          )
          .then((r) => r.data),
    },

    reviews: {
      /** The marks due for recall, with the counts. */
      list: (init?: ApiFetchInit) =>
        client
          .request<{ data: { cards: ReviewCard[]; stats: ReviewStats } }>("/api/v1/reviews", init)
          .then((r) => r.data),

      grade: (clientId: string, grade: ReviewGrade, init?: ApiFetchInit) =>
        client
          .request<{ data: { clientId: string; interval: number; dueAt: string } }>(
            `/api/v1/reviews/${clientId}`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ grade }),
              ...init,
            },
          )
          .then((r) => r.data),
    },

    sync: {
      /** Apply a batch of local mutations. Idempotent on each mutation's id. */
      push: (mutations: SyncMutation[], init?: ApiFetchInit) =>
        client
          .request<{
            data: {
              applied: number[];
              failed: { seq: number; code: string; message: string }[];
            };
          }>("/api/v1/sync/push", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ mutations }),
            ...init,
          })
          .then((r) => r.data),

      /** Annotation changes since a cursor. Null cursor is a full pull. */
      pullAnnotations: (cursor: string | null, init?: ApiFetchInit) =>
        client
          .request<{
            data: { cursor: string | null; hasMore: boolean; annotations: AnnotationChange[] };
          }>(
            `/api/v1/sync/pull${query({ entity: "annotation", cursor: cursor ?? undefined })}`,
            init,
          )
          .then((r) => r.data),

      /** Document (library list) changes since a cursor. */
      pullDocuments: (cursor: string | null, init?: ApiFetchInit) =>
        client
          .request<{
            data: { cursor: string | null; hasMore: boolean; documents: DocumentChange[] };
          }>(`/api/v1/sync/pull${query({ entity: "document", cursor: cursor ?? undefined })}`, init)
          .then((r) => r.data),
    },

    ask: {
      /** Returns the raw streaming response; the caller reads the deltas. */
      stream: (
        input: { message: unknown; threadId?: number; documentId?: number },
        init?: ApiFetchInit,
      ) =>
        client.requestRaw("/api/v1/ask", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
          ...init,
        }),
    },

    threads: {
      /** Library-wide conversations, newest activity first. */
      list: (init?: ApiFetchInit) =>
        client.request<{ data: ThreadSummary[] }>("/api/v1/threads", init).then((r) => r.data),

      /** Start a library-wide conversation. */
      create: (init?: ApiFetchInit) =>
        client
          .request<{ data: { id: number } }>("/api/v1/threads", { method: "POST", ...init })
          .then((r) => r.data),

      get: (id: number, init?: ApiFetchInit) =>
        client
          .request<{
            data: {
              id: number;
              documentId: number | null;
              title: string;
              messages: ThreadMessage[];
            };
          }>(`/api/v1/threads/${id}`, init)
          .then((r) => r.data),

      remove: (id: number, init?: ApiFetchInit) =>
        client.request<{ data: { ok: boolean } }>(`/api/v1/threads/${id}`, {
          method: "DELETE",
          ...init,
        }),

      /** The co-reader conversation beside one document. */
      byDocument: (documentId: number, init?: ApiFetchInit) =>
        client
          .request<{ data: { threadId: number | null; messages: ThreadMessage[] } }>(
            `/api/v1/threads/by-document/${documentId}`,
            init,
          )
          .then((r) => r.data),

      clearDocument: (documentId: number, init?: ApiFetchInit) =>
        client.request<{ data: { ok: boolean } }>(`/api/v1/threads/by-document/${documentId}`, {
          method: "DELETE",
          ...init,
        }),
    },

    keys: {
      /** Your keys. Never the key itself, because only a hash is kept. */
      list: (init?: ApiFetchInit) =>
        client.request<{ data: ApiKey[] }>("/api/v1/keys", init).then((r) => r.data),

      /** Create one. The key is in this response and nowhere else. */
      create: (name: string, init?: ApiFetchInit) =>
        client
          .request<{ data: CreatedApiKey }>("/api/v1/keys", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name }),
            ...init,
          })
          .then((r) => r.data),

      remove: (id: number, init?: ApiFetchInit) =>
        client
          .request<{ data: { id: number; deleted: boolean } }>(`/api/v1/keys/${id}`, {
            method: "DELETE",
            ...init,
          })
          .then((r) => r.data),
    },

    suggestions: {
      /** Question chips derived from the reader's own library. */
      list: (init?: ApiFetchInit) =>
        client.request<{ data: Suggestion[] }>("/api/v1/suggestions", init).then((r) => r.data),
    },

    plan: {
      /** Today's plan, as the scheduled run wrote it. No model call. */
      get: (init?: ApiFetchInit) =>
        client.request<{ data: ReadingPlanState }>("/api/v1/plan", init).then((r) => r.data),

      /** Write a new plan now. `deliver` also emails it. Costs a model call. */
      refresh: (deliver = false, init?: ApiFetchInit) =>
        client
          .request<{ data: ReadingPlanState }>("/api/v1/plan", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ deliver }),
            ...init,
          })
          .then((r) => r.data),

      /** When the briefing runs, and where it goes. Unset fields are left alone. */
      updateSettings: (patch: Partial<PlanSettings>, init?: ApiFetchInit) =>
        client
          .request<{ data: PlanSettings }>("/api/v1/plan/settings", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(patch),
            ...init,
          })
          .then((r) => r.data),
    },
  };
}

export type CurioApi = ReturnType<typeof createCurioApi>;
export { ApiError };
export type {
  Annotation,
  AnnotationChange,
  AnnotationSummary,
  AvatarLook,
  BookSection,
  DiscoverList,
  DocumentChange,
  ApiErrorBody,
  ConnectedDocument,
  ConnectionEdge,
  Connections,
  DocumentDetail,
  FeedHighlight,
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
  ReaderHighlight,
  ReaderCard,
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
} from "./types";
