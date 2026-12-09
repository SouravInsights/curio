"use client";

import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { isPhone } from "@curio/ui/hooks/use-mobile";
import { APPEARANCE_DEFAULT, type Appearance } from "@/reader/ReaderAppearance";

/**
 * UI state — everything that is *not* server data.
 *
 * A hook, not a store library. Only `Shell` reads it and Shell already hands
 * the setters down as props, so there is no cross-tree consumer to justify a
 * third-party store. Server data stays in TanStack Query; this is local state.
 *
 * Setters accept a value or an updater, the same shape as `useState`, so a call
 * site reads the same as it would with `useState`.
 */

const APPEARANCE_KEY = "curio-appearance";
/**
 * Bumped when a default changes. A stored appearance below the current version
 * may be the old default rather than a choice, and is read as one.
 */
const APPEARANCE_VERSION = 4;
const LAST_DOC_KEY = "curio-last-document";
const LAST_CHAT_KEY = "curio-last-chat";
const READER_HIGHLIGHTS_KEY = "curio-reader-highlights";

/**
 * Whether other readers' highlights are drawn in the reader.
 *
 * On until turned off: the layer is the point of a social reader, and the switch
 * is one click away. Off means no request at all, not a hidden layer.
 */
function storedReaderHighlights(): boolean {
  try {
    return localStorage.getItem(READER_HIGHLIGHTS_KEY) !== "off";
  } catch {
    return true;
  }
}

function storedAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    if (!raw) return APPEARANCE_DEFAULT;
    const { v, font, theme, ...rest } = JSON.parse(raw) as Partial<Appearance> & {
      v?: number;
    };
    // The whole appearance is written on mount, so a reader who never opened the
    // control still has a value on disk. A field is read as a choice only when
    // it was stored at or after the version that changed its default; otherwise
    // it is the old default and is dropped. Size and width were always theirs.
    const version = v ?? 0;
    const chosen = {
      ...(version >= 2 && font ? { font } : {}),
      ...(version >= 4 && theme ? { theme } : {}),
    };
    return { ...APPEARANCE_DEFAULT, ...rest, ...chosen };
  } catch {
    return APPEARANCE_DEFAULT;
  }
}

/**
 * The document that was open last. A reload should land on the article you were
 * reading — the query cache already has its body. The shell only renders after
 * the cache restores, so reading this on the client cannot desync server HTML.
 *
 * A phone does not restore it. The reader there is a screen you push by opening
 * a piece, on top of the tab you opened it from; restoring would put a reader
 * under a root tab, which is not a screen anyone opened. The phone opens on its
 * tab. A `?doc=` deep link is a real open, and is handled where the URL is read.
 */
function storedDocument(): number | null {
  if (isPhone()) return null;
  try {
    const raw = localStorage.getItem(LAST_DOC_KEY);
    const id = raw ? Number(raw) : Number.NaN;
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/** The Curio conversation that was open last, so a reload lands on it. */
function storedChat(): number | null {
  try {
    const raw = localStorage.getItem(LAST_CHAT_KEY);
    const id = raw ? Number(raw) : Number.NaN;
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export interface UiState {
  /** Which rail destination is showing: today, library, search, highlights, topics, settings. */
  view: string;
  setView: Dispatch<SetStateAction<string>>;

  /** The document open in the reader. Null means the list. */
  selectedId: number | null;
  setSelectedId: Dispatch<SetStateAction<number | null>>;

  /** The agent rail. */
  askOpen: boolean;
  setAskOpen: Dispatch<SetStateAction<boolean>>;

  /** The sidebar panel: the destination column on the left. */
  sidebarOpen: boolean;
  setSidebarOpen: Dispatch<SetStateAction<boolean>>;

  /** Focus mode: the reader alone, with the rail, the header and both panels gone. */
  focus: boolean;
  setFocus: Dispatch<SetStateAction<boolean>>;

  /** The ⌘K palette. */
  paletteOpen: boolean;
  setPaletteOpen: Dispatch<SetStateAction<boolean>>;

  /** The open Curio conversation. Null means a new one. */
  curioThreadId: number | null;
  setCurioThreadId: Dispatch<SetStateAction<number | null>>;

  /** Reading-state filter: undefined is "all". */
  filter: string | undefined;
  setFilter: Dispatch<SetStateAction<string | undefined>>;

  /** Kind of reading: books, articles, and the rest. Undefined is all of them. */
  kind: string | undefined;
  setKind: Dispatch<SetStateAction<string | undefined>>;

  /** Browse-by-topic on the Topics surface. Empty means the index. */
  browse: { topic?: string };
  setBrowse: Dispatch<SetStateAction<{ topic?: string }>>;

  /** The search field, which belongs to the search view. */
  query: string;
  setQuery: Dispatch<SetStateAction<string>>;

  /** Font, size and measure. Persisted, so it is chosen once. */
  appearance: Appearance;
  setAppearance: Dispatch<SetStateAction<Appearance>>;

  /** Other readers' highlights, drawn in the reader. On until turned off. */
  readerHighlights: boolean;
  setReaderHighlights: Dispatch<SetStateAction<boolean>>;
}

export function useUiState(): UiState {
  const [view, setView] = useState("today");
  const [selectedId, setSelectedId] = useState<number | null>(() =>
    typeof window === "undefined" ? null : storedDocument(),
  );
  const [askOpen, setAskOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [focus, setFocus] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [curioThreadId, setCurioThreadId] = useState<number | null>(() =>
    typeof window === "undefined" ? null : storedChat(),
  );
  const [filter, setFilter] = useState<string | undefined>(undefined);
  const [kind, setKind] = useState<string | undefined>(undefined);
  const [browse, setBrowse] = useState<{ topic?: string }>({});
  const [query, setQuery] = useState("");
  const [appearance, setAppearance] = useState<Appearance>(() =>
    typeof window === "undefined" ? APPEARANCE_DEFAULT : storedAppearance(),
  );
  const [readerHighlights, setReaderHighlights] = useState<boolean>(() =>
    typeof window === "undefined" ? true : storedReaderHighlights(),
  );

  useEffect(() => {
    try {
      localStorage.setItem(READER_HIGHLIGHTS_KEY, readerHighlights ? "on" : "off");
    } catch {
      // private mode: the choice holds for this visit
    }
  }, [readerHighlights]);

  useEffect(() => {
    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ ...appearance, v: APPEARANCE_VERSION }));
    } catch {
      // private mode: the choice holds for this visit
    }
  }, [appearance]);

  useEffect(() => {
    try {
      if (selectedId == null) localStorage.removeItem(LAST_DOC_KEY);
      else localStorage.setItem(LAST_DOC_KEY, String(selectedId));
    } catch {
      // private mode: the choice holds for this visit
    }
  }, [selectedId]);

  useEffect(() => {
    try {
      if (curioThreadId == null) localStorage.removeItem(LAST_CHAT_KEY);
      else localStorage.setItem(LAST_CHAT_KEY, String(curioThreadId));
    } catch {
      // private mode: the choice holds for this visit
    }
  }, [curioThreadId]);

  return {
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
    paletteOpen,
    setPaletteOpen,
    curioThreadId,
    setCurioThreadId,
    filter,
    setFilter,
    kind,
    setKind,
    browse,
    setBrowse,
    query,
    setQuery,
    appearance,
    setAppearance,
    readerHighlights,
    setReaderHighlights,
  };
}
