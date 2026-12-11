"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as api from "@/data/api";
import type {
  DiscoverList,
  ImportedBook,
  Me,
  PlanSettings,
  PublicProfile,
  ReaderCard,
  ReadingPlanState,
  ReceivedShare,
  ReviewGrade,
} from "@/data/api";
import { clearSnapshots, useSnapshottedQuery, writeSnapshot } from "@/shell/snapshot";

/**
 * **Server-computed** state.
 *
 * Search, the agent, the review queue, conversations and connections are
 * computed by the server and have no local row. Everything the reader owns — the
 * library list, read state, marks, topics — is local-first and lives in
 * `@/lib/local`, and paints on the first frame.
 *
 * The server-computed surfaces are read through `useSnapshottedQuery`: the last
 * answer is the first paint, and the request revalidates behind it. A repeat
 * visit shows what the reader saw last time, not a skeleton.
 */

export const keys = {
  me: ["me"] as const,
  search: (query: string) => ["search", query] as const,
  connections: (id: number) => ["connections", id] as const,
  readerHighlights: (key: number | string) => ["reader-highlights", key] as const,
  reviews: ["reviews"] as const,
  thread: (documentId: number) => ["thread", documentId] as const,
  threads: ["threads"] as const,
  suggestions: ["suggestions"] as const,
  plan: ["plan"] as const,
  keys: ["keys"] as const,
  discover: ["discover"] as const,
  readers: ["readers"] as const,
  following: ["following-lists"] as const,
  profile: (handle: string) => ["profile", handle] as const,
  myLists: ["my-lists"] as const,
  myList: (id: number) => ["my-list", id] as const,
  receivedShares: ["received-shares"] as const,
  sections: (id: number) => ["sections", id] as const,
};

/** Where the last-known identity is kept, so a cold start offline still renders. */
const ME_KEY = "curio-me";

function readCachedMe(): Me | undefined {
  try {
    const raw = localStorage.getItem(ME_KEY);
    return raw ? (JSON.parse(raw) as Me) : undefined;
  } catch {
    return undefined;
  }
}

function writeCachedMe(me: Me | null): void {
  try {
    if (me) localStorage.setItem(ME_KEY, JSON.stringify(me));
    else localStorage.removeItem(ME_KEY);
  } catch {
    // private mode: the session still works, it just will not survive a reload
  }
}

/**
 * Identity.
 *
 * Seeded from the last successful answer, so an offline cold start renders the
 * app (and its local library) instead of the sign-in screen; the request then
 * revalidates in the background. A 401 clears the seed and signs the user out.
 * This is the same "trust local, verify with the next request" the reader uses.
 */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      const me = await api.me();
      writeCachedMe(me);
      return me;
    },
    initialData: readCachedMe,
    // Treat the seed as old, so the first mount revalidates immediately: online
    // a stale session signs out, offline the error keeps the seeded identity.
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
  });
}

/** Hybrid, falling back to literal text when no model is wired. */
export function useSearchResults(query: string, enabled = true) {
  const q = query.trim();
  return useQuery({
    queryKey: keys.search(q),
    queryFn: () => api.search(q, "hybrid").catch(() => api.search(q, "exact")),
    enabled: enabled && q.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** The edges the agent drew from a document — the "More like this" tab. */
export function useConnections(id: number | null) {
  return useSnapshottedQuery(keys.connections(id ?? -1), () => api.getConnections(id as number), {
    enabled: id !== null,
  });
}

/**
 * A book's chapters.
 *
 * Read once when a book opens, then kept: the chapters do not change while the
 * reader is in the book, and switching chapters should not wait on the network.
 */
export function useBookSections(id: number | null, enabled = true) {
  return useQuery({
    queryKey: keys.sections(id ?? -1),
    queryFn: () => api.getSections(id as number),
    enabled: enabled && id !== null,
    staleTime: 5 * 60_000,
  });
}

/**
 * Bring a book file in.
 *
 * A book is stored on the server, so this needs an account. The new row reaches
 * the local list through the sync pull, which the caller runs.
 */
export function useImportBook() {
  return useMutation<ImportedBook, Error, File>({
    mutationFn: (file) => api.importBook(file),
  });
}

/**
 * What other readers marked in the open document.
 *
 * Server-computed and snapshotted, like every other derived read: the last
 * answer paints first, then the request revalidates behind it. `enabled` is the
 * reader's switch — off means no request at all, not a hidden layer.
 *
 * Two ways to name the document, because there are two kinds of reader. An
 * account names it by id, which carries the extraction and lands the spans
 * exactly. A guest names it by URL, the only identity they have, and any span
 * from a different extraction of the page simply does not land.
 */
export function useReaderHighlights(
  target: { id: number | null; url: string | null },
  enabled: boolean,
) {
  const { id, url } = target;
  return useSnapshottedQuery(
    keys.readerHighlights(id ?? url ?? "-"),
    () =>
      id !== null ? api.getReaderHighlights(id) : api.getReaderHighlightsByUrl(url as string),
    { enabled: enabled && (id !== null || url !== null), staleTime: 5 * 60 * 1000 },
  );
}

/** The marks due for recall. */
export function useReviews(enabled = true) {
  return useSnapshottedQuery(keys.reviews, () => api.listReviews(), { enabled });
}

/** Grade a card; refetch the queue so the next due mark takes its place. */
export function useGradeReview() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, grade }: { clientId: string; grade: ReviewGrade }) =>
      api.gradeReview(clientId, grade),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.reviews });
    },
  });
}

/** The persisted conversation about a document — the co-reader's memory. */
export function useThread(documentId: number | null) {
  return useSnapshottedQuery(
    keys.thread(documentId ?? -1),
    () => api.getThread(documentId as number),
    { enabled: documentId !== null },
  );
}

/** Library-wide conversations, for the agent's destination. */
export function useThreads(enabled = true) {
  return useSnapshottedQuery(keys.threads, () => api.listThreads(), { enabled, staleTime: 15_000 });
}

/** One library-wide conversation, by id. */
export function useThreadById(id: number | null) {
  return useSnapshottedQuery(["thread", "by-id", id], () => api.getThreadById(id as number), {
    enabled: id !== null,
    staleTime: 15_000,
  });
}

/**
 * Re-read a conversation from the server and keep the answer.
 *
 * The turn is persisted server-side when the stream finishes, but the client
 * that sent it holds only its live turns — the query cache and its snapshot are
 * a turn behind. A panel closed and reopened before the next poll would paint
 * that stale copy, so the send path calls this to make the cache what the
 * reader just saw. `writeSnapshot` covers a reload too, where the in-memory
 * cache is gone.
 */
export async function refreshThread(
  client: ReturnType<typeof useQueryClient>,
  documentId: number,
): Promise<void> {
  const key = keys.thread(documentId);
  try {
    const data = await client.fetchQuery({
      queryKey: key,
      queryFn: () => api.getThread(documentId),
      staleTime: 0,
    });
    writeSnapshot(key, data);
  } catch {
    // Keep the live turns; mark the cache stale so the next open re-reads it.
    void client.invalidateQueries({ queryKey: key });
  }
}

/** The same, for a library-wide conversation named by its id. */
export async function refreshThreadById(
  client: ReturnType<typeof useQueryClient>,
  id: number,
): Promise<void> {
  const key = ["thread", "by-id", id] as const;
  try {
    const data = await client.fetchQuery({
      queryKey: key,
      queryFn: () => api.getThreadById(id),
      staleTime: 0,
    });
    writeSnapshot(key, data);
  } catch {
    void client.invalidateQueries({ queryKey: key });
  }
}

/** Start a conversation, then open it. */
export function useCreateThread() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.createThread(),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.threads });
    },
  });
}

/** Forget a conversation. */
export function useDeleteThread() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteThread(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.threads });
    },
  });
}

/** The ways into the reader's library, derived server-side from their topics. */
export function useSuggestions(enabled = true) {
  return useSnapshottedQuery(keys.suggestions, () => api.listSuggestions(), {
    enabled,
    staleTime: 5 * 60_000,
  });
}

/**
 * Today's plan: the agent's own pick, written on a schedule. Read from the
 * server, never generated on open — opening the app costs no model call.
 */
export function usePlan(enabled = true) {
  return useSnapshottedQuery(keys.plan, () => api.getPlan(), {
    enabled,
    staleTime: 5 * 60_000,
  });
}

/** Write a new plan now, for a reader who wants today's pick to change. */
export function useRefreshPlan() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (deliver: boolean) => api.refreshPlan(deliver),
    onSuccess: (state) => client.setQueryData(keys.plan, state),
  });
}

/**
 * API keys. Not cached: a key that was just deleted still looking live is the
 * one thing this list must never show.
 */
export function useApiKeys() {
  return useQuery({ queryKey: keys.keys, queryFn: () => api.listApiKeys(), staleTime: 0 });
}

export function useCreateApiKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.createApiKey(name),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.keys }),
  });
}

export function useDeleteApiKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteApiKey(id),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.keys }),
  });
}

/**
 * Change the briefing's controls. The settings live inside the plan payload, so
 * the answer replaces it rather than invalidating — the plan itself has not
 * changed.
 */
export function useUpdatePlanSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<PlanSettings>) => api.updatePlanSettings(patch),
    onSuccess: (settings) =>
      client.setQueryData(keys.plan, (prev: ReadingPlanState | undefined) =>
        prev ? { ...prev, settings } : { plan: null, at: null, settings },
      ),
  });
}

/**
 * Adding a link reads the page server-side, so there is nothing to be optimistic
 * about. The caller runs a sync pull afterwards to bring the new document into
 * the local list.
 */
export function useAddLink() {
  return useMutation({ mutationFn: (url: string) => api.addLink(url) });
}

/** Sign out and drop every cached answer — they belong to the old identity. */
export function useSignOut() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.signOut(),
    onSuccess: () => {
      // Mark `me` signed-out first, so the shell flips to SignIn on the next
      // render; then drop the rest, which belonged to the old identity. The
      // snapshots and the local databases are dropped too — they are the old
      // reader's answers.
      client.setQueryData(keys.me, null);
      writeCachedMe(null);
      clearSnapshots();
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
    },
  });
}

// ── reading lists ─────────────────────────────────────────────────────────────

/** Published lists from every reader, newest first. Public data. */
export function useDiscoverLists(enabled = true) {
  return useSnapshottedQuery(keys.discover, () => api.discoverLists(), {
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Readers to follow: everyone who published a list, most recent first. Each row
 * carries whether the viewer follows them, so the button never guesses.
 */
export function useReaders(enabled = true) {
  return useQuery({
    queryKey: keys.readers,
    queryFn: () => api.listReaders(),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/** The same feed, filtered to the readers this reader follows. */
export function useFollowingLists(enabled = true) {
  return useQuery({
    queryKey: keys.following,
    queryFn: () => api.followingLists(),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/** The ways to look at Discover, plus the shares addressed to this reader. */
export type DiscoverSegment = "lists" | "people" | "following" | "shared";

/** Everything the Discover panes read, fetched once and handed down. */
export interface DiscoverFeed {
  lists: DiscoverList[];
  readers: ReaderCard[];
  following: DiscoverList[];
  /** Lists other readers shared with this reader by name, still pending. */
  shared: ReceivedShare[];
  /** The reader's own list slugs, so a feed row can say "yours". */
  myListSlugs: Set<string>;
  /** How many rows the active segment has. */
  count: number;
  loading: boolean;
}

/**
 * Discover's data, for the segment that is showing. Only the active segment
 * fetches; the others are idle, so switching tabs is the only thing that costs
 * a request.
 */
export function useDiscoverFeed(
  segment: DiscoverSegment,
  enabled = true,
  signedIn = true,
): DiscoverFeed {
  const lists = useDiscoverLists(enabled && segment === "lists");
  const readers = useReaders(enabled && segment === "people");
  const following = useFollowingLists(enabled && segment === "following" && signedIn);
  const shared = useReceivedShares(enabled && segment === "shared" && signedIn);
  // Your own lists need a session; a guest has none, and the group is simply absent.
  const mine = useMyLists(enabled && signedIn);

  const count =
    segment === "lists"
      ? (lists.data?.length ?? 0)
      : segment === "people"
        ? (readers.data?.length ?? 0)
        : segment === "following"
          ? (following.data?.length ?? 0)
          : (shared.data?.length ?? 0);
  // `isPending`, not `isLoading`: a query starts fetching in an effect, so its
  // very first render is neither loading nor done. `isLoading` is false for
  // that frame, which flashes the empty state before the skeleton. `isPending`
  // is true for the whole wait and false the moment data or an error lands.
  const loading =
    segment === "lists"
      ? lists.isPending
      : segment === "people"
        ? readers.isPending
        : segment === "following"
          ? following.isPending
          : shared.isPending;

  return {
    lists: lists.data ?? [],
    readers: readers.data ?? [],
    following: following.data ?? [],
    shared: shared.data ?? [],
    myListSlugs: new Set((mine.data ?? []).map((list) => list.slug)),
    count,
    loading,
  };
}

/**
 * One reader's public profile, for Discover's middle column.
 *
 * `keepPreviousData` is what stops the flash: switching readers keeps the one
 * already on screen until the next arrives, instead of dropping to a skeleton
 * (and, before the first byte, an empty state that is briefly wrong).
 */
export function usePublicProfile(handle: string | null) {
  return useQuery({
    queryKey: keys.profile(handle ?? ""),
    queryFn: () => api.getProfile(handle as string),
    enabled: handle !== null,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * Follow or stop following a reader. The reader list, every open profile and
 * Following all change at once, so all three are invalidated rather than
 * patched — the server owns the counts.
 */
export function useFollowReader() {
  const client = useQueryClient();
  const flip = (followers: number, follow: boolean) =>
    Math.max(0, followers + (follow ? 1 : -1));
  return useMutation({
    mutationFn: ({ handle, follow }: { handle: string; follow: boolean }) =>
      follow ? api.followReader(handle) : api.unfollowReader(handle),
    // The row and the open profile flip on the tap, so the button never lies
    // for a round trip. The server reconciles on settle; the counts are its.
    onMutate: ({ handle, follow }) => {
      client.setQueryData<ReaderCard[]>(keys.readers, (prev) =>
        prev?.map((row) =>
          row.handle === handle
            ? { ...row, following: follow, followers: flip(row.followers, follow) }
            : row,
        ),
      );
      client.setQueryData<PublicProfile>(keys.profile(handle), (prev) =>
        prev
          ? { ...prev, following: follow, followers: flip(prev.followers, follow) }
          : prev,
      );
    },
    onError: (_error, { handle }) => {
      void client.invalidateQueries({ queryKey: keys.readers });
      void client.invalidateQueries({ queryKey: keys.profile(handle) });
    },
    onSettled: (_data, _error, { handle }) => {
      void client.invalidateQueries({ queryKey: keys.readers });
      void client.invalidateQueries({ queryKey: keys.following });
      void client.invalidateQueries({ queryKey: keys.profile(handle) });
    },
  });
}

/** The reader's own lists, published or not. */
export function useMyLists(enabled = true) {
  return useQuery({ queryKey: keys.myLists, queryFn: () => api.myLists(), enabled });
}

/** One of the reader's own lists with its pieces, for the edit screen. */
export function useMyList(id: number | null) {
  return useQuery({
    queryKey: keys.myList(id ?? -1),
    queryFn: () => api.myListWithItems(id as number),
    enabled: id !== null,
  });
}

/** Publish a new list. */
export function usePublishList() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof api.publishList>[0]) => api.publishList(body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.myLists });
      void client.invalidateQueries({ queryKey: keys.discover });
      void client.invalidateQueries({ queryKey: ["public-list"] });
    },
  });
}

/** Edit an existing list. The slug never moves. */
export function useEditList() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: Parameters<typeof api.editList>[1] }) =>
      api.editList(id, body),
    onSuccess: (_, variables) => {
      void client.invalidateQueries({ queryKey: keys.myLists });
      void client.invalidateQueries({ queryKey: keys.myList(variables.id) });
      void client.invalidateQueries({ queryKey: keys.discover });
      void client.invalidateQueries({ queryKey: ["public-list"] });
    },
  });
}

/** Take a list's page down. The pieces stay in the library. */
export function useUnpublishList() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.unpublishList(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.myLists });
      void client.invalidateQueries({ queryKey: keys.discover });
      void client.invalidateQueries({ queryKey: ["public-list"] });
    },
  });
}

/** Add every piece in a public list to the reader's library. */
export function useSaveList() {
  return useMutation({ mutationFn: (slug: string) => api.saveList(slug) });
}

/** One privately shared list, by its token. Public: the token is the key. */
export function useSharedList(token: string | null) {
  return useQuery({
    queryKey: ["shared-list", token],
    queryFn: () => api.getSharedList(token as string),
    enabled: token !== null,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

/** Mint a list's private link, or return the one it already has. */
export function useShareList() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, handles = [] }: { id: number; handles?: string[] }) =>
      api.shareList(id, handles),
    onSuccess: (_, { id }) => {
      void client.invalidateQueries({ queryKey: keys.myLists });
      void client.invalidateQueries({ queryKey: keys.myList(id) });
    },
  });
}

/** Revoke a list's private link. The list and its public address stay. */
export function useUnshareList() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.unshareList(id),
    onSuccess: (_, id) => {
      void client.invalidateQueries({ queryKey: keys.myLists });
      void client.invalidateQueries({ queryKey: keys.myList(id) });
    },
  });
}

/** Accept a privately shared list: every piece into the reader's library. */
export function useSaveSharedList() {
  return useMutation({ mutationFn: (token: string) => api.saveSharedList(token) });
}

/** Lists other readers shared with this reader, waiting in the tray. */
export function useReceivedShares(enabled = true) {
  return useQuery({
    queryKey: keys.receivedShares,
    queryFn: () => api.receivedShares(),
    enabled,
  });
}

/** Accept a named share. The tray entry closes and the pieces land. */
export function useAcceptShare() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.acceptReceivedShare(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.receivedShares }),
  });
}

/** Dismiss a named share. It leaves the tray. */
export function useDismissShare() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.dismissReceivedShare(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.receivedShares }),
  });
}

/** Change the reader's public identity: name, handle, bio, avatar. */
export function useUpdateMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Parameters<typeof api.updateMe>[0]) => api.updateMe(patch),
    onSuccess: (me) => {
      // A rejected handle comes back as `{ ok: false, reason }` with no identity;
      // writing it into the cache would blank the profile.
      if (me.ok === false || !me.id) return;
      client.setQueryData(keys.me, me);
      writeCachedMe(me);
    },
  });
}

/**
 * The hidden title/description suggestion.
 *
 * Keyed by the picked ids, so changing the set is a new query and a repeat is a
 * cache hit. `retry: false`: a suggestion is never worth a retry storm, and the
 * composer keeps the title it already had when this returns nothing.
 */
export function useListCopySuggestion(documentIds: number[], enabled = true) {
  const key = documentIds.join(",");
  return useQuery({
    queryKey: ["list-copy", key],
    queryFn: () => api.suggestListCopy(documentIds),
    enabled: enabled && documentIds.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * One published list, for the Discover detail column. Keyed by slug, so picking
 * another list is another query and coming back is a cache hit. `keepPreviousData`
 * keeps the list on screen while the next one loads, so a click never flashes a
 * skeleton between two rows of the same feed.
 */
export function usePublicList(slug: string | null) {
  return useQuery({
    queryKey: ["public-list", slug],
    queryFn: () => api.getPublicList(slug as string),
    enabled: slug !== null,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}
