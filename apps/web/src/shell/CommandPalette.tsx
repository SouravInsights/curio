"use client";

import { useRef, useState, type ChangeEvent, type RefObject } from "react";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@curio/ui/components/ui/command";
import {
  Archive,
  ArrowCounterClockwise,
  ArrowSquareOut,
  BookOpen,
  CheckCircle,
  CornersOut,
  Keyboard,
  MagnifyingGlass,
  Moon,
  Plus,
  Sparkle,
  Star,
  Sun,
} from "@phosphor-icons/react";
import { Curio } from "@curio/ui/components/curio/mascot";
import { keyFor } from "@/shell/shortcuts";
import type { LibraryItem } from "@/data/api";
import type { ReaderDoc } from "@/local/items";
import { CAPABILITIES } from "@/agent/Actions";

/**
 * The command palette: **contextual and flat**.
 *
 * - The header says what the commands apply to — the document you are in, not
 *   the app's name.
 * - The field is the largest thing in the panel.
 * - Rows are tall and there are no group headings. A palette with headings is a
 *   menu; this is a command line.
 * - Keys are single letters on the right. Every one of them is bound in `Shell`,
 *   because a hint for a key that does nothing is a lie.
 *
 * This is only the palette's body — the dialog chrome, the size, and the
 * morph into the keymap sheet are `CommandSurface`'s. "Keyboard shortcuts"
 * therefore does not close anything; it asks the surface to change shape.
 * The query lives and dies with the view: it survives a round trip to the
 * keymap and is gone once the surface has closed.
 */
export function CommandPalette({
  doc,
  documents,
  dark,
  inputRef,
  onOpenDocument,
  onAddLink,
  onImportBook,
  onSearch,
  onArchive,
  onToggleFavorite,
  onMarkRead,
  onToggleAsk,
  onRunCapability,
  onUndo,
  onToggleFocus,
  onToggleTheme,
  onClose,
  onOpenShortcuts,
}: {
  /** What the commands apply to. Null when nothing is open. */
  doc: ReaderDoc | null;
  documents: LibraryItem[];
  dark: boolean;
  /** The surface focuses the field when it morphs back from the keymap. */
  inputRef?: RefObject<HTMLInputElement | null>;
  onOpenDocument: (id: number) => void;
  onAddLink: (url: string) => Promise<void> | void;
  onImportBook: (file: File) => Promise<void> | void;
  onSearch: () => void;
  onArchive: () => void;
  onToggleFavorite: () => void;
  onMarkRead: () => void;
  onToggleAsk: () => void;
  onRunCapability: (prompt: string) => void;
  onUndo: () => void;
  onToggleFocus: () => void;
  onToggleTheme: () => void;
  onClose: () => void;
  onOpenShortcuts: () => void;
}) {
  const [query, setQuery] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // The picker opens over the palette, so the palette stays open until a file
  // is chosen. Closing first would unmount the input the click needs.
  function pickBook() {
    fileRef.current?.click();
  }

  function bookChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    onClose();
    void onImportBook(file);
  }

  const trimmed = query.trim();
  const looksLikeLink =
    /^https?:\/\//i.test(trimmed) || (/^[\w-]+(\.[\w-]+)+/.test(trimmed) && !trimmed.includes(" "));

  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };

  async function addLink() {
    if (!trimmed) return;
    // Close at once: the pending row in the list and the reader's loading screen
    // are the feedback, and a palette sitting on top of them hides both.
    onClose();
    await onAddLink(trimmed);
  }

  const host = (() => {
    try {
      return doc?.url ? new URL(doc.url).hostname : null;
    } catch {
      return null;
    }
  })();

  return (
    <Command className="h-full">
      <input
        ref={fileRef}
        type="file"
        accept=".epub,application/epub+zip"
        className="hidden"
        onChange={bookChosen}
      />
      {/* What these commands apply to. */}
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-[color:var(--field-line)] px-5">
        {host ? (
          <img
            src={`https://www.google.com/s2/favicons?sz=64&domain=${host}`}
            alt=""
            className="h-4 w-4 flex-none rounded-[var(--radius-sm)]"
          />
        ) : (
          <span className="flex-none text-green-600 dark:text-green-500">
            <Curio size={18} still />
          </span>
        )}
        <span className="type-body truncate text-foreground">
          {doc ? doc.title || doc.url : "Curio"}
        </span>
      </div>

      <CommandInput
        ref={inputRef}
        value={query}
        onValueChange={setQuery}
        placeholder="Type a command or search…"
      />

      <CommandList className="max-h-none min-h-0 flex-1">
        <CommandEmpty>Nothing matched.</CommandEmpty>

        {looksLikeLink ? (
          <CommandItem value={`add:${trimmed}`} onSelect={() => void addLink()}>
            <Plus />
            <span className="truncate">Add {trimmed}</span>
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
        ) : null}

        {/* A book arrives as a file, not a link, so it has its own row. */}
        <CommandItem value="import a book epub" onSelect={pickBook}>
          <BookOpen />
          Import a book
          <CommandShortcut>EPUB</CommandShortcut>
        </CommandItem>

        {/* The open document's own commands come first. */}
        {doc ? (
          <>
            <CommandItem onSelect={run(onToggleFavorite)}>
              <Star weight={doc.favorite ? "fill" : "regular"} />
              {doc.favorite ? "Unstar" : "Star"}
              <CommandShortcut>{keyFor("star")}</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={run(onMarkRead)}>
              <CheckCircle weight={doc.readState === "read" ? "fill" : "regular"} />
              {doc.readState === "read" ? "Mark as unread" : "Mark as read"}
              <CommandShortcut>{keyFor("read")}</CommandShortcut>
            </CommandItem>
            {doc.url ? (
              <CommandItem
                onSelect={run(() => window.open(doc.url ?? "", "_blank", "noreferrer"))}
              >
                <ArrowSquareOut />
                Open original
                <CommandShortcut>{keyFor("open")}</CommandShortcut>
              </CommandItem>
            ) : null}
            <CommandItem onSelect={run(onArchive)}>
              <Archive />
              {doc.readState === "archived" ? "Unarchive" : "Archive"}
              <CommandShortcut>{keyFor("archive")}</CommandShortcut>
            </CommandItem>
          </>
        ) : null}

        <CommandItem onSelect={run(onSearch)}>
          <MagnifyingGlass />
          Search the library
          <CommandShortcut>/</CommandShortcut>
        </CommandItem>
        <CommandItem onSelect={run(onToggleAsk)}>
          <Sparkle />
          Ask Curio
          <CommandShortcut>{keyFor("ask")}</CommandShortcut>
        </CommandItem>
        <CommandItem onSelect={run(onUndo)}>
          <ArrowCounterClockwise />
          Undo the last change
          <CommandShortcut>{keyFor("undo")}</CommandShortcut>
        </CommandItem>
        {/* The agent's jobs, reachable from anywhere the palette opens. Pick one
            and it opens the Ask page on a new conversation and runs it. */}
        {CAPABILITIES.map(({ Icon, label, prompt }) => (
          <CommandItem
            key={label}
            value={`curio ${label} ${prompt}`}
            onSelect={run(() => onRunCapability(prompt))}
          >
            <Icon />
            <span className="truncate">Curio: {label}</span>
          </CommandItem>
        ))}
        <CommandItem onSelect={run(onToggleFocus)}>
          <CornersOut />
          Focus mode
          <CommandShortcut>{keyFor("focus")}</CommandShortcut>
        </CommandItem>
        <CommandItem onSelect={run(onToggleTheme)}>
          {dark ? <Sun /> : <Moon />}
          {dark ? "Light theme" : "Dark theme"}
          <CommandShortcut>{keyFor("theme")}</CommandShortcut>
        </CommandItem>
        {/* The one row that stays: the palette trades shapes instead of
            closing — see `CommandSurface`. */}
        <CommandItem onSelect={onOpenShortcuts}>
          <Keyboard />
          Keyboard shortcuts
          <CommandShortcut>{keyFor("help")}</CommandShortcut>
        </CommandItem>

        {/* Recent reading, only when there is no document in context. */}
        {!doc
          ? documents.slice(0, 8).map((item) => (
              <CommandItem
                key={item.id}
                value={`${item.title} ${item.url ?? ""}`}
                onSelect={run(() => onOpenDocument(item.id))}
              >
                <ArrowSquareOut />
                <span className="truncate">{item.title || item.url || "Untitled"}</span>
                {/* A kind is a tag, not a key — caption ink, no cap. */}
                <span className="type-caption ml-auto shrink-0">{item.kind}</span>
              </CommandItem>
            ))
          : null}
      </CommandList>
    </Command>
  );
}
