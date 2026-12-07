"use client";

import { useEffect, useRef } from "react";
import { useState } from "react";
import { useMemo } from "react";
import {
  ArrowLeft,
  Archive,
  ArrowSquareOut,
  ArrowUUpLeft,
  ChatCircleDots,
  CheckCircle,
  CornersOut,
  DotsThree,
  ListBullets,
  Star,
  UsersThree,
} from "@phosphor-icons/react";
import { Kbd } from "@curio/ui/components/ui/kbd";
import { cn } from "@curio/ui/lib/utils";
import { TOOLBAR_ACTIVE, TOOLBAR_BUTTON } from "./toolbar";
import { keyFor } from "@/shell/shortcuts";
import type { LocalAnnotation, UndoRow } from "@/local/db";
import type { ReaderDoc } from "@/local/items";
import { Highlight, type CreatePayload, type ReaderMark } from "@curio/ui/components/highlight/highlight";
import type { ReaderHighlight } from "@/data/api";
import { Button } from "@curio/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@curio/ui/components/ui/popover";
import { Sheet, SheetContent, SheetTrigger } from "@curio/ui/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@curio/ui/components/tooltip";
import { Markdown } from "./Markdown";
import { Skeleton, SkeletonGroup, ShimmerText } from "@/shell/Skeleton";
import {
  ReaderAppearance,
  appearanceStyle,
  withDefaults,
  type Appearance,
} from "./ReaderAppearance";
import { UndoHistoryButton } from "./UndoHistoryButton";
import { useBookSections } from "@/data/queries";
import { useBook } from "./use-book";
import { BookContents } from "./BookContents";
import { BookNav } from "./BookNav";
import { BookStage } from "./BookStage";

/** One button in the reader toolbar. `active` paints the on state. */
function toolbarButton(active = false) {
  return cn(TOOLBAR_BUTTON, active && TOOLBAR_ACTIVE);
}

/**
 * The reading surface.
 *
 * The highlight system is the `Highlight` component, mounted as a sibling of
 * the element it scans and never inside it, so the engine's own live region
 * does not end up in the paragraph list.
 */
export function Reader({
  doc,
  bodyLoading = false,
  bodyError = false,
  annotations,
  onCreate,
  onRecolor,
  onDelete,
  onShareQuote,
  onArchive,
  onUnarchive,
  onMarkRead,
  onToggleFavorite,
  appearance,
  onAppearance,
  onBack,
  renderToolbar = true,
  readerHighlights = [],
  onToggleReaderHighlights,
  loading = false,
  pendingUrl = null,
  loadingTitle = null,
  onProgress,
}: {
  doc: ReaderDoc | null;
  /** The body is being read from cache or fetched; the header can render first. */
  bodyLoading?: boolean;
  /** The body is neither cached nor reachable — offline, most likely. */
  bodyError?: boolean;
  /** The document's marks, read from the local store, not the fetch. */
  annotations: LocalAnnotation[];
  onCreate: (payload: CreatePayload) => Promise<string | null>;
  onRecolor: (clientId: string, hue: number) => void;
  onDelete: (clientId: string) => void;
  onShareQuote: (payload: { quote: string; context: string }) => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onMarkRead: () => void;
  onToggleFavorite: () => void;
  appearance: Appearance;
  onAppearance: (value: Appearance) => void;
  /** Mobile only: return to the list. */
  onBack?: () => void;
  /** What other readers marked in this document. Server-computed, not local. */
  readerHighlights?: ReaderHighlight[];
  onToggleReaderHighlights?: () => void;
  /**
   * Whether the pane draws its own floating toolbar. Desktop sets this false
   * and the shell renders `ReaderToolbar` in the content header instead; the
   * phone has no header, so it keeps the floating row.
   */
  renderToolbar?: boolean;
  /** The document request is in flight and nothing is cached yet. */
  loading?: boolean;
  /** The title already known from the list, so the loading title can shimmer. */
  loadingTitle?: string | null;
  /** A link being read right now, when nothing is open to show it in. */
  pendingUrl?: string | null;
  /** How far the reader has scrolled, 0–100. Called on scroll; the caller debounces. */
  onProgress?: (percent: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const restoredFor = useRef<number | null>(null);
  const [contentsOpen, setContentsOpen] = useState(false);

  // Session ids for the reader layer. They never leave this component, so a
  // position in the list is identity enough.
  const readerMarks = useMemo<ReaderMark[]>(
    () =>
      readerHighlights.map((mark, index) => ({
        id: index + 1,
        quote: mark.quote,
        occurrence: mark.occurrence,
        readers: mark.readers,
        handles: mark.handles,
      })),
    [readerHighlights],
  );

  // A book is read chapter by chapter: one chapter's text at a time, with its
  // own contents and the way to the chapters either side.
  const isBook = doc?.kind === "book";
  const { data: sections = [] } = useBookSections(doc?.id ?? null, isBook === true);
  const book = useBook(doc?.markdown ?? "", sections, doc?.readProgress ?? 0, doc?.id ?? 0);
  const bookReady = isBook === true && sections.length > 0;

  // Resume where the reader left off — once per document, after the text lays
  // out. A progress of 0 is "never opened", and 99+ is "done", so neither jumps.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const percent = doc?.readProgress ?? 0;
    if (!scroller || !doc || !doc.markdown || restoredFor.current === doc.id) return;
    restoredFor.current = doc.id;
    // A book opens at the chapter the reader left off in, not partway down it.
    if (doc.kind === "book") return;
    if (percent <= 0 || percent >= 99) return;
    const raf = requestAnimationFrame(() => {
      const max = scroller.scrollHeight - scroller.clientHeight;
      if (max > 0) scroller.scrollTop = (percent / 100) * max;
    });
    return () => cancelAnimationFrame(raf);
  }, [doc]);

  // A chapter opens at its top, whether it was picked from the contents or
  // reached from the chapter before it. A book pages, so this is the article's
  // own resume; the book's is its page.
  useEffect(() => {
    if (bookReady) return;
    if (doc) scrollerRef.current?.scrollTo({ top: 0 });
  }, [book.index, bookReady, doc]);

  function handleScroll() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const max = scroller.scrollHeight - scroller.clientHeight;
    const within = max <= 0 ? 1 : scroller.scrollTop / max;
    // A book's position is a place in the whole book, not in the chapter on
    // screen: the chapter it is in, plus how far through that chapter it is.
    const overall =
      bookReady && book.current && book.total > 0
        ? (book.current.startLine - 1 + within * (book.current.endLine - book.current.startLine + 1)) /
          book.total
        : within;
    const fraction = Math.min(1, Math.max(0, overall));
    // The bar is written straight to the DOM: a scroll is not a React render.
    if (progressRef.current) progressRef.current.style.transform = `scaleX(${fraction})`;
    if (onProgress) onProgress(Math.round(fraction * 100));
  }

  if (pendingUrl) return <ReaderLoading label={`Reading ${hostOf(pendingUrl)}…`} title={pendingUrl} />;
  if (loading) return <ReaderLoading label="Opening the document…" title={loadingTitle} />;

  if (!doc) {
    return (
      <section className="flex h-full min-w-0 items-center justify-center">
        <p className="type-caption">Pick something to read.</p>
      </section>
    );
  }

  // The header's two lines: where it came from (the source, with its favicon)
  // and what it costs you (the read time, when you saved it).
  const host = (() => {
    try {
      return doc.url ? new URL(doc.url).hostname.replace(/^www\./, "") : "";
    } catch {
      return "";
    }
  })();
  const readMinutes = doc.wordCount ? Math.max(1, Math.round(doc.wordCount / 200)) : null;
  const saved = doc.addedAt
    ? `saved ${new Date(doc.addedAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`
    : null;
  const meta = [doc.author, readMinutes ? `${readMinutes} min read` : null, saved]
    .filter(Boolean)
    .join(" · ");

  // The markdown usually opens with its own `# Title`, which we render from
  // metadata. Drop the duplicate rather than printing the title twice.
  const markdown = (doc.markdown ?? "").replace(/^#\s+(.+?)\s*\n+/, (match, text: string) =>
    text.trim().toLowerCase() === (doc.title ?? "").trim().toLowerCase() ? "" : match,
  );
  const body = bookReady ? book.text : markdown;
  const chapterMinutes = book.current?.wordCount
    ? Math.max(1, Math.round(book.current.wordCount / 220))
    : null;
  // A setting stored before the book fields existed still reads.
  const look = withDefaults(appearance);

  function openChapter(index: number) {
    book.open(index);
    scrollerRef.current?.scrollTo({ top: 0 });
  }

  // A book is turned, not scrolled. The article's column, its scroll progress
  // and its chapter tail do not apply, so a book leaves through its own door:
  // a header that says where you are, and a page under it.
  if (bookReady) {
    return (
      <section className="relative flex h-full min-w-0 flex-col bg-background">
        {renderToolbar ? (
          <div className="absolute right-4 top-4 z-20 flex items-center gap-1 rounded-[var(--radius-card)] border border-border/60 bg-background/85 p-1 backdrop-blur">
            <ReaderToolbar
              doc={doc}
              book
              onBack={onBack}
              onArchive={onArchive}
              onUnarchive={onUnarchive}
              onMarkRead={onMarkRead}
              onToggleFavorite={onToggleFavorite}
              appearance={look}
              onAppearance={onAppearance}
            />
          </div>
        ) : null}

        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border/60 px-6 py-4">
          <div className="min-w-0">
            <h1 className="type-heading min-w-0 truncate">{doc.title || doc.externalId}</h1>
            <p className="type-caption text-faint-foreground">
              {[
                doc.author || null,
                `Chapter ${book.index + 1} of ${book.count}`,
                chapterMinutes ? `~${chapterMinutes} min` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <Sheet open={contentsOpen} onOpenChange={setContentsOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="sm" className="shrink-0 gap-1.5 type-caption">
                <ListBullets className="h-4 w-4" />
                Contents
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="flex w-[min(22rem,88vw)] flex-col gap-0 p-0 sm:max-w-[22rem]"
            >
              <header className="flex shrink-0 flex-col gap-0.5 border-b border-border px-5 py-4 pr-12">
                <p className="type-heading min-w-0 truncate">{doc.title || doc.externalId}</p>
                <p className="type-caption text-faint-foreground">
                  Chapter {book.index + 1} of {book.count}
                </p>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <BookContents
                  sections={sections}
                  current={book.index}
                  onPick={(index) => {
                    book.open(index);
                    setContentsOpen(false);
                  }}
                />
              </div>
            </SheetContent>
          </Sheet>
        </header>

        <BookStage
          markdown={body}
          appearance={look}
          annotations={annotations}
          onCreate={onCreate}
          onRecolor={onRecolor}
          onDelete={onDelete}
          onShareQuote={onShareQuote}
          readerMarks={readerMarks}
          onToggleReaderHighlights={onToggleReaderHighlights}
          book={book}
          onProgress={onProgress}
        />
      </section>
    );
  }

  return (
    <section className="relative flex h-full min-w-0 flex-col bg-background">
      {/* Reading progress: 3px, no layout of its own, written on scroll. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px]">
        <div
          ref={progressRef}
          className="h-full origin-left scale-x-0 bg-foreground/25 transition-transform duration-100 ease-out"
        />
      </div>
      {renderToolbar ? (
        <div className="absolute right-4 top-4 z-10 flex items-center gap-1 rounded-[var(--radius-card)] border border-border/60 bg-background/85 p-1 backdrop-blur">
          <ReaderToolbar
            doc={doc}
            onBack={onBack}
            onArchive={onArchive}
            onUnarchive={onUnarchive}
            onMarkRead={onMarkRead}
            onToggleFavorite={onToggleFavorite}
            appearance={appearance}
            onAppearance={onAppearance}
          />
        </div>
      ) : null}

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="scroll-contain min-h-0 flex-1 overflow-y-auto"
      >
        <article
          data-book={bookReady ? "" : undefined}
          className="reader-prose prose prose-neutral mx-auto px-6 py-20 dark:prose-invert"
          style={{
            // The measure is the text column, so the cap carries the horizontal
            // padding (`px-6`) on top of it. Without this the column is 48px
            // narrower than the token says, and a title wraps early.
            maxWidth:
              appearance.width === "narrow"
                ? "calc(var(--measure-narrow) + 3rem)"
                : "calc(var(--measure) + 3rem)",
            ...appearanceStyle(appearance),
          }}
        >
          {/* Three things, in order: what it is, where it came from, what it
              costs. The title is the only large type; the source is the one
              link; the rest is faint. `not-prose` keeps the plugin's margins
              off the header — see the note on the article. */}
          <header className="not-prose border-b border-border/60 pb-4">
            {bookReady ? (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h1 className="reader-title m-0" data-width={appearance.width}>
                    {doc.title || doc.externalId}
                  </h1>
                  <p className="mb-0 mt-1 type-caption text-faint-foreground">
                    {[
                      doc.author || null,
                      `Chapter ${book.index + 1} of ${book.count}`,
                      chapterMinutes ? `~${chapterMinutes} min` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <Sheet open={contentsOpen} onOpenChange={setContentsOpen}>
                  <SheetTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-1 shrink-0 gap-1.5 type-caption"
                    >
                      <ListBullets className="h-4 w-4" />
                      Contents
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side="left"
                    className="flex w-[min(22rem,88vw)] flex-col gap-0 p-0 sm:max-w-[22rem]"
                  >
                    <header className="flex shrink-0 flex-col gap-0.5 border-b border-border px-5 py-4 pr-12">
                      <p className="type-heading min-w-0 truncate">
                        {doc.title || doc.externalId}
                      </p>
                      <p className="type-caption text-faint-foreground">
                        Chapter {book.index + 1} of {book.count}
                      </p>
                    </header>
                    <div className="min-h-0 flex-1 overflow-y-auto p-2">
                      <BookContents
                        sections={sections}
                        current={book.index}
                        onPick={(index) => {
                          openChapter(index);
                          setContentsOpen(false);
                        }}
                      />
                    </div>
                  </SheetContent>
                </Sheet>
              </div>
            ) : (
              <>
                <h1 className="reader-title m-0" data-width={appearance.width}>
                  {doc.title || doc.externalId}
                </h1>
                {doc.url ? (
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mb-0 mt-2 inline-flex items-center gap-1.5 type-caption font-medium text-green-600 underline-offset-2 hover:underline dark:text-green-500"
                  >
                    {host ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        // `sz=64` so a 2x display still has a real image to downscale.
                        src={`https://www.google.com/s2/favicons?sz=64&domain=${host}`}
                        alt=""
                        width={16}
                        height={16}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-4 w-4 shrink-0 rounded-[3px] bg-muted object-cover ring-1 ring-inset ring-black/5 dark:ring-white/10"
                      />
                    ) : null}
                    {doc.site || host}
                  </a>
                ) : null}
                {meta ? (
                  <p className="mb-0 mt-1 type-caption text-faint-foreground">{meta}</p>
                ) : null}
              </>
            )}
          </header>
          {/* Keyed so a new piece starts from a clean DOM: the highlight
              engine splits and wraps text nodes imperatively, and React reuses
              same-tag blocks across a markdown swap — without the key both the
              engine and the reconciler end up working on the previous piece's
              leftovers. */}
          <div ref={containerRef} data-reader key={bookReady ? `${doc.id}:${book.index}` : doc.id} className={cn("mt-6", bookReady && "book-chapter")}>
            {bodyLoading ? (
              <SkeletonGroup label="Loading the article">
                <div className="flex flex-col gap-[18px]">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <Skeleton
                      key={i}
                      className="h-2.5 rounded-[5px]"
                      style={{
                        width: `${i % 4 === 3 ? 46 + ((i * 13) % 20) : 88 + ((i * 7) % 12)}%`,
                        animationDelay: `${i * 40}ms`,
                      }}
                    />
                  ))}
                </div>
              </SkeletonGroup>
            ) : body ? (
              <Markdown>{body}</Markdown>
            ) : bodyError ? (
              <p>
                This article is not stored on this device, and the server could not be reached.
                It will open when you are back online.
              </p>
            ) : (
              <p>No stored text for this document.</p>
            )}
          </div>
          {bookReady ? (
            <BookNav sections={sections} index={book.index} onPick={openChapter} />
          ) : null}
        </article>
      </div>

      {/* The engine registers the article's paragraphs once, on mount, and
          holds them forever — so it waits for the body, and one mounted engine
          belongs to exactly one article: the key remounts it per piece, or the
          registry would keep pointing into the previous piece's DOM, which is
          why selections opened no toolbar and stored marks stayed invisible
          until a reload. */}
      {!bodyLoading && body ? (
        <Highlight
          key={bookReady ? `${doc.id}:${book.index}` : doc.id}
          containerRef={containerRef}
          editable
          initialMarks={annotations.map((a, index) => ({
          // The engine keys its DOM by a session number; the durable id rides
          // alongside so a jump from the highlights list can find the mark.
          id: index + 1,
          rowId: a.clientId,
          quote: a.quote,
            occurrence: a.occurrence,
            hue: a.hue,
          }))}
          onCreate={onCreate}
          onRecolor={onRecolor}
          onDelete={onDelete}
          onShareQuote={onShareQuote}
          readerMarks={readerMarks}
          onToggleReaderMarks={onToggleReaderHighlights}
        />
      ) : null}
    </section>
  );
}

export interface ReaderToolbarProps {
  doc: ReaderDoc | null;
  onArchive: () => void;
  onUnarchive: () => void;
  onMarkRead: () => void;
  onToggleFavorite: () => void;
  appearance: Appearance;
  onAppearance: (value: Appearance) => void;
  /** A book adds the paper, columns and margins to the appearance panel. */
  book?: boolean;
  /** Desktop only: the focus-mode toggle. The phone has no panels to hide. */
  onToggleFocus?: () => void;
  /** Whether focus mode is on — both panels out of the way. */
  focus?: boolean;
  /** Whether other readers' highlights are drawn. The layer's one switch. */
  readerHighlights?: boolean;
  onToggleReaderHighlights?: () => void;
  /** Mobile only: return to the list. */
  onBack?: () => void;
  /** Mobile only: open the co-reader for this document. */
  onAsk?: () => void;
  /** Mobile only: the undo ledger, shown in the header. */
  undoEntries?: UndoRow[];
  onUndoRow?: (row: UndoRow) => void;
}

/**
 * The reader's controls, one row.
 *
 * Desktop renders this in the content header, beside the sidebar trigger, so
 * the controls stay put while the library list opens and closes. The phone has
 * no header to put it in, so the pane keeps it floating over the article.
 *
 * One row, one button size, one radius. The floating container is
 * `--radius-card` (10px) with `p-1` (4px), so the buttons are `--radius-md`
 * (6px): a nested corner only sits clean when the inner radius is the outer
 * minus the padding. Dividers group document actions, view controls, and the
 * one destructive action.
 */
export function ReaderToolbar({
  doc,
  onArchive,
  onUnarchive,
  onMarkRead,
  onToggleFavorite,
  appearance,
  onAppearance,
  book = false,
  onToggleFocus,
  focus,
  onBack,
  readerHighlights = false,
  onToggleReaderHighlights,
}: ReaderToolbarProps) {
  // Any popper open in the toolbar. Tooltips stand down while one is, so a
  // tooltip never renders beneath an open menu.
  const [popperOpen, setPopperOpen] = useState(false);

  if (!doc) return null;

  return (
    <div className="flex items-center gap-1">
      {onBack
        ? tip(
            "Back to list",
            null,
            <Button
              variant="ghost"
              size="icon"
              aria-label="Back to list"
              onClick={onBack}
              className={toolbarButton()}
            >
              <ArrowLeft />
            </Button>,
            popperOpen,
          )
        : null}

      {doc.url
        ? tip(
            "Open original",
            keyFor("open"),
            <Button variant="ghost" size="icon" asChild className={toolbarButton()}>
              <a href={doc.url} target="_blank" rel="noreferrer" aria-label="Open original">
                <ArrowSquareOut />
              </a>
            </Button>,
            popperOpen,
          )
        : null}

      {tip(
        doc.favorite ? "Unstar" : "Star",
        keyFor("star"),
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleFavorite}
          aria-label={doc.favorite ? "Unstar" : "Star"}
          aria-pressed={doc.favorite}
          className={cn(toolbarButton(doc.favorite), doc.favorite && "text-[var(--favorite)]")}
        >
          <Star weight={doc.favorite ? "fill" : "regular"} />
        </Button>,
        popperOpen,
      )}

      {tip(
        doc.readState === "read" ? "Mark as unread" : "Mark as read",
        keyFor("read"),
        <Button
          variant="ghost"
          size="icon"
          onClick={onMarkRead}
          aria-label={doc.readState === "read" ? "Mark as unread" : "Mark as read"}
          aria-pressed={doc.readState === "read"}
          className={toolbarButton(doc.readState === "read")}
        >
          <CheckCircle weight={doc.readState === "read" ? "fill" : "regular"} />
        </Button>,
        popperOpen,
      )}

      {/* Content, not an action: the appearance controls are a popover. */}
      <ReaderAppearance
        value={appearance}
        onChange={onAppearance}
        onOpenChange={setPopperOpen}
        book={book}
      />

      {/* Other readers' marks. A view control, so it sits with the appearance
          controls rather than with the document's own actions. */}
      {onToggleReaderHighlights
        ? tip(
            readerHighlights
              ? "Hide other readers' highlights"
              : "Show other readers' highlights",
            null,
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleReaderHighlights}
              aria-label={
                readerHighlights
                  ? "Hide other readers' highlights"
                  : "Show other readers' highlights"
              }
              aria-pressed={readerHighlights}
              className={toolbarButton(readerHighlights)}
            >
              <UsersThree weight={readerHighlights ? "fill" : "regular"} />
            </Button>,
            popperOpen,
          )
        : null}

      {/* Focus mode: both panels out of the way. It lives here, not on a key
          alone, because a shortcut you have to already know is not a control. */}
      {onToggleFocus
        ? tip(
            "Focus mode",
            keyFor("focus"),
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleFocus}
              aria-label="Focus mode"
              aria-pressed={focus}
              className={toolbarButton(focus)}
            >
              <CornersOut />
            </Button>,
            popperOpen,
          )
        : null}

      {/* The one destructive action. It turns red on hover but stays in the
          toolbar: it is used often enough to be a first-class action, and it is
          reversible. A menu for one command is worse than a separated button. */}
      {doc.readState === "archived"
        ? tip(
            "Unarchive",
            keyFor("archive"),
            <Button
              variant="ghost"
              size="icon"
              onClick={onUnarchive}
              aria-label="Unarchive"
              className={toolbarButton()}
            >
              <ArrowUUpLeft />
            </Button>,
            popperOpen,
          )
        : tip(
            "Archive",
            keyFor("archive"),
            <Button
              variant="ghost"
              size="icon"
              onClick={onArchive}
              aria-label="Archive"
              className={cn(toolbarButton(), "hover:bg-destructive/10 hover:text-destructive")}
            >
              <Archive />
            </Button>,
            popperOpen,
          )}
    </div>
  );
}

/**
 * A tooltip for a toolbar control.
 *
 * Suppressed while a popover or menu is open. Two reasons, and the second is the
 * one that matters: a tooltip rendering *under* an open menu reads as a bug, and
 * the offset here is the same as the popper's so the two never look like
 * different components.
 */
function tip(label: string, shortcut: string | null, node: React.ReactNode, suppressed: boolean) {
  return suppressed ? node : <Tip label={label} shortcut={shortcut}>{node}</Tip>;
}

function Tip({
  label,
  shortcut,
  children,
}: {
  label: string;
  shortcut: string | null;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom" className="flex items-center gap-2">
        <span>{label}</span>
        {shortcut ? <Kbd>{shortcut}</Kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * The phone's reader header.
 *
 * The desktop puts its controls in the content header beside the sidebar
 * trigger; the phone has no such row, so this is it: back on the left, the
 * title in the middle, and the actions that matter behind one button. Six icon
 * buttons across 390px is not a header — the rest are a menu.
 */
export function MobileReaderHeader({
  doc,
  onBack,
  onArchive,
  onUnarchive,
  onMarkRead,
  onToggleFavorite,
  onAsk,
  appearance,
  onAppearance,
  book = false,
  readerHighlights = false,
  onToggleReaderHighlights,
  undoEntries,
  onUndoRow,
}: ReaderToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  if (!doc) return null;
  const archived = doc.readState === "archived";

  return (
    <header className="header-bar flex shrink-0 items-center gap-1 border-b border-border bg-sidebar px-2">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Back to list"
        onClick={onBack}
        className={toolbarButton()}
      >
        <ArrowLeft />
      </Button>

      <h1 className="type-heading min-w-0 flex-1 truncate px-1">{doc.title || doc.externalId}</h1>

      {onAsk ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Ask about this"
          onClick={onAsk}
          className={toolbarButton()}
        >
          <ChatCircleDots />
        </Button>
      ) : null}

      <ReaderAppearance value={appearance} onChange={onAppearance} book={book} />

      {/* The undo ledger, in the same corner as the desk's header button, so a
          reader who archives or stars a piece on a phone has the way back in
          the place they would look for it. */}
      {undoEntries && onUndoRow ? (
        <UndoHistoryButton entries={undoEntries} onUndo={onUndoRow} />
      ) : null}

      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="More actions"
            aria-pressed={menuOpen}
            className={toolbarButton(menuOpen)}
          >
            <DotsThree weight="bold" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={6} className="w-52 p-1">
          {doc.url ? (
            <a
              href={doc.url}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center gap-2.5 rounded-[var(--radius-row)] px-3 py-2 type-caption text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
            >
              <ArrowSquareOut className="h-4 w-4" />
              Open original
            </a>
          ) : null}
          <MenuAction
            icon={<Star weight={doc.favorite ? "fill" : "regular"} />}
            label={doc.favorite ? "Unstar" : "Star"}
            onClick={onToggleFavorite}
          />
          <MenuAction
            icon={<CheckCircle weight={doc.readState === "read" ? "fill" : "regular"} />}
            label={doc.readState === "read" ? "Mark as unread" : "Mark as read"}
            onClick={onMarkRead}
          />
          {onToggleReaderHighlights ? (
            <MenuAction
              icon={<UsersThree weight={readerHighlights ? "fill" : "regular"} />}
              label={
                readerHighlights ? "Hide reader highlights" : "Show reader highlights"
              }
              onClick={onToggleReaderHighlights}
            />
          ) : null}
          <MenuAction
            icon={archived ? <ArrowUUpLeft /> : <Archive />}
            label={archived ? "Unarchive" : "Archive"}
            onClick={archived ? onUnarchive : onArchive}
            destructive={!archived}
          />
        </PopoverContent>
      </Popover>
    </header>
  );
}

/** One row in the phone's action menu. */
function MenuAction({
  icon,
  label,
  onClick,
  destructive = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-[var(--radius-row)] px-3 py-2 text-left type-caption transition-colors [&_svg]:h-4 [&_svg]:w-4",
        destructive
          ? "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

/**
 * The reading surface before the document arrives. The title is the link's
 * URL, and it shimmers through the text; the body is twelve swept blocks with
 * staggered widths. The title stays a real title, so the page never loses its
 * shape while the body loads.
 */
function ReaderLoading({ label, title }: { label: string; title?: string | null }) {
  return (
    <section className="relative flex h-full min-w-0 flex-col bg-background">
      <div className="scroll-contain min-h-0 flex-1 overflow-y-auto">
        <article
          className="reader-prose mx-auto px-6 py-20"
          style={{ maxWidth: "calc(var(--measure) + 3rem)" }}
        >
          <SkeletonGroup label={label}>
            <header className="not-prose border-b border-border/60 pb-4">
              {title ? (
                <h1 className="reader-title break-words">
                  <ShimmerText>{title}</ShimmerText>
                </h1>
              ) : (
                <Skeleton className="h-9 w-2/3" />
              )}
            </header>
            <div className="mt-6 flex flex-col gap-[18px]">
              {Array.from({ length: 12 }).map((_, i) => (
                <Skeleton
                  key={i}
                  className="h-2.5 rounded-[5px]"
                  style={{
                    width: `${i % 4 === 3 ? 46 + ((i * 13) % 20) : 88 + ((i * 7) % 12)}%`,
                    animationDelay: `${i * 40}ms`,
                  }}
                />
              ))}
            </div>
          </SkeletonGroup>
        </article>
      </div>
    </section>
  );
}
