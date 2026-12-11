"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  type ImperativePanelHandle,
} from "@curio/ui/components/ui/resizable";
import { ShareQuoteDialog } from "@curio/ui/quote/dialog";
import { Kbd } from "@curio/ui/components/ui/kbd";
import { Button } from "@curio/ui/components/button";
import { Curio } from "@curio/ui/components/curio/mascot";
import { toast } from "@curio/ui/components/toast";
import { cn } from "@curio/ui/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@curio/ui/components/ui/tooltip";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@curio/ui/components/ui/drawer";
import { Dialog, DialogContent } from "@curio/ui/components/ui/dialog";
import { useIsMobile } from "@curio/ui/hooks/use-mobile";
import {
  Books,
  Cards,
  ChatsCircle,
  Compass,
  DotsThreeOutline,
  GearSix,
  Highlighter,
  MagnifyingGlass,
  Plus,
  Question,
  SidebarSimple,
  Sparkle,
  SunHorizon,
  Tag,
  UserPlus,
} from "@phosphor-icons/react";
import type { CreatePayload } from "@curio/ui/components/highlight/highlight";
import {
  type LibraryCounts,
  type LibraryItem,
  type ListItemInput,
  type MyList,
  saveList as addListToLibrary,
  saveSharedList as acceptSharedList,
} from "@/data/api";
import type { AgentSource } from "@/data/agent";
import { LibraryList } from "@/library/LibraryList";
import { NavRail } from "./NavRail";
import { ImportBookOverlay } from "./ImportBookOverlay";
import { ImportBookView } from "@/library/ImportBookView";
import { useBookImport } from "@/library/use-book-import";
import { EPUB_ACCEPT, isEpub } from "@/library/book-file";
import { Reader, ReaderToolbar } from "@/reader/Reader";
import { DocumentPanel } from "@/agent/DocumentPanel";
import { Highlights } from "@/library/Highlights";
import { Reviews } from "@/library/Reviews";
import { Conversations } from "@/agent/Conversations";
import { Chat } from "@/agent/Chat";
import { PlanToday } from "@/agent/PlanToday";
import { Topics } from "@/library/Topics";
import { SettingsIndex, SettingsRoom, type SettingsRoomId } from "@/settings/Settings";
import { DiscoverDetail, Discover, type DiscoverSelection } from "@/social/Discover";
import { useDiscoverFeed, type DiscoverSegment } from "@/data/queries";
import { PublishListDialog } from "@/social/PublishListDialog";
import { SharePieceDialog, type ShareablePiece } from "@/social/SharePieceDialog";
import { ShortcutsView } from "@/settings/ShortcutsView";
import { CommandPalette } from "./CommandPalette";
import { CommandSurface, type SurfaceMode } from "./CommandSurface";
import { isDark, toggleTheme } from "@/shell/theme";
import { SHORTCUTS, keyFor, type ShortcutId } from "@/shell/shortcuts";
import { SignIn } from "./SignIn";
import { useQueryClient } from "@tanstack/react-query";
import { useUiState } from "@/shell/store";
import { useAddLink, useImportBook, useMe, useReaderHighlights, useSearchResults } from "@/data/queries";
import { useLocal } from "@/local/provider";
import { guestAddLink, guestOpenPiece, guestSaveList, useGuestSignal } from "@/local/guest";
import { useGuestMigration } from "@/local/migrate";
import { reasonFor, type GuestContext, type GuestIntent, type GuestSurface } from "@/shell/nudges";
import { track, trackOnce } from "@/shell/track";
import { GuestNote } from "./GuestNote";
import { GuestGate } from "./GuestGate";
import { OfflineBadge, OfflineBanner } from "./SyncStatus";
import { useBody, prefetchBody } from "@/local/content";
import { announceUndo, undoLatest, undoRow, useUndoHistory } from "@/reader/undo";
import type { UndoRow } from "@/local/db";
import { UndoHistoryButton } from "@/reader/UndoHistoryButton";
import { createMark, recolorMark, removeMark, useDocumentMarks } from "@/local/annotations";
import {
  patchItem,
  toReaderDoc,
  useItem,
  useLibraryCounts,
  useLibraryItems,
} from "@/local/items";

/** The icon rail's width, so panel defaults can be pinned to real pixels. */
const RAIL_WIDTH = 64;

const VIEW_TITLES: Record<string, string> = {
  search: "Search",
  library: "Library",
};

/**
 * The desktop rail's other destinations, behind the phone's *More* tab.
 *
 * A phone bar holds five at the outside; the rail had eight. These five are the
 * ones you go weeks without opening, so they live in a sheet and the five you
 * open daily keep the bar. Not a graveyard: each still names itself and says
 * what it is for, because a sheet is harder to scan than a row of icons.
 */
const MORE_ITEMS = [
  { id: "search", label: "Search", hint: "Find in your library", Icon: MagnifyingGlass },
  { id: "highlights", label: "Highlights", hint: "Every line you kept", Icon: Highlighter },
  { id: "review", label: "Review", hint: "What is due to remember", Icon: Cards },
  { id: "topics", label: "Topics", hint: "Browse by subject", Icon: Tag },
  { id: "settings", label: "Settings", hint: "Profile, plan, keys", Icon: GearSix },
] as const;

/* The glide's 260ms plus a slack beat, so a sheet is never released before
   its transition has truly landed — pairing .shell-panels in globals.css. */
const GLIDE_MS = 260 + 100;

/**
 * The sheet a panel's content becomes for the collapse glide.
 *
 * Unfrozen, the content tracks the panel's animating width, so rail text
 * re-wraps frame by frame and both-anchored header rows slide under the
 * pointer's nose — that flutter reads as "the contents are animated", which
 * they never were meant to be. The quote studio's side panel has the same
 * answer it has for everything: a fixed-width sheet pinned to one edge. So
 * here the content is frozen at its real width and pinned to the panel edge
 * that is MOVING (the sidebar's right, the agent's left): the rail slides
 * out as one rigid sheet and the panel's overflow clips what passes the edge.
 *
 * On close, the true width is measured off the DOM (the panel is still open
 * when the effect runs); on open the DOM is width 0, so the sheet takes the
 * size expand() is about to restore — tracked from the group's own resize
 * reports, falling back to the px-pinned default on the first open. A beat
 * after the glide the sheet is released to full width, because a drag-resize
 * on an open panel SHOULD reflow live: the freeze is a costume for the 260ms,
 * not a new layout.
 */
function usePanelSheet(movingEdge: "left" | "right") {
  const ref = useRef<HTMLDivElement | null>(null);
  const openPct = useRef<number | null>(null);
  const release = useRef<number | null>(null);

  /** Track the panel's size while it is open (never the collapsed 0). */
  const noteSize = useCallback((sizePct: number) => {
    if (sizePct > 0) openPct.current = sizePct;
  }, []);

  /** Freeze the sheet for a glide about to start. */
  const glide = useCallback(
    (groupPx: number, shown: boolean, fallbackPct: number) => {
      const el = ref.current;
      if (!el) return;
      if (release.current) window.clearTimeout(release.current);
      const px = shown
        ? ((openPct.current ?? fallbackPct) / 100) * groupPx
        : (el.parentElement?.getBoundingClientRect().width ?? 0);
      el.style.width = `${px}px`;
      el.style.left = movingEdge === "left" ? "0" : "auto";
      el.style.right = movingEdge === "right" ? "0" : "auto";
      release.current = window.setTimeout(() => {
        el.style.width = "";
        el.style.left = "0";
        el.style.right = "0";
      }, GLIDE_MS);
    },
    [movingEdge],
  );

  useEffect(
    () => () => {
      if (release.current) window.clearTimeout(release.current);
    },
    [],
  );

  return { ref, noteSize, glide };
}

/**
 * The shell. The icon rail is fixed; everything beside it is a resizable panel,
 * so the reading column keeps its measure while the list and the agent rail
 * take the width you give them.
 *
 * The sidebar is the *destination*: the Library list, search, your highlights,
 * the topic index, or the settings index. The reader is always the middle
 * column, so opening something from any destination keeps the same reading
 * surface — a settings room included.
 */
export function Shell() {
  const account = useMe();
  const user = account.data;
  const signedIn = user != null;
  // Settled, and there is no session: a visitor, not an error and not loading.
  const guest = account.isSuccess && user == null;

  const {
    view,
    setView,
    selectedId,
    setSelectedId,
    askOpen,
    setAskOpen,
    sidebarOpen,
    setSidebarOpen,
    focus,
    setFocus,
    query,
    setQuery,
    filter: state,
    setFilter: setState,
    kind,
    setKind,
    browse,
    setBrowse,
    paletteOpen,
    setPaletteOpen,
    curioThreadId,
    setCurioThreadId,
    appearance,
    setAppearance,
    readerHighlights: readerHighlightsOn,
    setReaderHighlights,
  } = useUiState();

  // Focus mode puts nothing on screen; the pointer reaching the top brings the
  // chrome back, and leaving it takes the chrome away.
  const [peek, setPeek] = useState(false);
  // On a phone the reading surface is immersive by default: the top and bottom
  // chrome are hidden until a tap brings them in, the way a native reader works.
  const [readerChrome, setReaderChrome] = useState(false);

  const client = useQueryClient();
  /** The sign-in screen, opened from the rail or a guest's invitation. */
  const [signInOpen, setSignInOpen] = useState(false);
  /**
   * The account-only thing the guest just reached for, if any. It leads the
   * note and the dialog's reason for a few minutes, answering what they asked
   * for beats any general reminder.
   */
  const [guestIntent, setGuestIntent] = useState<{ kind: GuestIntent; at: number } | null>(null);
  /**
   * A capability picked from the command palette, waiting for the Ask page to
   * mount. Cleared by `Chat` once it has sent the question.
   */
  const [pendingAsk, setPendingAsk] = useState<string | null>(null);

  /*
   * A guest lands in the room, not in an empty library, and it happens during
   * render, not in an effect, so "Today" (which needs an account) never paints
   * for a frame first. Adjusting state during render is the supported way to
   * react to a prop-like change; the guard makes it a one-shot.
   */
  const [wasGuest, setWasGuest] = useState(false);
  if (guest !== wasGuest) {
    setWasGuest(guest);
    if (guest && view !== "discover" && view !== "library") setView("discover");
  }

  const [sort] = useState<"newest" | "oldest">("newest");
  const [share, setShare] = useState<{ quote: string; context: string } | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [dark, setDark] = useState(true);
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  const [jumpToLine, setJumpToLine] = useState<{ documentId: number; startLine: number } | null>(
    null,
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // The palette and the keymap are one panel, not two dialogs — derive which
  // face it shows. Setting one face clears the other in the same batch, so
  // "Keyboard shortcuts" in the palette is a morph, not a close-plus-open.
  const surfaceMode: SurfaceMode | null = paletteOpen
    ? "palette"
    : shortcutsOpen
      ? "shortcuts"
      : importOpen
        ? "import"
        : null;
  const setSurfaceMode = (mode: SurfaceMode | null) => {
    setPaletteOpen(mode === "palette");
    setShortcutsOpen(mode === "shortcuts");
    setImportOpen(mode === "import");
  };
  const paletteFieldRef = useRef<HTMLInputElement | null>(null);
  // cmdk only autofocuses the field on mount, and it has been mounted since
  // the session began — hand the caret back when the sheet morphs back.
  const prevSurface = useRef<SurfaceMode | null>(null);
  useEffect(() => {
    if (
      surfaceMode === "palette" &&
      prevSurface.current !== null &&
      prevSurface.current !== "palette"
    ) {
      paletteFieldRef.current?.focus();
    }
    prevSurface.current = surfaceMode;
  }, [surfaceMode]);
  const [chatsOpen, setChatsOpen] = useState(false);
  /** The phone's More menu: a panel over the content, above the tab bar. */
  const [moreOpen, setMoreOpen] = useState(false);
  /** The publish screen, and what it opens with. */
  const [publish, setPublish] = useState<{
    title?: string;
    items?: ListItemInput[];
    /** Set when the publish screen is reopening an existing list to edit. */
    editing?: MyList;
    /** Opened to share rather than publish, so Share is the loud action. */
    share?: boolean;
  } | null>(null);
  /** The single piece the share dialog is open for, if any. */
  const [sharePiece, setSharePiece] = useState<ShareablePiece | null>(null);
  /** The share link's slug, held until the reader and the local store are ready. */
  const [pendingList, setPendingList] = useState<string | null>(null);
  /** A private share link, picked up from `/s/<token>` as `?shared=<token>`. */
  const [pendingShare, setPendingShare] = useState<string | null>(null);
  /** The library's select mode, and the pieces picked in it, in tap order. */
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<LibraryItem[]>([]);
  /** The list or reader open in Discover, and which segment the index is on. */
  const [discover, setDiscover] = useState<DiscoverSelection>(null);
  const [discoverSegment, setDiscoverSegment] = useState<DiscoverSegment>("lists");
  const isMobile = useIsMobile();

  // Server state: search and the agent, which have no local copy. Everything
  // the reader owns — the library list, read state, marks — is local-first.
  const results = useSearchResults(query, signedIn);
  // Discover's rows, fetched once here and handed to both panes, so the middle
  // column knows how much is behind the segment it is describing.
  const discoverFeed = useDiscoverFeed(discoverSegment, view === "discover", signedIn);
  // The share the open selection points at. Null once it is accepted or
  // dismissed and leaves the feed, which the detail reads as "nothing open".
  const discoverShare =
    discover?.kind === "share"
      ? (discoverFeed.shared.find((row) => row.listId === discover.listId) ?? null)
      : null;

  const addLink = useAddLink();
  const importBook = useImportBook();
  // Book files, from wherever they arrive: the window drop, the library's menu,
  // or the import surface. One queue, so one order and one progress.
  const bookImport = useBookImport({
    guest,
    onImport: handleImportBook,
    onSignIn: () => openAccount(),
  });
  const bookInputRef = useRef<HTMLInputElement>(null);
  const pickBook = () => bookInputRef.current?.click();
  // Local truth: the list, the marks, and the outbox they write through. The
  // document body is the one thing cached separately.
  const { db, sync, content } = useLocal();
  // Bring a guest's reading into the new account once sign-up lands. The hook
  // owns the run, its progress toast and its retry; the record it leaves in the
  // account's meta store is what makes an interrupted move resume.
  useGuestMigration(signedIn ? db : null, signedIn ? sync : null, signedIn);
  /** The reversible writes, newest first, for the header's History popover. */
  const undoHistory = useUndoHistory(db);
  // What the guest has actually done: the nudge signal. Always called; empty
  // for a signed-in reader.
  const guestSignal = useGuestSignal(guest ? db : null);

  // The top of the funnel: someone landed with no account.
  useEffect(() => {
    if (guest) trackOnce("guest_landed", "guest_landed");
  }, [guest]);

  /** The account dialog, and the intent that opened it. */
  function openAccount(intent: GuestIntent | null = null) {
    setGuestIntent(intent ? { kind: intent, at: Date.now() } : null);
    setSignInOpen(true);
  }

  /**
   * Where the note is speaking from. It sits in the left column, so it names
   * that column's destination. Nothing about the middle column enters here: a
   * stale selection while Discover or Today is up is not a place.
   */
  const guestSurface: GuestSurface = viewToSurface(view);

  /**
   * What the note is about. Assembled here from what the guest owns and where
   * they are; `resolveNudge` turns it into a line. A blocked action is not part
   * of it: that reason belongs to the dialog, which sits on top of the note.
   */
  const guestContext: GuestContext = {
    surface: guestSurface,
    items: guestSignal.items,
    marks: guestSignal.marks,
    read: guestSignal.read,
    intent: guestIntent?.kind ?? null,
    intentAt: guestIntent?.at,
  };

  /**
   * The phone's More sheet holds every destination. A guest also gets Today and
   * Ask there, because those have no bottom tab on a guest's bar.
   */
  const moreItems: readonly { id: string; label: string; hint: string; Icon: TabIcon }[] = guest
    ? [
        { id: "today", label: "Today", hint: "One piece, chosen for you", Icon: SunHorizon },
        { id: "curio", label: "Ask", hint: "Ask your reading anything", Icon: Sparkle },
        ...MORE_ITEMS,
      ]
    : MORE_ITEMS;

  const marks = useDocumentMarks(db, selectedId);

  const localItem = useItem(db, selectedId);

  /**
   * What other readers marked in the open document.
   *
   * A server read, not a local one: the aggregate is computed where every
   * library is, and it is derived, so the snapshot cache is the right home. Off
   * means no request at all — the switch is not a hidden layer.
   *
   * A reader with an account names the document by its id, which also carries
   * the extraction, so the spans land exactly. A guest has no server row and
   * never will, so the piece's URL is the identity, and any span from a
   * different extraction of the page simply does not land and is dropped.
   */
  const readerHighlightsQuery = useReaderHighlights(
    {
      id: signedIn ? selectedId : null,
      url: signedIn ? null : (localItem?.url ?? null),
    },
    readerHighlightsOn,
  );
  // A disabled query still hands back whatever it already fetched — `enabled:
  // false` stops the request, it does not clear the cache. So the switch has to
  // empty the layer here, or the underlines stay on screen and merely stop
  // refreshing.
  const readerHighlights = readerHighlightsOn ? readerHighlightsQuery.data : undefined;
  const toggleReaderHighlights = useCallback(
    () => setReaderHighlights((on) => !on),
    [setReaderHighlights],
  );
  const localItems = useLibraryItems(db, filterParams(state, kind, sort));
  const counts = useLibraryCounts(db);
  const { markdown, loading: bodyLoading, error: bodyError } = useBody(content, selectedId);
  // The reader renders from the local row plus the cached body — no fetch on
  // open. The row is there from the list; the body is hot, on disk, or fetched.
  const doc = localItem ? toReaderDoc(localItem, markdown) : null;
  const prefetch = (id: number) => prefetchBody(content, id);
  const readerLoading = localItem === undefined;

  /** "Starred" is a pseudo-state: it filters on the star, not on read_state. */
  function filterParams(current: string | undefined, reading: string | undefined, order: "newest" | "oldest") {
    return current === "starred"
      ? { sort: order, favorite: true, kind: reading }
      : { sort: order, state: current, kind: reading };
  }

  const items: LibraryItem[] = query.trim()
    ? (results.data ?? []).map((hit) => ({
        id: hit.documentId,
        externalId: hit.externalId,
        title: hit.title,
        url: hit.url,
        site: "",
        author: "",
        publisher: null,
        publishedYear: null,
        language: null,
        hasCover: false,
        kind: hit.kind,
        readState: "",
        favorite: false,
        readProgress: 0,
        lastReadAt: null,
        summary: null,
        topics: null,
        questions: null,
        sourceHandle: null,
        addedAt: "",
        wordCount: null,
      }))
    : (localItems ?? []).map((row) => ({
        id: row.id,
        externalId: row.externalId,
        title: row.title,
        url: row.url,
        site: row.site,
        author: row.author,
        publisher: row.publisher ?? null,
        publishedYear: row.publishedYear ?? null,
        language: row.language ?? null,
        hasCover: row.hasCover ?? false,
        kind: row.kind,
        readState: row.readState,
        favorite: row.favorite,
        readProgress: row.readProgress,
        lastReadAt: row.lastReadAt ? new Date(row.lastReadAt).toISOString() : null,
        summary: row.summary,
        topics: row.topics,
        questions: row.questions,
        wordCount: row.wordCount,
        sourceHandle: row.sourceHandle,
        addedAt: new Date(row.addedAt).toISOString(),
      }));
  const searching = results.isFetching;
  const selectedItem = items.find((item) => item.id === selectedId);
  // `isPending`, not `isLoading`: a fresh query's first render is neither loading
  // nor done, and `isLoading` is false for that frame — which renders the empty
  // search state for a beat before the skeleton. Same trap as the detail panes.
  const listLoading = query.trim() ? results.isPending : localItems === undefined;
  // Size the loading skeleton to the view we already have counts for rather
  // than drawing a fixed stack; an Unread filter with three draws three.
  const knownCount =
    state === "starred"
      ? counts.starred
      : state
        ? counts[state as keyof LibraryCounts]
        : counts.all;
  const skeletonCount = listLoading ? (knownCount > 0 ? Math.min(knownCount, 8) : 2) : 0;

  useEffect(() => {
    setDark(isDark());
  }, []);

  /**
   * A list picked up from a public page arrives here as `?save=<slug>`.
   *
   * The public page has no session, so its button hands the visitor to the app.
   * A signed-in reader gets the list through the normal pipeline, with the
   * author recorded as the source. A guest gets it in their guest library, the
   * same as saving from Discover, so the shared link works before anyone signs
   * up. The param is read once and dropped, so a reload does not add it twice.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get("save");
    if (!slug) return;
    setPendingList(slug);
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!pendingList) return;
    const slug = pendingList;

    // A guest saves it locally, exactly as Discover's Save button does.
    if (!signedIn) {
      if (!db) return;
      setPendingList(null);
      void guestSaveList(db, slug)
        .then((result) => {
          chooseView("library");
          toast.success(
            result.added > 0
              ? `Added ${result.added} ${result.added === 1 ? "piece" : "pieces"} to your library.`
              : "Everything on that list was already in your library.",
          );
        })
        .catch(() => toast.error("Could not add that list. Check the link and try again."));
      return;
    }

    if (!sync) return;
    setPendingList(null);
    void (async () => {
      try {
        const result = await addListToLibrary(slug);
        await sync.run();
        chooseView("library");
        toast.success(
          result.added > 0
            ? `Added ${result.added} ${result.added === 1 ? "piece" : "pieces"} from @${result.handle}.`
            : `Everything from @${result.handle} was already in your library.`,
        );
      } catch {
        toast.error("Could not add that list. Check the link and try again.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingList, signedIn, sync, db]);

  /**
   * A private share arrives here as `?shared=<token>`.
   *
   * Its page has no session either, so its button hands the visitor to the app
   * the same way. Accepting needs a server library, because a shared book is
   * cloned whole rather than re-fetched; a guest has nowhere to clone it, so a
   * guest is asked to sign in instead of failing on the book. The param is read
   * once and dropped, so a reload does not add it twice.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("shared");
    if (!token) return;
    setPendingShare(token);
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!pendingShare) return;
    const token = pendingShare;
    setPendingShare(null);

    if (!signedIn) {
      toast.error("Sign in to add a shared list to your library.");
      return;
    }
    if (!sync) return;

    void (async () => {
      try {
        const result = await acceptSharedList(token);
        await sync.run();
        chooseView("library");
        toast.success(
          result.added > 0
            ? `Added ${result.added} ${result.added === 1 ? "piece" : "pieces"} from @${result.handle}.`
            : `Everything from @${result.handle} was already in your library.`,
        );
      } catch {
        toast.error("Could not open that shared list. The link may have been revoked.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingShare, signedIn, sync]);

  // A citation on the full-screen /curio page opens the reader here, at the
  // line. The params are read once and dropped, so a reload does not re-jump.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const doc = Number(params.get("doc"));
    const line = Number(params.get("line"));
    if (!Number.isInteger(doc) || doc <= 0) return;
    setSelectedId(doc);
    if (Number.isInteger(line) && line > 0) {
      setJumpToLine({ documentId: doc, startLine: line });
    }
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  // Opening a document is a navigation, so the system back gesture (and the
  // in-app back button) returns to the library instead of closing the installed
  // app. One entry per open document; `popstate` closes it.
  useEffect(() => {
    if (selectedId == null) return;
    window.history.pushState({ curioDoc: selectedId }, "");
  }, [selectedId]);

  useEffect(() => {
    const onPop = () => setSelectedId(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [setSelectedId]);

  /**
   * Jumping to a mark. The highlight engine rebuilds the mark DOM after the
   * article mounts, so the target is not there on the first frame; this retries
   * until it is, or gives up. `[data-hl]` is the attribute the engine paints.
   */
  useEffect(() => {
    if (jumpTo == null || !doc) return;
    let cancelled = false;
    const target = jumpTo;
    const started = performance.now();
    function attempt() {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(`[data-hl-row="${target}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setJumpTo(null);
        return;
      }
      if (performance.now() - started < 2000) requestAnimationFrame(attempt);
      else setJumpTo(null);
    }
    const raf = requestAnimationFrame(attempt);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [doc, jumpTo]);

  /**
   * Jumping to a cited line. The reader's markdown carries the source line range
   * on every block (`data-line-start`), so the target is the block whose range
   * contains the line — or the last block before it. Flash, then forget.
   */
  useEffect(() => {
    if (!jumpToLine || !doc || doc.id !== jumpToLine.documentId) return;
    let cancelled = false;
    const target = jumpToLine.startLine;
    const started = performance.now();
    function attempt() {
      if (cancelled) return;
      const root = document.querySelector<HTMLElement>("[data-reader]");
      const blocks = root
        ? Array.from(root.querySelectorAll<HTMLElement>("[data-line-start]"))
        : [];
      let best: HTMLElement | null = null;
      for (const el of blocks) {
        const start = Number(el.dataset.lineStart);
        const end = Number(el.dataset.lineEnd ?? el.dataset.lineStart);
        if (Number.isNaN(start) || start > target) break;
        best = el;
        if (target <= end) break;
      }
      if (best) {
        best.scrollIntoView({ behavior: "smooth", block: "center" });
        best.classList.add("curio-cite-flash");
        window.setTimeout(() => best?.classList.remove("curio-cite-flash"), 1500);
        setJumpToLine(null);
        return;
      }
      if (performance.now() - started < 2000) requestAnimationFrame(attempt);
      else setJumpToLine(null);
    }
    const raf = requestAnimationFrame(attempt);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [doc, jumpToLine]);

  // Every shortcut is dispatched from `lib/shortcuts`, the same list the
  // tooltips, the palette and the help sheet render. A key cannot be advertised
  // in one surface and bound differently in another.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable === true;
      if (typing) return;

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      // While the shortcuts sheet is up, no action key may fire beneath it —
      // an S that stars a document you cannot see is a lie, not a shortcut.
      // The keys that open it also close it; Radix owns Escape, and ⌘K
      // morphs the sheet back into the palette rather than stacking on it.
      if (shortcutsOpen) {
        if (mod && key === "k") {
          event.preventDefault();
          setSurfaceMode("palette");
        } else if (!mod && (key === "?" || key === "h")) {
          setSurfaceMode(null);
        }
        return;
      }

      // The import surface has no field of its own to swallow a key, so it is
      // guarded here: nothing underneath may fire while it is up. Escape and
      // the back row are the surface's own.
      if (importOpen) return;

      // Escape disarms a pending G, then leaves the library's picker before
      // anything else claims it.
      if (event.key === "Escape") {
        disarmPrefix();
        // Focus mode is a plain surface with no controls on it, so Escape is
        // the way back out — and the only key that could be.
        if (focus) {
          event.preventDefault();
          toggleFocusMode();
          return;
        }
        if (selectMode) {
          event.preventDefault();
          exitSelect();
        }
        return;
      }

      // Two-key destinations, Gmail's `G L`: a bare `g` only arms the prefix
      // for a beat. The next key must then name a prefixed shortcut, and it is
      // consumed by the sequence even when it names none — an S after G is a
      // mistyped destination, not a star on the open piece. A prefixed entry
      // never fires from a single stroke, so the sheet's "G R" and the app's
      // R can never disagree about what either does.
      if (!mod && key === "g") {
        event.preventDefault();
        armPrefix();
        return;
      }
      if (prefixArmed) {
        disarmPrefix();
        const sequence = SHORTCUTS.find(
          (shortcut) => shortcut.prefix === "g" && !shortcut.mod && shortcut.key === key,
        );
        if (sequence) {
          event.preventDefault();
          dispatch(sequence.id);
        }
        return;
      }

      const match = SHORTCUTS.find(
        (shortcut) =>
          !shortcut.prefix &&
          Boolean(shortcut.mod) === mod &&
          (shortcut.key === key || shortcut.alt?.includes(key)),
      );
      if (!match) return;
      if (match.needsDocument && selectedId === null) return;

      event.preventDefault();
      dispatch(match.id);
    }

    // The prefix's memory: armed by `g`, forgotten a second later — long
    // enough for a slow second key, short enough that a stray `g` minutes
    // later is just a typo.
    let prefixArmed = false;
    let prefixTimer: ReturnType<typeof setTimeout> | undefined;
    const armPrefix = () => {
      prefixArmed = true;
      clearTimeout(prefixTimer);
      prefixTimer = setTimeout(() => {
        prefixArmed = false;
      }, 1000);
    };
    const disarmPrefix = () => {
      prefixArmed = false;
      clearTimeout(prefixTimer);
    };

    function dispatch(id: ShortcutId) {
      switch (id) {
        case "palette":
          setPaletteOpen((open) => !open);
          break;
        case "addBook":
          setSurfaceMode("import");
          break;
        case "undo":
          handleUndoLatest();
          break;
        case "ask":
        case "rail":
          toggleAgent();
          break;
        case "focus":
          toggleFocusMode();
          break;
        case "sidebar":
          toggleSidebar();
          break;
        case "theme":
          toggleTheme();
          setDark(isDark());
          break;
        case "help":
          setShortcutsOpen(true);
          break;
        case "next":
        case "previous": {
          // Paging the pile, from the article or from the list alike. Focus
          // stays where the key landed — the reader keeps its scroll keys; the
          // list's own effect keeps the slab in view. Picks are a picker
          // concern, and other views own no pile to page.
          if (selectMode || items.length === 0) break;
          if (view !== "library" && view !== "search") break;
          const row = items.findIndex((item) => item.id === selectedId);
          const step = id === "next" ? 1 : -1;
          const to =
            row === -1
              ? step === 1
                ? 0
                : items.length - 1
              : Math.max(0, Math.min(items.length - 1, row + step));
          const item = items[to];
          if (item && item.id !== selectedId) setSelectedId(item.id);
          break;
        }
        case "archive":
          handleArchive();
          break;
        case "star":
          handleToggleFavorite();
          break;
        case "read":
          handleMarkRead();
          break;
        // Destinations: the registry id is the view's own name, so any
        // rail surface is one case, once.
        case "today":
        case "library":
        case "search":
        case "discover":
        case "curio":
        case "highlights":
        case "review":
        case "topics":
        case "settings":
          chooseView(id);
          break;
        case "select":
          // X is the picker's front door, Gmail's select key — and it only
          // exists where the pile does.
          if (view === "library" && !selectMode) enterSelect();
          break;
        case "publish":
          if (view === "library" && !selectMode) setPublish({});
          break;
        case "open": {
          const url = doc?.url;
          if (url) window.open(url, "_blank", "noreferrer");
          break;
        }
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(prefixTimer);
    };
  }, [selectedId, doc, items, focus, askOpen, selectMode, shortcutsOpen, view]);

  // In focus mode there is no bar to find, so the top of the window is the way
  // back to it. A band, not a thin strip: a reader moving the pointer to the top
  // of the screen should find the chrome, not have to aim at twelve pixels.
  useEffect(() => {
    if (!focus) {
      setPeek(false);
      return;
    }
    const onMove = (event: MouseEvent) => {
      // Both ways: the pointer at the top asks for the bar, and the pointer away
      // from it takes the bar back. A one-way reveal leaves a bar stuck open.
      setPeek(event.clientY <= 72);
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [focus]);

  // A new piece opens immersive: the last one's revealed chrome does not carry
  // over, the way a fresh page has no bars on it.
  useEffect(() => {
    setReaderChrome(false);
  }, [selectedId]);

  async function handleAddLink(url: string) {
    if (!db) return;
    setPendingUrl(url);
    try {
      // A guest's link is read through the public reader and kept locally, no
      // account, no library row, and the same reader opens it.
      if (guest) {
        const created = await guestAddLink(db, url);
        setSelectedId(created.id);
        if (!isMobile) chooseView("library");
        return;
      }
      const created = await addLink.mutateAsync(url);
      setSelectedId(created.id);
      void sync?.run(); // the new document has to land in the local list
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Could not read that link. Check the address and try again.",
      );
    } finally {
      setPendingUrl(null);
    }
  }

  /**
   * Bring a book file into the library.
   *
   * A book is stored and read chapter by chapter, so this needs an account; a
   * guest is told to sign in rather than shown a failure they cannot act on. The
   * request converts and stores the book, and the sync pull brings the new row
   * into the list.
   */
  async function handleImportBook(file: File) {
    if (guest) {
      toast.error("Sign in to add books to your library.");
      return;
    }
    try {
      const book = await importBook.mutateAsync(file);
      setSelectedId(book.id);
      if (!isMobile) chooseView("library");
      void sync?.run();
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Could not read that book. Try another copy.",
      );
    }
  }

  /**
   * The book picker, off screen.
   *
   * A file input has to be in the document, and one serves every way in: the
   * library's menu, the import surface, and the drop. It is rendered in both
   * layouts, so whichever is on screen owns it.
   */
  const bookInput = (
    <input
      ref={bookInputRef}
      type="file"
      accept={EPUB_ACCEPT}
      className="hidden"
      onChange={bookChosen}
    />
  );

  function bookChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) importFiles([file]);
  }

  /**
   * Files chosen or dropped on a surface.
   *
   * The surface stands down first, so the window's overlay owns the progress and
   * the import is never two things at once. A file that is not a book leaves the
   * surface where it is, with the reason, because nothing has started.
   */
  function importFiles(files: File[]) {
    if (!guest && !files.some(isEpub)) {
      toast.error("That is not an EPUB.");
      return;
    }
    setSurfaceMode(null);
    void bookImport.start(files);
  }

  /**
   * Read a piece straight from a list, before saving the list.
   *
   * A guest's reader is local, so this is one minted row and an on-demand body
   * read: no pipeline, no account, instant. A signed-in reader has no such
   * shortcut — a piece in a library is a document, and a document comes from the
   * pipeline — so their piece is added to the library and read there. Same
   * outcome for both, which is the point: a title in a list opens in the reader.
   */
  async function openPieceFromList(url: string) {
    if (guest) {
      if (!db) return;
      const id = await guestOpenPiece(db, url);
      setSelectedId(id);
      if (!isMobile) chooseView("library");
      return;
    }
    // Clear first, so the reader shows the piece being read rather than the last
    // one opened. `handleAddLink` reads it, and a failure is its own toast.
    setSelectedId(null);
    if (!isMobile) chooseView("library");
    await handleAddLink(url);
  }

  async function handleCreate(payload: CreatePayload): Promise<string | null> {
    if (selectedId == null || !db || !sync) return null;
    return createMark(db, sync, { ...payload, documentId: selectedId, kind: "highlight" });
  }

  function handleToggleFavorite() {
    if (!doc || !db || !sync) return;
    const next = !doc.favorite;
    const title = doc.title || "the piece";
    announceUndo(
      db,
      sync,
      { label: `${next ? "Starred" : "Unstarred"} ${title}`, documentId: doc.id, favorite: doc.favorite },
      next ? `Starred ${title}.` : `Removed the star from ${title}.`,
    );
    void patchItem(db, sync, doc.id, { favorite: next });
  }

  function handleMarkRead() {
    if (!doc || !db || !sync) return;
    const next = doc.readState === "read" ? "unread" : "read";
    const title = doc.title || "the piece";
    announceUndo(
      db,
      sync,
      { label: `Marked ${title} ${next}`, documentId: doc.id, readState: doc.readState },
      `Marked ${title} ${next}.`,
    );
    void patchItem(db, sync, doc.id, { readState: next });
  }

  function handleArchive() {
    if (selectedId == null || !db || !sync) return;
    const title = doc?.title || "the piece";
    announceUndo(
      db,
      sync,
      { label: `Archived ${title}`, documentId: selectedId, readState: doc?.readState ?? "unread" },
      `Archived ${title}.`,
    );
    // The row leaves the list on the next tick; move the selection off it first.
    setSelectedId(items.find((row) => row.id !== selectedId)?.id ?? null);
    void patchItem(db, sync, selectedId, { readState: "archived" });
  }

  function handleUnarchive() {
    if (selectedId == null || !db || !sync) return;
    const title = doc?.title || "the piece";
    announceUndo(
      db,
      sync,
      { label: `Unarchived ${title}`, documentId: selectedId, readState: "archived" },
      `Unarchived ${title}.`,
    );
    void patchItem(db, sync, selectedId, { readState: "unread" });
  }

  /** Put one logged write back from the History popover. */
  function handleUndoRow(row: UndoRow) {
    if (!db || !sync) return;
    void undoRow(db, sync, row);
    toast.success(`Undid: ${row.label}`);
  }

  /** ⌘Z and the palette's Undo: the newest write, whatever it was. */
  function handleUndoLatest() {
    if (!db || !sync) return;
    void undoLatest(db, sync).then((row) => {
      if (row) toast.success(`Undid: ${row.label}`);
      else toast.info("Nothing to undo.");
    });
  }

  function handleRecolor(clientId: string, hue: number) {
    if (!db || !sync) return;
    void recolorMark(db, sync, clientId, hue);
  }

  function handleDelete(clientId: string) {
    if (!db || !sync) return;
    void removeMark(db, sync, clientId);
  }

  /** Open a document and scroll to one of its marks. */
  function openMark(documentId: number, clientId: string) {
    setSelectedId(documentId);
    setJumpTo(clientId);
  }

  /** Open the document an agent citation points at, at the exact lines. */
  function openSource(source: AgentSource) {
    setSelectedId(source.documentId);
    setJumpToLine({ documentId: source.documentId, startLine: source.startLine });
  }

  /** A citation in the full-width Curio chat: leave the chat, open the reader. */
  function openFromChat(source: AgentSource) {
    // The desk shows the library list beside the reader, so it moves there. A
    // phone pushes the reader on top of Ask; back returns to Ask.
    if (!isMobile) setView("library");
    openSource(source);
  }

  /** A pick on the Today view: the briefing did its job, so open the piece. */
  function openFromPlan(source: AgentSource) {
    if (!isMobile) setView("library");
    openSource(source);
  }

  // Progress writes are cheap but frequent; coalesce a burst of scroll into one
  // local write + patch, and let the first scroll mark an unread piece "reading".
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressValue = useRef(0);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  function handleProgress(percent: number) {
    progressValue.current = percent;
    if (progressTimer.current) return;
    progressTimer.current = setTimeout(() => {
      progressTimer.current = null;
      const id = selectedRef.current;
      if (id == null || !db || !sync) return;
      void (async () => {
        const item = await db.items.get(id);
        const patch: { readProgress: number; readState?: string } = {
          readProgress: progressValue.current,
        };
        if (item && item.readState === "unread" && progressValue.current > 2) {
          patch.readState = "reading";
        }
        await patchItem(db, sync, id, patch);
      })();
    }, 2500);
  }

  function chooseView(next: string) {
    // The blocked-action intent is about the moment it happened. Once the reader
    // moves on, the note goes back to describing where they are.
    setGuestIntent(null);
    // A tab remembers where you were. Leaving a tab keeps whatever is open on
    // it, and coming back returns there — the way a native tab bar works.
    // Picking the tab you are already on goes back to its root, so a second tap
    // on Discover from a list returns to the index.
    if (next === view) {
      if (next === "discover") setDiscover(null);
      if (next === "topics") setBrowse({});
    }
    setView(next);
    // Picking belongs to the library. Leaving it ends the mode rather than
    // leaving a hidden selection behind.
    if (next !== "library") exitSelect();
  }

  /** The library becomes a picker: every row tappable, the picks numbered. */
  function enterSelect() {
    setSelectMode(true);
    setSelected([]);
  }

  function exitSelect() {
    setSelectMode(false);
    setSelected([]);
  }

  function toggleSelect(item: LibraryItem) {
    setSelected((current) =>
      current.some((row) => row.id === item.id)
        ? current.filter((row) => row.id !== item.id)
        : [...current, item],
    );
  }

  /** One piece, in the shape the share dialog and the composer both take. */
  function toShareable(item: {
    id: number;
    externalId: string;
    kind: string;
    title: string;
    url: string | null;
    site: string;
    author: string;
  }): ShareablePiece {
    return {
      documentId: item.id,
      externalId: item.externalId,
      kind: item.kind,
      title: item.title || item.url || "Untitled",
      url: item.url,
      site: item.site,
      author: item.author,
    };
  }

  /** Hand the picked pieces to the composer, which is where the list is finished. */
  function publishSelection(share = false) {
    if (selected.length === 0) return;
    setPublish({
      items: selected.map((item) => ({
        documentId: item.id,
        externalId: item.externalId,
        kind: item.kind,
        title: item.title || item.url || "Untitled",
        url: item.url,
        site: item.site,
        author: item.author,
      })),
      share,
    });
    exitSelect();
  }

  /**
   * The picker's Share. One piece opens the piece dialog; several go to the
   * composer, because several pieces are a list and a list is what it builds.
   */
  function shareSelection() {
    if (selected.length === 0) return;
    if (selected.length === 1) {
      setSharePiece(toShareable(selected[0]!));
      exitSelect();
      return;
    }
    publishSelection(true);
  }

  /**
   * The sidebar: the destination column on the left. It is one panel, so the
   * trigger hides that panel and nothing else — the rail, the reader and the
   * agent panel are not its business.
   */
  function toggleSidebar() {
    // The trigger stays reachable while focus mode is on, when the chrome
    // peeks back. Asking for the sidebar there is asking to leave focus.
    if (focus) {
      setFocus(false);
      setSidebarOpen(true);
      return;
    }
    setSidebarOpen((open) => !open);
  }

  /**
   * The agent panel, the mirror of the sidebar. Focus mode hides it too, so
   * the same rule applies: the trigger is asking for the panel, and that means
   * leaving focus.
   */
  function toggleAgent() {
    if (focus) {
      setFocus(false);
      setAskOpen(true);
      return;
    }
    setAskOpen((open) => !open);
  }

  /**
   * Focus mode: the reader and nothing else. It hides the rail, the header and
   * both panels at once, and leaves the panels' own state alone, so leaving it
   * puts back whatever was open. The two panel triggers move one panel each;
   * this moves all of them, for the keyboard and the palette.
   */
  function toggleFocusMode() {
    setFocus((on) => !on);
  }

  const [settingsId, setSettingsId] = useState<SettingsRoomId>("reading");
  /** On a phone the index is full-screen until a room is open, like every destination. */
  const [settingsRoomOpen, setSettingsRoomOpen] = useState(false);

  /**
   * The landing page links to the actual newsletter address, not the app's
   * front door. Wait for the account to settle so a guest's first render does
   * not redirect the deep link back to Discover. The settings room carries the
   * address; a guest gets the sign-in gate for that same destination.
   */
  useEffect(() => {
    if (!account.isSuccess) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("settings") !== "briefing") return;
    url.searchParams.delete("settings");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    setView("settings");
    setSettingsId("briefing");
    setSettingsRoomOpen(true);
  }, [account.isSuccess, setView]);

  const isSettings = view === "settings";
  const isCurio = view === "curio";
  const isToday = view === "today";
  // Discover is a content surface, not an index. It takes the middle column, the
  // way Today and Ask do, and the sidebar stays what it is everywhere else.
  const isDiscover = view === "discover";

  /*
   * Panel sizes are percentages of the group, so one fixed default is only
   * right at one window width: 24% is 330px on a laptop and 660px on a large
   * display. Pin the two side panels to pixels and give the reader the rest, so
   * the list is always "just enough" and the agent rail has room for its tabs
   * and composer. These are the mount-time values; after mount, sizes belong
   * to the user (the drag) and to the collapse/restore cycle below.
   */
  const viewportWidth = typeof window === "undefined" ? 1440 : window.innerWidth;
  const groupWidth = Math.max(640, viewportWidth - RAIL_WIDTH);
  const pct = (px: number) => (px / groupWidth) * 100;
  const sidebarSize = Math.min(pct(320), 32);
  const agentSize = Math.min(pct(400), 34);
  const sidebarShown = sidebarOpen && !focus;
  const agentShown = askOpen && !isSettings && !isCurio && !focus;
  const readerSize = 100 - (sidebarShown ? sidebarSize : 0) - (agentShown ? agentSize : 0);

  /* The side panels are driven imperatively: collapse/expand set the layout,
     and CSS turns the set into the glide (globals.css: .shell-panels). */
  const sidebarPanel = useRef<ImperativePanelHandle>(null);
  const agentPanel = useRef<ImperativePanelHandle>(null);
  /* Their contents ride as sheet metal: the sidebar's sheet exits toward the
     rail (its right edge is the moving one), the agent's exits past the
     screen's right edge (its left edge moves). */
  const { ref: sidebarSheet, noteSize: noteSidebarSize, glide: glideSidebarSheet } =
    usePanelSheet("right");
  const { ref: agentSheet, noteSize: noteAgentSize, glide: glideAgentSheet } =
    usePanelSheet("left");

  /*
   * The one-way door. The state (sidebarOpen, askOpen, focus) is the truth, the
   * panel is its shadow: expand() hands back the size the panel had before it
   * was collapsed — the px-pinned default the first time, after that whatever
   * drag it was shut from. The reverse direction (a drag that snaps a panel
   * shut) comes back through onCollapse below, so state and layout cannot
   * drift apart. The sheet freezes first, so a close measures real pixels.
   *
   * Focus mode collapses both panels through this same path, so `onCollapse`
   * has to tell a programmatic collapse from a drag: the ref carries the
   * current focus into the handler, and a collapse caused by focus leaves the
   * panel's own state alone for the exit to restore.
   */
  const focusRef = useRef(focus);
  useEffect(() => {
    focusRef.current = focus;
  }, [focus]);
  useEffect(() => {
    glideSidebarSheet(groupWidth, sidebarShown, sidebarSize);
    glideAgentSheet(groupWidth, agentShown, agentSize);
    if (sidebarShown) sidebarPanel.current?.expand(sidebarSize);
    else sidebarPanel.current?.collapse();
    if (agentShown) agentPanel.current?.expand(agentSize);
    else agentPanel.current?.collapse();
  }, [sidebarShown, agentShown, sidebarSize, agentSize, groupWidth, glideSidebarSheet, glideAgentSheet]);

  const settingsIndex = (
    <SettingsIndex
      pane={settingsId}
      onPick={(next) => {
        setSettingsId(next);
        setSettingsRoomOpen(true);
      }}
    />
  );
  const agentRail = (onClose: () => void) =>
    guest ? (
      <GuestAgentPanel onSignIn={() => openAccount()} />
    ) : (
      <DocumentPanel
        doc={doc}
        annotations={marks}
        onClose={onClose}
        onJumpToMark={(clientId) => setJumpTo(clientId)}
        onOpenDocument={(id) => setSelectedId(id)}
        onOpenSource={openSource}
      />
    );

  /** The left column, by destination. */
  /* A gated surface, in place. The destination stays; what it is and why it
     needs an account are said where the feature would be. */
  const gate = (key: keyof typeof GUEST_GATES) => (
    <GuestGate gate={key} {...GUEST_GATES[key]!} onSignIn={() => openAccount()} />
  );

  const destination =
    view === "settings" ? (
      settingsIndex
    ) : view === "highlights" ? (
      <Highlights onOpen={openMark} />
    ) : view === "review" ? (
      guest ? (
        gate("review")
      ) : (
        <Reviews onOpen={openMark} />
      )
    ) : view === "discover" ? (
      <Discover
        segment={discoverSegment}
        feed={discoverFeed}
        onSegment={(next) => {
          setDiscoverSegment(next);
          setDiscover(null);
        }}
        selection={discover}
        onSelect={setDiscover}
        autoSelect={!isMobile}
        guest={guest}
        onSignIn={() => openAccount("follow")}
      />
    ) : view === "curio" && !guest ? (
      <Conversations
        selectedId={curioThreadId}
        onSelect={setCurioThreadId}
        onNew={() => setCurioThreadId(null)}
      />
    ) : view === "topics" ? (
      <Topics
        topic={browse.topic}
        onBrowse={setBrowse}
        onOpen={(id) => setSelectedId(id)}
        onPrefetch={prefetch}
        onPublish={(topic, items) => setPublish({ title: topic, items })}
      />
    ) : guest && view === "search" ? (
      gate("search")
    ) : (
      <LibraryList
        title={
          query.trim()
            ? `Search · ${searching ? "…" : items.length}`
            : (VIEW_TITLES[view] ?? "Library")
        }
        items={items}
        counts={counts}
        selectedId={selectedId}
        state={state}
        onState={setState}
        kind={kind}
        onKind={setKind}
        onSelect={(id) => {
          // Picking from the pile while the briefing is up means the briefing is
          // done: go to where the document opens.
          if (isToday) setView("library");
          setSelectedId(id);
        }}
        query={query}
        onQuery={setQuery}
        onOpenPalette={() => setPaletteOpen(true)}
        onAddBook={() => setSurfaceMode("import")}
        onPrefetch={prefetch}
        mode={view === "search" ? "search" : "library"}
        // The deep tier only: the pile's defocus holds while the reader is on
        // screen beside it. Mobile shows list or reader, never both, so a
        // visible list there is always the surface. The resting quiet is the
        // list's own business and needs no gate.
        //
        // Keyed to the selection, never to `doc`: the document flips to null
        // for a beat while the next piece resolves from the store, and a
        // spotlight that breathes on every click is a flash, not a state.
        spotlight={!isMobile && selectedId !== null}
        searching={searching}
        loading={listLoading}
        pendingUrl={pendingUrl}
        skeletonCount={skeletonCount}
        onPublish={guest ? undefined : () => setPublish({})}
        onDiscover={() => chooseView("discover")}
        selectMode={selectMode}
        selectedIds={selected.map((item) => item.id)}
        onEnterSelect={guest ? undefined : enterSelect}
        onExitSelect={exitSelect}
        onToggleSelect={toggleSelect}
        onPublishSelected={publishSelection}
        onShareSelected={guest ? undefined : shareSelection}
      />
    );

  /** The command surface — palette and keymap in one morphing panel. */
  const commandSurface = (
    <CommandSurface
      mode={surfaceMode}
      onModeChange={setSurfaceMode}
      palette={
        <CommandPalette
          doc={doc}
          documents={items}
          dark={dark}
          inputRef={paletteFieldRef}
          onOpenDocument={(id) => setSelectedId(id)}
          onSearch={() => {
            setFocus(false);
            chooseView("search");
          }}
          onAddLink={(url) => void handleAddLink(url)}
          onOpenImport={() => setSurfaceMode("import")}
          onArchive={doc?.readState === "archived" ? handleUnarchive : handleArchive}
          onToggleFavorite={handleToggleFavorite}
          onMarkRead={handleMarkRead}
          onToggleAsk={toggleAgent}
          onRunCapability={(prompt) => {
            // The palette's capability rows open the full Ask page on a fresh
            // conversation and hand it the question to run.
            setSurfaceMode(null);
            setGuestIntent(null);
            setSelectedId(null);
            setFocus(false);
            setAskOpen(false);
            setCurioThreadId(null);
            chooseView("curio");
            setPendingAsk(prompt);
          }}
          onUndo={handleUndoLatest}
          onToggleFocus={toggleFocusMode}
          onToggleTheme={() => {
            toggleTheme();
            setDark(isDark());
          }}
          onClose={() => setSurfaceMode(null)}
          onOpenShortcuts={() => setSurfaceMode("shortcuts")}
        />
      }
      shortcuts={({ onBack }) => <ShortcutsView onBack={onBack} />}
      importBook={(view) => (
        <ImportBookView
          active={view.active}
          onBack={view.onBack}
          onFiles={importFiles}
          onPickBook={pickBook}
        />
      )}
    />
  );

  // The session check gates everything below it, so its three states are
  // distinct: in flight, unreachable, and nobody signed in. The last is a
  // guest, not a wall: the app renders with the guest's own local library.
  if (account.isError) return <ConnectError onRetry={() => void account.refetch()} />;
  if (user === undefined) return <Connecting />;

  const settingsRoom = user ? (
    <SettingsRoom
      pane={settingsId}
      user={user}
      appearance={appearance}
      onAppearance={setAppearance}
      onBack={() => setSettingsRoomOpen(false)}
    />
  ) : null;
  // The phone shows one at a time: the index, or the room it opened.
  const settings = settingsRoomOpen ? settingsRoom : settingsIndex;

  /*
   * The account dialog. It opens over whatever the guest was doing (the room,
   * the reader) and closes back to it. The app is never replaced: a sign-up is
   * an addition to the page, not a different page. Signing in flips the
   * identity, which flips `guest`, which closes this.
   */
  const signInDialog = (
    <Dialog
      open={guest && signInOpen}
      onOpenChange={(open) => {
        // Closing the dialog is not moving on: the intent stays, so the note
        // keeps the reason the dialog gave until the reader changes destination.
        if (!open) setSignInOpen(false);
      }}
    >
      <DialogContent className="w-[calc(100%-2rem)] max-w-[380px] gap-3">
        <SignIn
          initialMode="up"
          reason={reasonFor(guestIntent?.kind ?? null)}
          onCancel={() => setSignInOpen(false)}
          onDone={() => {
            track("signup", { from: "guest" });
            setSignInOpen(false);
            setGuestIntent(null);
            void client.invalidateQueries();
          }}
        />
      </DialogContent>
    </Dialog>
  );

  /**
   * Mobile is a different layout, not a narrower one: one column, the list or
   * the reader, a bottom bar a thumb can reach, and the agent as a sheet. Three
   * panes in 390px is not a layout.
   */
  if (isMobile) {
    /**
     * The tab bar hides for exactly one screen: the reader.
     *
     * The bar is the phone's whole navigation, so it is on screen for every
     * destination — Today, Library and Search, the Discover index and its lists
     * and profiles, Ask, the More screens, and a Settings room. Those details
     * keep a back control to their index, and the bar stays, so navigation is
     * never lost.
     *
     * The reader is the one immersive screen. It owns all four edges, reveals
     * its own chrome on a tap, and its back (or the system back gesture) returns
     * to the tab it was opened from. Its presence is exactly `selectedId`: a
     * document open is a reader on screen.
     */
    const readerPushed = selectedId !== null;
    return (
      <TooltipProvider delayDuration={250}>
        {bookInput}
        <div className="flex h-[100dvh] flex-col overflow-hidden bg-background text-foreground">
          {/* Offline is the one status worth saying. Sync is automatic, so this
              is a quiet fact, never a control. While a piece is open the reader
              owns the edges, so it stands down with the tab bar. */}
          {readerPushed ? null : <OfflineBanner />}
          <div className="relative min-h-0 flex-1">
            {readerPushed ? (
              <Reader
                doc={doc}
                mobile
                chrome={readerChrome}
                onToggleChrome={() => setReaderChrome((visible) => !visible)}
                annotations={marks}
                onCreate={handleCreate}
                onRecolor={handleRecolor}
                onDelete={handleDelete}
                onShareQuote={setShare}
                onArchive={handleArchive}
                onUnarchive={handleUnarchive}
                onMarkRead={handleMarkRead}
                onToggleFavorite={handleToggleFavorite}
                onShare={doc ? () => setSharePiece(toShareable(doc)) : undefined}
                appearance={appearance}
                onAppearance={setAppearance}
                renderToolbar={false}
                readerHighlights={readerHighlights}
                onToggleReaderHighlights={toggleReaderHighlights}
                loading={readerLoading}
                bodyLoading={bodyLoading}
                bodyError={bodyError}
                pendingUrl={pendingUrl && !doc ? pendingUrl : null}
                loadingTitle={selectedItem?.title ?? selectedItem?.url ?? null}
                onProgress={handleProgress}
                focus={focus}
                peek={peek}
                onBack={() => window.history.back()}
                onAsk={() => setAskOpen(true)}
                undoEntries={undoHistory}
                onUndoRow={handleUndoRow}
              />
            ) : view === "settings" && guest ? (
              gate("settings")
            ) : view === "settings" ? (
              settings
            ) : view === "curio" && guest ? (
              gate("curio")
            ) : view === "curio" ? (
              <div className="flex h-full min-h-0 flex-col">
                <header className="header-bar flex shrink-0 items-center justify-between gap-2 border-b border-border bg-sidebar px-3">
                  <h1 className="type-heading truncate">Ask Curio</h1>
                  <div className="flex items-center gap-1">
                    {/* New conversation is the primary action of a chat screen,
                        so it is a visible button, not a row in a menu. Past
                        conversations uses a chat-bubbles icon, not another
                        circular arrow — two arrows side by side read as the
                        same button twice. */}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="New conversation"
                      onClick={() => setCurioThreadId(null)}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Past conversations"
                      onClick={() => setChatsOpen(true)}
                    >
                      <ChatsCircle className="h-4 w-4" />
                    </Button>
                    <UndoHistoryButton entries={undoHistory} onUndo={handleUndoRow} />
                  </div>
                </header>
                <div className="min-h-0 flex-1">
                  <Chat
                    threadId={curioThreadId}
                    onNew={() => setCurioThreadId(null)}
                    onThreadCreated={setCurioThreadId}
                    onOpenSource={openFromChat}
                    pendingPrompt={pendingAsk}
                    onPendingConsumed={() => setPendingAsk(null)}
                  />
                </div>
              </div>
            ) : view === "today" && guest ? (
              gate("today")
            ) : view === "today" ? (
              <PlanToday
                onOpen={openFromPlan}
                onDiscover={() => chooseView("discover")}
                onAddLink={() => setPaletteOpen(true)}
              />
            ) : view === "discover" ? (
              discover ? (
                <DiscoverDetail
                  segment={discoverSegment}
                  count={discoverFeed.count}
                  loading={discoverFeed.loading}
                  selection={discover}
                  share={discoverShare}
                  onOpenLibrary={() => chooseView("library")}
                  onNavigate={setDiscover}
                  onEdit={(list) => setPublish({ editing: list })}
                  onFindPeople={() => setDiscoverSegment("people")}
                  onBack={() => setDiscover(null)}
                  guest={guest}
                  onSignIn={() => openAccount("follow")}
                  onOpenPiece={openPieceFromList}
                />
              ) : (
                destination
              )
            ) : (
              destination
            )}

          </div>

          {/* Five, not eight. Eight tabs is 48px each on a phone — icon and
              label pressed together, every one of them a mis-tap. The five you
              open daily keep the bar; the rest are one tap away in the panel. */}
          {/* The note rides above the tab bar on a phone, in the same margin as
              the desk's list column, a sibling of the content, so it never
              covers the last row. It stays put; it is not tied to the reader.
              While a piece is open the reader owns the edges, so the note
              stands down with the tab bar. */}
          {readerPushed ? null : (
            <GuestNote context={guestContext} onSignIn={() => openAccount()} />
          )}

          {/* The tab bar is navigation, so it stands on every destination. The
              reader is the one screen that covers it. */}
          {readerPushed ? null : (
          <nav className="flex h-[var(--tabbar-space)] shrink-0 items-stretch border-t border-border bg-sidebar pb-[env(safe-area-inset-bottom,0px)]">
            {guest ? null : (
              <MobileTab
                Icon={SunHorizon}
                label="Today"
                active={view === "today"}
                onClick={() => {
                  setSelectedId(null);
                  chooseView("today");
                }}
              />
            )}
            {/* A guest arrives in Discover, so it leads and the library follows
                it. A signed-in reader's pile is the working surface, so it
                leads. */}
            {guest ? (
              <MobileTab
                Icon={Compass}
                label="Discover"
                active={view === "discover"}
                onClick={() => {
                  setSelectedId(null);
                  chooseView("discover");
                }}
              />
            ) : null}
            <MobileTab
              Icon={Books}
              label="Library"
              active={view === "library"}
              onClick={() => {
                setSelectedId(null);
                chooseView("library");
              }}
            />
            {guest ? null : (
              <MobileTab
                Icon={Compass}
                label="Discover"
                active={view === "discover"}
                onClick={() => {
                  setSelectedId(null);
                  chooseView("discover");
                }}
              />
            )}
            {guest ? null : (
              <MobileTab
                Icon={Sparkle}
                label="Ask"
                active={view === "curio"}
                onClick={() => {
                  setSelectedId(null);
                  chooseView("curio");
                }}
              />
            )}
            <MobileTab
              Icon={DotsThreeOutline}
              label="More"
              active={moreOpen || moreItems.some((item) => item.id === view)}
              onClick={() => setMoreOpen((open) => !open)}
            />
          </nav>
          )}

          {/* The More menu, as a vaul drawer so it drags. It pads by the tab
              bar's height: the card rides above the bar and slides up from
              behind it.
              `shouldScaleBackground` is off — that wrapper scale is what reads
              as the page jumping — and it is non-modal so the bar underneath
              stays live while the menu is open. */}
          <Drawer
            open={moreOpen}
            onOpenChange={setMoreOpen}
            shouldScaleBackground={false}
            modal={false}
          >
            <DrawerContent
              showGrabber={false}
              overlayClassName="bottom-[var(--tabbar-space)] bg-background/60 backdrop-blur-sm"
              onOverlayClick={() => setMoreOpen(false)}
              className="pointer-events-none gap-0 rounded-none border-0 bg-transparent p-0 pb-[var(--tabbar-space)] shadow-none"
            >
              <DrawerTitle className="sr-only">More</DrawerTitle>
              <DrawerDescription className="sr-only">
                Search, your marks, review, topics, settings and the docs.
              </DrawerDescription>
              <div className="pointer-events-auto rounded-t-[var(--radius-panel)] border-t border-border bg-sidebar p-2 shadow-sheet">
                <div
                  aria-hidden="true"
                  className="mx-auto mt-1.5 h-1 w-9 rounded-full bg-foreground/15"
                />
                <div className="pt-1">
                  {moreItems.map(({ id, label, hint, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setSelectedId(null);
                        chooseView(id);
                      }}
                      aria-current={view === id}
                      className={cn(
                        "flex w-full items-center gap-3.5 rounded-[var(--radius-row)] px-3 py-3 text-left transition-colors active:bg-foreground/[0.06]",
                        view === id ? "bg-foreground/[0.05]" : "hover:bg-foreground/[0.03]",
                      )}
                    >
                      <Icon
                        className="h-5 w-5 flex-none text-muted-foreground"
                        weight={view === id ? "fill" : "regular"}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="type-body block truncate text-foreground">{label}</span>
                        <span className="type-meta block truncate text-faint-foreground">
                          {hint}
                        </span>
                      </span>
                    </button>
                  ))}

                  {guest ? (
                    <>
                      <div className="mx-3 my-1 border-t border-border" />
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false);
                          openAccount();
                        }}
                        className="flex w-full items-center gap-3.5 rounded-[var(--radius-row)] px-3 py-3 text-left transition-colors hover:bg-foreground/[0.03] active:bg-foreground/[0.06]"
                      >
                        <UserPlus className="h-5 w-5 flex-none text-green-600 dark:text-green-500" />
                        <span className="min-w-0 flex-1">
                          <span className="type-body block truncate text-foreground">
                            Create an account
                          </span>
                          <span className="type-meta block truncate text-faint-foreground">
                            Keep your reading, and ask the agent
                          </span>
                        </span>
                      </button>
                    </>
                  ) : null}

                  {/* Help is a real page, not a view, so it is a real link — the
                      same one the rail's question mark opens on a desk. */}
                  <div className="mx-3 my-1 border-t border-border" />
                  <a
                    href="/docs"
                    onClick={() => setMoreOpen(false)}
                    className="flex w-full items-center gap-3.5 rounded-[var(--radius-row)] px-3 py-3 text-left transition-colors hover:bg-foreground/[0.03] active:bg-foreground/[0.06]"
                  >
                    <Question className="h-5 w-5 flex-none text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="type-body block truncate text-foreground">Help & API</span>
                      <span className="type-meta block truncate text-faint-foreground">
                        Docs, CLI and the API
                      </span>
                    </span>
                  </a>
                </div>
              </div>
            </DrawerContent>
          </Drawer>

          {/* The co-reader, over the article. It opens near-full, so the tabs
              and the composer are on screen the moment it arrives: a half-height
              sheet hides the very thing it was opened for. Drag it down to
              dismiss, or flick it back to the article. */}
          <Drawer open={askOpen} onOpenChange={setAskOpen}>
            <DrawerContent className="h-[92dvh]">
              <DrawerTitle className="sr-only">Ask about this piece</DrawerTitle>
              <DrawerDescription className="sr-only">
                Ask Curio about the piece you are reading.
              </DrawerDescription>
              <div className="min-h-0 flex-1">{agentRail(() => setAskOpen(false))}</div>
            </DrawerContent>
          </Drawer>

          {/* Past chats, on a phone: the Ask destination had no way back into an
              old conversation, because the list is a desktop column. */}
          <Drawer open={chatsOpen} onOpenChange={setChatsOpen}>
            <DrawerContent className="h-[80dvh]">
              <DrawerTitle className="sr-only">Past conversations</DrawerTitle>
              <DrawerDescription className="sr-only">
                Your conversations with Curio, newest first.
              </DrawerDescription>
              <div className="min-h-0 flex-1">
                <Conversations
                  selectedId={curioThreadId}
                  onSelect={(id) => {
                    setCurioThreadId(id);
                    setChatsOpen(false);
                  }}
                  onNew={() => {
                    setCurioThreadId(null);
                    setChatsOpen(false);
                  }}
                />
              </div>
            </DrawerContent>
          </Drawer>
        </div>

        {commandSurface}

        <ShareQuoteDialog
          open={share !== null}
          onOpenChange={(open) => {
            if (!open) setShare(null);
          }}
          quote={share?.quote ?? ""}
          context={share?.context ?? ""}
          title={doc?.title ?? ""}
          source={doc?.site || doc?.url || ""}
        />



        {signInDialog}

        <PublishListDialog
          open={publish !== null}
          onOpenChange={(open) => {
            if (!open) setPublish(null);
          }}
          initialTitle={publish?.title}
          initialItems={publish?.items}
          editing={publish?.editing ?? null}
          initialShare={publish?.share}
          onOpenLibrary={() => {
            setPublish(null);
            chooseView("library");
          }}
        />
        <SharePieceDialog
          open={sharePiece !== null}
          onOpenChange={(open) => {
            if (!open) setSharePiece(null);
          }}
          piece={sharePiece}
        />
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={250}>
      {bookInput}
      <div className="flex h-[100dvh] w-full overflow-hidden bg-background text-foreground">
        {/* Focus mode is the reader and nothing else: the rail goes, the panels
            go, and the header bar over the reading column goes with them. */}
        {!focus ? (
          <NavRail
            view={view}
            onView={chooseView}
            guest={guest}
            onSignIn={() => openAccount()}
            showSignInHint={guestSignal.items > 0}
          />
        ) : null}

        {/* The panels resize, so the reading column keeps the width you give
            it. The two side panels never unmount: closing one is a layout set
            to width zero, and the group's flex-grow transition (globals.css:
            .shell-panels) glides it at the quote studio's pace instead of
            popping. The handle a panel collapses through fades with it. Ids
            and order stay explicit so a layout set can never re-associate by
            registration index. */}
        <ResizablePanelGroup direction="horizontal" className="shell-panels flex-1">
          <ResizablePanel
            ref={sidebarPanel}
            id="sidebar"
            order={1}
            defaultSize={sidebarShown ? sidebarSize : 0}
            collapsedSize={0}
            collapsible
            minSize={14}
            maxSize={36}
            onCollapse={() => {
              if (!focusRef.current) setSidebarOpen(false);
            }}
            onExpand={() => setSidebarOpen(true)}
            onResize={noteSidebarSize}
            className="relative min-w-0"
          >
            {/* Mounted but shut: the content is dead weight — untabbable,
                invisible to find-in-page, gone from the a11y tree. */}
            <div
              ref={sidebarSheet}
              inert={!sidebarShown}
              className="absolute inset-y-0 left-0 right-0 flex flex-col"
            >
              {destination}
              {/* The note lives at the foot of the list column, in the margin of
                  the pile it is about. It stays put while a piece is open. */}
              <GuestNote context={guestContext} onSignIn={() => openAccount()} />
            </div>
          </ResizablePanel>
          <ResizableHandle
            id="sidebar-reader"
            withHandle
            disabled={!sidebarShown}
            className={cn(
              "transition-opacity duration-150",
              !sidebarShown && "pointer-events-none opacity-0",
            )}
          />

          <ResizablePanel
            id="reader"
            order={2}
            defaultSize={readerSize}
            minSize={28}
            className="min-w-0"
          >
            <div className="flex h-full min-h-0 flex-col">
              {/* The content header. The sidebar trigger lives here, not inside
                  the sidebar, so it is on screen whether the list is open or
                  shut — a control that hides itself with the thing it controls
                  cannot bring it back. */}
              <header
                className={cn(
                  "header-bar flex shrink-0 items-center justify-between gap-2 border-b border-border px-3",
                  focus &&
                    "absolute inset-x-0 top-0 z-40 border-b bg-background/95 backdrop-blur transition-all duration-150",
                  focus && !peek && "pointer-events-none -translate-y-full opacity-0",
                )}
              >
                <div className="flex min-w-0 items-center gap-1">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={sidebarShown ? "Hide sidebar" : "Show sidebar"}
                        aria-pressed={sidebarShown}
                        onClick={toggleSidebar}
                        className={cn(
                          "h-7 w-7 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground",
                          sidebarShown && "bg-foreground/[0.08] text-foreground",
                        )}
                      >
                        <SidebarSimple />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="flex items-center gap-2">
                      {sidebarShown ? "Hide sidebar" : "Show sidebar"}{" "}
                      <Kbd>{keyFor("sidebar")}</Kbd>
                    </TooltipContent>
                  </Tooltip>
                </div>

                <div className="flex items-center gap-2">
                  {/* Undo lives in the app header, not the reader toolbar, so it
                      is on screen on the Ask page too — where the agent most
                      often changes something. */}
                  <UndoHistoryButton entries={undoHistory} onUndo={handleUndoRow} />
                  <OfflineBadge />
                  {!isSettings && !isCurio && !isToday && !isDiscover ? (
                    <ReaderToolbar
                      doc={doc}
                      book={doc?.kind === "book"}
                      onArchive={handleArchive}
                      onUnarchive={handleUnarchive}
                      onMarkRead={handleMarkRead}
                      onToggleFavorite={handleToggleFavorite}
                      onShare={doc ? () => setSharePiece(toShareable(doc)) : undefined}
                      appearance={appearance}
                      onAppearance={setAppearance}
                      onToggleFocus={toggleFocusMode}
                      focus={focus}
                      readerHighlights={readerHighlightsOn}
                      onToggleReaderHighlights={toggleReaderHighlights}
                    />
                  ) : null}

                  {/* The right panel's trigger, the mirror of the left one. It is
                      the only control that gets a divider: a panel toggle is a
                      different kind of thing from the document actions beside
                      it, and those actions are all peers. */}
                  {!isSettings && !isCurio && !isToday && !isDiscover ? (
                    <>
                      {doc ? <span aria-hidden="true" className="h-4 w-px bg-border" /> : null}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={agentShown ? "Hide Curio" : "Ask Curio"}
                            aria-pressed={agentShown}
                            onClick={toggleAgent}
                            className={cn(
                              "h-7 w-7 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground",
                              agentShown && "bg-foreground/[0.08] text-foreground",
                            )}
                          >
                            <SidebarSimple className="-scale-x-100" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="flex items-center gap-2">
                          {agentShown ? "Hide Curio" : "Ask Curio"} <Kbd>{keyFor("ask")}</Kbd>
                        </TooltipContent>
                      </Tooltip>
                    </>
                  ) : null}
                </div>
              </header>

              <div className="min-h-0 flex-1">
                {isSettings && guest ? (
                  gate("settings")
                ) : isSettings ? (
                  settingsRoom
                ) : isCurio && guest ? (
                  gate("curio")
                ) : isCurio ? (
                  <Chat
                    threadId={curioThreadId}
                    onNew={() => setCurioThreadId(null)}
                    onThreadCreated={setCurioThreadId}
                    onOpenSource={openFromChat}
                    pendingPrompt={pendingAsk}
                    onPendingConsumed={() => setPendingAsk(null)}
                  />
                ) : isToday && guest ? (
                  gate("today")
                ) : isToday ? (
                  <PlanToday
                    onOpen={openFromPlan}
                    onDiscover={() => chooseView("discover")}
                    onAddLink={() => setPaletteOpen(true)}
                  />
                ) : isDiscover ? (
                  <DiscoverDetail
                    segment={discoverSegment}
                    count={discoverFeed.count}
                    loading={discoverFeed.loading}
                    selection={discover}
                    share={discoverShare}
                    onOpenLibrary={() => chooseView("library")}
                    onNavigate={setDiscover}
                    onEdit={(list) => setPublish({ editing: list })}
                    onFindPeople={() => setDiscoverSegment("people")}
                    guest={guest}
                    onSignIn={() => openAccount("follow")}
                    onOpenPiece={openPieceFromList}
                  />
                ) : (
                  <Reader
                    doc={doc}
                    annotations={marks}
                    onCreate={handleCreate}
                    onRecolor={handleRecolor}
                    onDelete={handleDelete}
                    onShareQuote={setShare}
                    onArchive={handleArchive}
                    onUnarchive={handleUnarchive}
                    onMarkRead={handleMarkRead}
                    onToggleFavorite={handleToggleFavorite}
                    onShare={doc ? () => setSharePiece(toShareable(doc)) : undefined}
                    appearance={appearance}
                    onAppearance={setAppearance}
                    renderToolbar={false}
                    readerHighlights={readerHighlights}
                    onToggleReaderHighlights={toggleReaderHighlights}
                    loading={readerLoading}
                    bodyLoading={bodyLoading}
                    bodyError={bodyError}
                    pendingUrl={pendingUrl && !doc ? pendingUrl : null}
                    loadingTitle={selectedItem?.title ?? selectedItem?.url ?? null}
                    onProgress={handleProgress}
                    focus={focus}
                    peek={peek}
                  />
                )}
              </div>
            </div>
          </ResizablePanel>

          <ResizableHandle
            id="reader-agent"
            withHandle
            disabled={!agentShown}
            className={cn(
              "transition-opacity duration-150",
              !agentShown && "pointer-events-none opacity-0",
            )}
          />
          <ResizablePanel
            ref={agentPanel}
            id="agent"
            order={3}
            defaultSize={agentShown ? agentSize : 0}
            collapsedSize={0}
            collapsible
            minSize={20}
            maxSize={40}
            onCollapse={() => {
              if (!focusRef.current) setAskOpen(false);
            }}
            onExpand={() => setAskOpen(true)}
            onResize={noteAgentSize}
            className="relative min-w-0"
          >
            {/* Kept warm while shut: a half-typed question survives. */}
            <div
              ref={agentSheet}
              inert={!agentShown}
              className="absolute inset-y-0 left-0 right-0 flex flex-col"
            >
              {agentRail(() => setAskOpen(false))}
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>

      {commandSurface}

      {/* The quote studio. Sharing a mark opens it with that quote. */}
      <ShareQuoteDialog
        open={share !== null}
        onOpenChange={(open) => {
          if (!open) setShare(null);
        }}
        quote={share?.quote ?? ""}
        context={share?.context ?? ""}
        title={doc?.title ?? ""}
        source={doc?.site || doc?.url || ""}
      />



      {signInDialog}

      {/* The whole window takes a book, on a desktop. It sits above the dialogs
          because while a file is over the window, the window is the target. */}
      <ImportBookOverlay
        guest={guest}
        run={bookImport.run}
        start={bookImport.start}
        enabled={surfaceMode === null}
      />

      <PublishListDialog
        open={publish !== null}
        onOpenChange={(open) => {
          if (!open) setPublish(null);
        }}
        initialTitle={publish?.title}
        initialItems={publish?.items}
        editing={publish?.editing ?? null}
        initialShare={publish?.share}
        onOpenLibrary={() => {
          setPublish(null);
          chooseView("library");
        }}
      />
      <SharePieceDialog
        open={sharePiece !== null}
        onOpenChange={(open) => {
          if (!open) setSharePiece(null);
        }}
        piece={sharePiece}
      />
    </TooltipProvider>
  );
}

/**
 * The agent rail, for a guest.
 *
 * Asking needs a library to cite from, and a guest has none on the server. So
 * the rail is an invitation rather than an empty question box: it says what the
 * agent is, and it is one place on the desk a visitor can sign up.
 */
function GuestAgentPanel({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="flex h-full min-w-0 flex-col items-center justify-center bg-sidebar px-8 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-foreground/[0.04] text-green-600 dark:text-green-500">
        <Sparkle className="h-5 w-5" weight="fill" />
      </span>
      <p className="type-heading mt-4">Ask your reading anything</p>
      <p className="type-caption mt-1.5 text-muted-foreground">
        Once you have a library, Curio answers from it: every claim a passage you saved, opening
        on the exact line. Create an account to keep what you have picked up and ask.
      </p>
      <Button onClick={onSignIn} className="mt-5">
        Create an account
      </Button>
    </div>
  );
}

/** The session check is in flight. A surface in the app's own background. */
function Connecting() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background">
      <div className="text-green-600 dark:text-green-500">
        <Curio size={30} still />
      </div>
    </div>
  );
}

/** The session check failed — the API did not answer. */
function ConnectError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6">
      <div className="flex max-w-xs flex-col items-center gap-3 text-center">
        <p className="type-heading">Curio did not answer</p>
        <p className="type-caption text-muted-foreground">
          The server could not be reached. Check your connection, then try again.
        </p>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    </div>
  );
}

/**
 * The gated destinations: what each one is, said honestly in its own place.
 * These are the surfaces that need a server-side library or a model call.
 */
const GUEST_GATES: Record<string, { title: string; body: string }> = {
  today: {
    title: "One piece a day, chosen for you",
    body: "Every morning, Curio picks one piece from your library and sends it to you. To do that, it needs an account.",
  },
  search: {
    title: "Search inside everything you read",
    body: "Search looks through everything you have saved, not just the titles. That only works when your reading is saved to an account.",
  },
  review: {
    title: "Remember what you marked",
    body: "Review shows your highlights back to you a few at a time, so you remember them. That needs an account.",
  },
  curio: {
    title: "Ask your reading anything",
    body: "Curio answers from your own library and shows the exact line for every answer. It can only read what is in your account.",
  },
  settings: {
    title: "Your account and profile",
    body: "Your name, your handle, a picture, and keys other apps can use to read your library.",
  },
};

/** The note's vocabulary maps one destination onto one surface. */
function viewToSurface(view: string): GuestSurface {
  switch (view) {
    case "discover":
      return "discover";
    case "highlights":
      return "highlights";
    case "topics":
      return "topics";
    case "today":
      return "today";
    case "search":
      return "search";
    case "review":
      return "review";
    case "curio":
      return "ask";
    case "settings":
      return "settings";
    default:
      return "library";
  }
}

/** The icon component a tab renders: a Phosphor glyph, filled when active. */
type TabIcon = React.ComponentType<{ className?: string; weight?: "regular" | "fill" }>;

/**
 * One native tab bar item. The active one is the same glyph, filled and at full
 * ink; the rest are outlines, dimmed. That is the whole platform idiom — no
 * underline, no pill, no background — and it is enough to read at a glance.
 */
function MobileTab({
  Icon,
  label,
  active,
  onClick,
}: {
  Icon: TabIcon;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active}
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-[3px] pb-1.5 pt-2 transition-colors active:bg-transparent",
        active ? "text-foreground" : "text-faint-foreground",
      )}
    >
      <Icon className="h-[22px] w-[22px]" weight={active ? "fill" : "regular"} />
      {/* 10px, one step under the app's smallest chrome: a tab label is a hint
          under a glyph, not a line of text. */}
      <span className="text-[10px] font-medium leading-none tracking-[0.01em]">{label}</span>
    </button>
  );
}
