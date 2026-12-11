"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowSquareOut,
  Check,
  Copy,
  DotsSixVertical,
  LinkSimple,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Sparkle,
  Trash,
} from "@phosphor-icons/react";
import { Reorder, motion, useDragControls } from "motion/react";
import { Button } from "@curio/ui/components/button";
import { Input } from "@curio/ui/components/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@curio/ui/components/ui/dialog";
import { cn } from "@curio/ui/lib/utils";
import { SiteIcon } from "@/components/SiteIcon";
import { useLocal } from "@/local/provider";
import { useLibraryItems } from "@/local/items";
import { useEditList, useListCopySuggestion, useMyList, usePublishList, useShareList } from "@/data/queries";
import { ShareRecipients } from "./ShareRecipients";
import type { ListInput, ListItemInput, MyList } from "@/data/api";

/**
 * A list — one screen, and the easiest thing in the app.
 *
 * The whole screen is the list: a title, a description, and the pieces in
 * reading order. There is no profile step and no handle to choose — the handle
 * is derived from the display name on the first save and lives on the profile
 * page afterwards. The screen makes a list; the audience is the choice at the
 * bottom. Publish makes it public, Share keeps it to a link and named readers.
 * Neither is a commitment either; the list can be edited, unshared or taken
 * down later and the public link keeps working.
 *
 * Two zones, and they are different kinds of thing. The tray is the artifact
 * being built: ordered, draggable, with a note per piece. The library below is
 * the source: one tap adds a piece, the badge on the right is its place in the
 * reading order. The order you tap is the order it reads in.
 *
 * The title and description arrive on their own. A topic-derived title is there
 * the moment the first piece is picked; a quiet model call then writes a better
 * pair from the pieces' own summaries and topics, and replaces the fields only
 * if the reader has not typed in them.
 */

interface PickedItem {
  key: string;
  documentId: number | null;
  externalId?: string;
  kind: string;
  title: string;
  url: string | null;
  site: string;
  author: string;
  note: string;
}

function keyOf(item: { documentId?: number | null; externalId?: string; title: string }): string {
  return item.documentId != null
    ? `d:${item.documentId}`
    : item.externalId
      ? `x:${item.externalId}`
      : `t:${item.title}`;
}

function toPicked(item: ListItemInput): PickedItem {
  return {
    key: keyOf(item),
    documentId: item.documentId ?? null,
    externalId: item.externalId,
    kind: item.kind ?? "article",
    title: item.title,
    url: item.url ?? null,
    site: item.site ?? "",
    author: item.author ?? "",
    note: item.note ?? "",
  };
}

function hostOf(url: string | null): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/** The source line: a publication beats an author, the kind is the fallback. */
function sourceOf(item: {
  site: string;
  author: string;
  kind: string;
  url: string | null;
}): string {
  return item.site || item.author || hostOf(item.url) || item.kind;
}

/** The favicon a list row is scannable by, the same one the library uses. */
function Favicon({ url, kind }: { url: string | null; kind: string }) {
  const host = hostOf(url);
  if (!host) {
    return (
      <span className="grid h-5 w-5 flex-none place-items-center rounded-[var(--radius-sm)] bg-muted text-[10px] font-semibold uppercase text-muted-foreground">
        {kind[0] ?? "?"}
      </span>
    );
  }
  return <SiteIcon host={host} className="h-5 w-5" />;
}

export function PublishListDialog({
  open,
  onOpenChange,
  initialTitle,
  initialItems,
  editing,
  initialShare = false,
  onOpenLibrary,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Prefilled from a topic: the topic is the title and its documents are the members. */
  initialTitle?: string;
  initialItems?: ListItemInput[];
  /** An existing list to edit. */
  editing?: MyList | null;
  /** Opened to share rather than publish, so Share is the loud action. */
  initialShare?: boolean;
  onOpenLibrary?: () => void;
}) {
  const { db } = useLocal();
  const localItems = useLibraryItems(db, {});
  const publish = usePublishList();
  const edit = useEditList();
  const share = useShareList();
  const existing = useMyList(editing?.id ?? null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<PickedItem[]>([]);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    listId: number;
    url: string;
    path: string;
    handle: string;
    shared: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const titleTouched = useRef(false);
  const descriptionTouched = useRef(false);
  /** Once the model has named the list, the topic title stops standing in. */
  const modelSuggested = useRef(false);

  // Reset when the dialog opens, from whatever it was opened with.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setResult(null);
    setCopied(false);
    setFilter("");
    titleTouched.current = Boolean(initialTitle) || Boolean(editing);
    descriptionTouched.current = false;
    modelSuggested.current = false;
    setTitle(initialTitle ?? editing?.title ?? "");
    setDescription(editing?.description ?? "");
    setPicked((initialItems ?? []).map(toPicked));
    // `user` is stable for the life of the session; the rest are the inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTitle, editing?.id]);

  // When editing, load the pieces once they arrive.
  useEffect(() => {
    if (!open || !editing || !existing.data) return;
    setPicked(existing.data.items.map(toPicked));
    setTitle(existing.data.list.title);
    setDescription(existing.data.list.description);
    titleTouched.current = true;
    descriptionTouched.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id, existing.data]);

  // The title is suggested from the most common topic among the picked pieces,
  // so the field is usually already right.
  useEffect(() => {
    if (titleTouched.current || modelSuggested.current || picked.length === 0) return;
    const counts = new Map<string, number>();
    for (const item of picked) {
      const row = localItems?.find((candidate) => candidate.id === item.documentId);
      for (const topic of row?.topics ?? []) counts.set(topic, (counts.get(topic) ?? 0) + 1);
    }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) setTitle(best[0].replace(/\b\w/g, (c) => c.toUpperCase()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked.length]);

  /**
   * The hidden suggestion. The topic title above is instant; this is the better
   * one. The picked set is debounced so a run of taps costs one call, and the
   * answer fills only the fields the reader has not typed in.
   */
  const pickedIds = picked.map((item) => item.documentId).filter((id): id is number => id != null);
  const pickedKey = pickedIds.join(",");
  const [suggestIds, setSuggestIds] = useState<number[]>([]);
  useEffect(() => {
    const timer = setTimeout(() => setSuggestIds(pickedIds), 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedKey]);
  const suggestion = useListCopySuggestion(suggestIds, open);
  // `open` is in the deps on purpose. A cached answer is already here the moment
  // the dialog opens, and without it the effect would never run for it — the
  // fields would sit empty beside a suggestion that had already arrived.
  useEffect(() => {
    if (!open) return;
    const data = suggestion.data;
    if (!data) return;
    modelSuggested.current = true;
    if (!titleTouched.current && data.title) setTitle(data.title);
    if (!descriptionTouched.current && data.description) setDescription(data.description);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, suggestion.data]);

  const orderOf = useMemo(() => {
    const map = new Map<string, number>();
    picked.forEach((item, index) => map.set(item.key, index + 1));
    return map;
  }, [picked]);

  const candidates = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return (localItems ?? [])
      .filter((row) => row.readState !== "archived")
      .filter((row) =>
        query ? `${row.title} ${row.site} ${row.url ?? ""}`.toLowerCase().includes(query) : true,
      )
      .slice(0, 80);
  }, [localItems, filter]);

  function toggle(item: {
    id: number;
    externalId: string;
    kind: string;
    title: string;
    url: string | null;
    site: string;
    author: string;
  }) {
    const key = `d:${item.id}`;
    setPicked((current) =>
      current.some((row) => row.key === key)
        ? current.filter((row) => row.key !== key)
        : [
            ...current,
            {
              key,
              documentId: item.id,
              externalId: item.externalId,
              kind: item.kind,
              title: item.title || item.url || "Untitled",
              url: item.url,
              site: item.site,
              author: item.author,
              note: "",
            },
          ],
    );
  }

  function move(from: number, to: number) {
    setPicked((current) => {
      if (to < 0 || to >= current.length || from === to) return current;
      const next = [...current];
      const [row] = next.splice(from, 1);
      next.splice(to, 0, row!);
      return next;
    });
  }

  function setNote(key: string, note: string) {
    setPicked((current) => current.map((row) => (row.key === key ? { ...row, note } : row)));
  }

  async function submit(mode: "publish" | "share") {
    setError(null);
    const cleanTitle = title.trim();
    if (picked.length === 0) {
      setError("Pick at least one piece from your library.");
      return;
    }
    if (!cleanTitle) {
      setError("Give the list a title.");
      return;
    }
    const body: ListInput = {
      title: cleanTitle,
      description: description.trim(),
      items: picked.map((row) => ({
        documentId: row.documentId,
        externalId: row.externalId,
        kind: row.kind,
        title: row.title,
        url: row.url,
        site: row.site,
        author: row.author,
        note: row.note.trim(),
      })),
      // Publish is public. Share is private, unless the list is already public:
      // sharing a live list must not quietly take its page down.
      published: mode === "publish" ? true : (editing?.published ?? false),
    };
    try {
      const saved = editing
        ? await edit.mutateAsync({ id: editing.id, body })
        : await publish.mutateAsync(body);

      // Sharing saves first, so the list exists and has an id, then mints the
      // link. Publishing only needs the public address it already returned.
      const link =
        mode === "share" ? await share.mutateAsync({ id: saved.list.id }) : { url: saved.url };
      const absolute = `${window.location.origin}${link.url}`;
      setResult({
        listId: saved.list.id,
        url: absolute,
        path: link.url,
        handle: saved.handle,
        shared: mode === "share",
      });
      void navigator.clipboard.writeText(absolute).then(
        () => setCopied(true),
        () => setCopied(false),
      );
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : mode === "share"
            ? "Could not share the list. Try again."
            : "Could not publish the list. Try again.",
      );
    }
  }

  const publishing = publish.isPending || edit.isPending;
  const busy = publishing || share.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(90dvh,780px)] w-[min(94vw,900px)] max-w-none flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 px-5 pb-3 pt-4">
          <DialogTitle className="type-heading">
            {result
              ? result.shared
                ? "Shared"
                : "Published"
              : editing
                ? "Edit list"
                : initialShare
                  ? "Share a list"
                  : "New list"}
          </DialogTitle>
          <DialogDescription className="type-caption">
            {result
              ? result.shared
                ? "The private link is copied. Only people you send it to can open the list."
                : "The link is copied. Send it to someone."
              : "Pick the pieces, put them in reading order, and add a note if you want."}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <PublishedView
            listId={result.listId}
            url={result.url}
            path={result.path}
            shared={result.shared}
            handle={result.handle}
            copied={copied}
            onCopy={() =>
              void navigator.clipboard.writeText(result.url).then(() => setCopied(true))
            }
            onOpenLibrary={onOpenLibrary}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <>
            {/* Two columns on a desk, one scroll on a phone. The left is the
                artifact: fields, then the tray in its own scroll, so a long list
                never squeezes the library. The right is the source, full height.
                One scroll per column means the pointer is always over the thing
                that scrolls. */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
              {/* The artifact: what the reader is building. */}
              <div className="flex min-w-0 flex-col md:min-h-0 md:w-[42%] md:flex-none md:border-r md:border-border">
                {/* The list's own fields. No handle, no profile step. */}
                <div className="shrink-0 px-5 pb-3 pt-1">
                  <div className="flex flex-col gap-2.5">
                    <div>
                      <label htmlFor="publish-title" className="type-label">
                        Title
                      </label>
                      <Input
                        id="publish-title"
                        value={title}
                        onChange={(event) => {
                          titleTouched.current = true;
                          setTitle(event.target.value);
                        }}
                        placeholder="Attention and reading"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor="publish-description" className="type-label">
                        Description{" "}
                        <span className="normal-case tracking-normal text-faint-foreground">
                          optional
                        </span>
                      </label>
                      <Input
                        id="publish-description"
                        value={description}
                        onChange={(event) => {
                          descriptionTouched.current = true;
                          setDescription(event.target.value);
                        }}
                        placeholder="What I have read about paying attention."
                        className="mt-1"
                      />
                    </div>
                    {/* The suggestion's one visible trace. The line is always
                        there, so the tray below never jumps when it changes. */}
                    <p
                      aria-live="polite"
                      className="type-meta flex h-4 items-center gap-1.5 text-faint-foreground"
                    >
                      {suggestion.isFetching && suggestIds.length > 0 ? (
                        <>
                          <Sparkle className="h-3 w-3" weight="fill" />
                          Suggesting a title and description…
                        </>
                      ) : null}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-2">
                  <h3 className="type-label">Your list</h3>
                  <div className="flex items-center gap-2.5">
                    <span className="type-meta tabular-nums text-faint-foreground">
                      {picked.length} {picked.length === 1 ? "piece" : "pieces"}
                    </span>
                    {picked.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setPicked([])}
                        className="type-meta text-faint-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* `layoutScroll` keeps the reorder math honest inside the
                    column's own scroll container. */}
                <motion.div
                  layoutScroll
                  className="scroll-contain min-w-0 px-5 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto"
                >
                  {picked.length === 0 ? (
                    <EmptyTray />
                  ) : (
                    <Reorder.Group
                      axis="y"
                      values={picked.map((item) => item.key)}
                      onReorder={(keys) =>
                        setPicked((current) =>
                          keys
                            .map((key) => current.find((row) => row.key === key))
                            .filter((row): row is PickedItem => Boolean(row)),
                        )
                      }
                      className="flex flex-col gap-1.5"
                    >
                      {picked.map((item, index) => (
                        <PickedRow
                          key={item.key}
                          item={item}
                          index={index}
                          count={picked.length}
                          onNote={(note) => setNote(item.key, note)}
                          onRemove={() =>
                            setPicked((rows) => rows.filter((r) => r.key !== item.key))
                          }
                          onMove={(to) => move(index, to)}
                        />
                      ))}
                    </Reorder.Group>
                  )}
                </motion.div>
              </div>

              {/* The source: one tap per piece, numbered in place. */}
              <div className="flex min-w-0 flex-col border-t border-border md:min-h-0 md:flex-1 md:border-t-0">
                <div className="shrink-0 px-5 pb-2 pt-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="type-label">Add from your library</h3>
                    <span className="type-meta tabular-nums text-faint-foreground">
                      {filter.trim() ? `${candidates.length} shown` : `${candidates.length} items`}
                    </span>
                  </div>
                  <div className="relative mt-2">
                    <MagnifyingGlass className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint-foreground" />
                    <Input
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                      placeholder="Search your library"
                      aria-label="Search your library"
                      className="h-8 pl-8"
                    />
                  </div>
                </div>
                <div className="scroll-contain min-w-0 px-3 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto">
                  {localItems === undefined ? (
                    <p className="type-caption px-2 py-4 text-faint-foreground">Reading…</p>
                  ) : candidates.length === 0 ? (
                    <p className="type-caption px-2 py-4 text-faint-foreground">
                      {filter.trim()
                        ? "Nothing matched. Try a different word."
                        : "Your library is empty. Add a link first, then publish it."}
                    </p>
                  ) : (
                    <div className="flex min-w-0 flex-col gap-1">
                      {candidates.map((row) => {
                        const key = `d:${row.id}`;
                        const checked = orderOf.has(key);
                        return (
                          <button
                            key={row.id}
                            type="button"
                            onClick={() => toggle(row)}
                            aria-pressed={checked}
                            aria-label={`${checked ? "Remove" : "Add"} ${row.title || row.url || "Untitled"}`}
                            className={cn(
                              "group flex w-full min-w-0 items-center gap-2.5 rounded-[var(--radius-row)] px-2 py-2 text-left transition-colors",
                              checked ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.04]",
                            )}
                          >
                            <Favicon url={row.url} kind={row.kind} />
                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  "type-body fade-truncate block",
                                  checked ? "text-foreground" : "text-foreground/90",
                                )}
                              >
                                {row.title || row.url || "Untitled"}
                              </span>
                              <span className="type-meta block truncate text-faint-foreground">
                                {sourceOf(row)}
                              </span>
                            </span>
                            {/* The badge is the piece's place in the reading
                                order, so the list is legible while you build it. */}
                            <span
                              className={cn(
                                "grid h-6 w-6 flex-none place-items-center rounded-full text-[11px] font-semibold tabular-nums transition-colors",
                                checked
                                  ? "bg-foreground text-background"
                                  : "border border-border text-faint-foreground group-hover:border-foreground/30 group-hover:text-foreground",
                              )}
                            >
                              {checked ? (
                                orderOf.get(key)
                              ) : (
                                <Plus className="h-3.5 w-3.5" weight="bold" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0 border-t border-border px-5 py-3">
              {error ? (
                <p role="alert" className="type-caption mb-2 text-destructive">
                  {error}
                </p>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <p className="type-meta text-faint-foreground">
                  Publish for everyone, or share with one reader.
                </p>
                <div className="flex flex-none items-center gap-2">
                  <Button
                    variant={initialShare ? "outline" : "default"}
                    onClick={() => void submit("publish")}
                    disabled={busy}
                  >
                    {publishing ? "Publishing…" : editing ? "Save changes" : "Publish"}
                  </Button>
                  <Button
                    variant={initialShare ? "default" : "outline"}
                    onClick={() => void submit("share")}
                    disabled={busy}
                  >
                    <LinkSimple className="h-3.5 w-3.5" />
                    {share.isPending ? "Sharing…" : "Share"}
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The tray before anything is in it: a place for the first piece. */
function EmptyTray() {
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-border px-3.5 py-3.5">
      <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-muted text-faint-foreground">
        <Plus className="h-4 w-4" weight="bold" />
      </span>
      <span className="min-w-0">
        <span className="type-body block text-muted-foreground">Nothing picked yet</span>
        <span className="type-meta block text-faint-foreground">
          Tap a piece below. The order you tap is the reading order.
        </span>
      </span>
    </div>
  );
}

/**
 * One picked piece.
 *
 * The drag handle reorders by pointer or by the arrow keys, and the note is a
 * quiet line that only becomes a field when there is one to write — an empty
 * input on every row is noise.
 */
function PickedRow({
  item,
  index,
  count,
  onNote,
  onRemove,
  onMove,
}: {
  item: PickedItem;
  index: number;
  count: number;
  onNote: (note: string) => void;
  onRemove: () => void;
  onMove: (to: number) => void;
}) {
  const controls = useDragControls();
  const [writing, setWriting] = useState(Boolean(item.note));

  return (
    <Reorder.Item
      value={item.key}
      // Drag only from the handle, so the note field and the remove button stay
      // fully usable while the row is draggable.
      dragListener={false}
      dragControls={controls}
      whileDrag={{ scale: 1.015, zIndex: 10, boxShadow: "var(--shadow-popover)" }}
      className="group relative flex items-start gap-2.5 rounded-[var(--radius-card)] border border-border bg-card px-2.5 py-2.5"
    >
      <button
        type="button"
        onPointerDown={(event) => controls.start(event)}
        // The handle owns the gesture; the browser must not scroll it away.
        style={{ touchAction: "none" }}
        aria-label={`Reorder ${item.title}. Use the arrow keys to move it.`}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") {
            event.preventDefault();
            onMove(index - 1);
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            onMove(index + 1);
          }
        }}
        className="mt-[3px] grid h-5 w-4 flex-none cursor-grab place-items-center rounded-[var(--radius-sm)] text-faint-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none active:cursor-grabbing"
      >
        <DotsSixVertical className="h-4 w-4" weight="bold" />
      </button>

      <span className="type-meta mt-[5px] w-3.5 flex-none text-right tabular-nums text-faint-foreground">
        {index + 1}
      </span>

      <span className="min-w-0 flex-1">
        <span className="type-body block text-pretty text-foreground">{item.title}</span>
        <span className="type-meta mt-px block truncate text-faint-foreground">
          {sourceOf(item)}
        </span>

        {writing ? (
          <input
            autoFocus={!item.note}
            value={item.note}
            onChange={(event) => onNote(event.target.value)}
            onBlur={() => {
              if (!item.note.trim()) setWriting(false);
            }}
            placeholder="Add a note"
            aria-label={`Note for ${item.title}`}
            maxLength={280}
            className="type-meta mt-1.5 w-full border-b border-transparent bg-transparent pb-0.5 text-foreground placeholder:text-faint-foreground/70 focus:border-border focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setWriting(true)}
            className="type-meta mt-1.5 flex items-center gap-1 text-faint-foreground transition-colors hover:text-foreground"
          >
            <PencilSimple className="h-3 w-3" />
            Add a note
          </button>
        )}
      </span>

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${item.title}`}
        className="mt-[3px] grid h-5 w-5 flex-none place-items-center rounded-[var(--radius-control)] text-faint-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
      >
        <Trash className="h-3.5 w-3.5" />
      </button>
      <span className="sr-only">
        {index + 1} of {count}
      </span>
    </Reorder.Item>
  );
}

/** The next thing the reader wants is to send it somewhere. */
function PublishedView({
  listId,
  url,
  path,
  shared,
  handle,
  copied,
  onCopy,
  onOpenLibrary,
  onClose,
}: {
  listId: number;
  url: string;
  path: string;
  shared: boolean;
  handle: string;
  copied: boolean;
  onCopy: () => void;
  onOpenLibrary?: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 px-5 py-5">
      <div className="flex items-center gap-2 rounded-[var(--radius-card)] border border-border bg-card p-3">
        <span className="type-body min-w-0 flex-1 truncate font-mono text-foreground">{url}</span>
        <button
          type="button"
          onClick={onCopy}
          aria-label="Copy the link"
          className="grid h-7 w-7 flex-none place-items-center rounded-[var(--radius-control)] text-muted-foreground transition-colors hover:bg-[var(--hover)] hover:text-foreground"
        >
          {copied ? <Check className="h-4 w-4" weight="bold" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
      <p className="type-meta text-faint-foreground">
        {shared ? "Shared as" : "Published as"}{" "}
        <span className="text-foreground">@{handle}</span>.{" "}
        {shared
          ? "Only people with this link can open it."
          : "Change the handle on your profile."}
      </p>

      {shared ? <ShareRecipients listId={listId} /> : null}
      <div className="flex items-center gap-2">
        <Button asChild className="gap-1.5">
          <a href={path} target="_blank" rel="noreferrer">
            {shared ? "Open the shared list" : "View list"}
            <ArrowSquareOut className="h-3.5 w-3.5" />
          </a>
        </Button>
        {onOpenLibrary ? (
          <Button variant="ghost" onClick={onOpenLibrary}>
            Back to the library
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onClose} className="ml-auto">
          Done
        </Button>
      </div>
    </div>
  );
}
