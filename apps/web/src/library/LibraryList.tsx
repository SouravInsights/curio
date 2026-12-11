import {
  BookOpen,
  CaretDown,
  Compass,
  FunnelSimple,
  ListChecks,
  MagnifyingGlass,
  NotePencil,
  Plus,
  Star,
  X,
} from "@phosphor-icons/react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from "react";
import type { LibraryCounts, LibraryItem } from "@/data/api";
import { Button } from "@curio/ui/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@curio/ui/components/ui/hover-card";
import { Input } from "@curio/ui/components/ui/input";
import { Kbd } from "@curio/ui/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@curio/ui/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@curio/ui/components/ui/tooltip";
import { cn } from "@curio/ui/lib/utils";
import { SiteIcon } from "@/components/SiteIcon";
import { keyFor } from "@/shell/shortcuts";
import { Skeleton, SkeletonGroup, ShimmerText } from "@/shell/Skeleton";

function hostOf(url: string | null): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/** What a document is, for the rows that have no source to name. */
const KIND_LABEL: Record<string, string> = {
  article: "Article",
  newsletter: "Newsletter",
  book: "Book",
  pdf: "PDF",
  note: "Note",
  video: "Video",
  thread: "Thread",
  other: "Reading",
};

/**
 * The byline. A source beats an author when both are known — a piece from a
 * publication belongs to the publication first — and the kind is the fallback
 * for a document with neither, which is exactly a book or a note.
 */
function provenanceOf(item: LibraryItem): string {
  return item.site || item.author || hostOf(item.url) || KIND_LABEL[item.kind] || "Reading";
}

/** A reading time a person can hold: minutes up to an hour and a half, then
 *  hours — one decimal only when the half matters. A book is not "1,200 min". */
function readingTimeOf(item: LibraryItem): string | null {
  if (!item.wordCount) return null;
  const minutes = Math.max(1, Math.round(item.wordCount / 230));
  if (minutes < 90) return `${minutes} min`;
  const hours = minutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`;
}

/**
 * The second line of a row. Two ends, not a list: the byline on the left, how
 * long it takes on the right. A `·`-joined string of three facts reads as a
 * dump; two ends read as a decision.
 */
function MetaLine({ item }: { item: LibraryItem }) {
  const time = readingTimeOf(item);
  return (
    <span className="flex w-full items-baseline justify-between gap-3">
      <span className="type-meta fade-truncate min-w-0 flex-1 text-muted-foreground">
        {/* A saved list reads as a recommendation, not an import: the handle
            that recommended it comes first. */}
        {item.sourceHandle ? (
          <span className="text-green-600/80 dark:text-green-500/80">
            from @{item.sourceHandle} ·{" "}
          </span>
        ) : null}
        {provenanceOf(item)}
      </span>
      {time ? (
        <span className="type-meta flex-none tabular-nums text-muted-foreground">{time}</span>
      ) : null}
    </span>
  );
}

/**
 * The source mark. Full strength on purpose: a favicon is a way into a piece,
 * and a row of half-faded ones reads as a row of disabled buttons.
 */
function Favicon({ item }: { item: LibraryItem }) {
  const host = hostOf(item.url);
  if (!host) {
    return (
      <span className="grid h-5 w-5 flex-none place-items-center rounded-[var(--radius-sm)] bg-muted text-[11px] font-semibold text-muted-foreground">
        {(item.kind[0] ?? "?").toUpperCase()}
      </span>
    );
  }
  return <SiteIcon host={host} className="h-5 w-5" />;
}

/** A stable 0–359 hue from a title, so a book without a cover always wears the
 *  same colour and two books rarely share one. */
function hueOf(seed: string): number {
  let hue = 0;
  for (let i = 0; i < seed.length; i++) hue = (hue * 31 + seed.charCodeAt(i)) % 360;
  return hue;
}

/** The first letters of a title, for the cover drawn when a book has none. */
function initialsOf(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "B";
  return words
    .slice(0, 2)
    .map((word) => word[0]!)
    .join("")
    .toUpperCase();
}

/**
 * A book's face.
 *
 * The cover the file carried when it has one, served from the document's own
 * route. When it does not, a drawn one: the title's initials on a panel shaded
 * from the title's hue, with a darker spine down the left so it reads as a book
 * and not a broken image. A blank grey box is what would make half a shelf look
 * broken; this makes the missing cover a deliberate-looking fallback.
 */
export function BookCover({ item, className }: { item: LibraryItem; className?: string }) {
  const [failed, setFailed] = useState(false);
  const seed = item.title || String(item.id);
  const show = item.hasCover && !failed;
  const hue = hueOf(seed);
  return (
    <span
      className={cn(
        "relative block flex-none overflow-hidden rounded-[var(--radius-sm)] bg-muted [container-type:inline-size]",
        className,
      )}
      style={
        show
          ? undefined
          : {
              backgroundImage: `linear-gradient(150deg, hsl(${hue} 30% 44%), hsl(${(hue + 45) % 360} 34% 26%))`,
            }
      }
    >
      {show ? (
        <img
          src={`/api/v1/documents/${item.id}/cover`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <>
          <span aria-hidden className="absolute inset-y-0 left-0 w-[7%] bg-black/25" />
          <span
            className="absolute inset-0 grid place-items-center px-1 text-center font-semibold uppercase text-white/90"
            style={{ fontFamily: "var(--font-reading)", letterSpacing: "0.1em", fontSize: "26cqw" }}
          >
            {initialsOf(seed)}
          </span>
        </>
      )}
      {/* The hairline that keeps a white cover from bleeding into the pane. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-black/10 dark:ring-white/10"
      />
    </span>
  );
}

/** A book's byline. The publisher is not repeated here — the imprint line
 *  below already carries it — so a book with no author has no byline. */
function bookBylineOf(item: LibraryItem): string | null {
  return item.author || null;
}

/** A book's imprint line: the publisher and the year, when it states either. */
function bookImprintOf(item: LibraryItem): string | null {
  const parts = [item.publisher, item.publishedYear ? String(item.publishedYear) : null].filter(
    Boolean,
  );
  return parts.length ? parts.join(" · ") : null;
}

/**
 * The row's shape, shared by the real rows, the skeleton and the pending row so
 * they cannot drift. Flat with a hairline, not a rounded card: a long list reads
 * as a list when every row starts on the same line and ends on the same rule,
 * and it is the hairline that does that — not dimming anything.
 *
 * Flat, until one row is open: then it alone leaves the pile. It wears the
 * reading surface, the seam hairlines around it go so nothing cuts the page,
 * and the lift is cast light only — a hairline ring on a flat row reads as a
 * spreadsheet selection, not as paper.
 *
 * Hover and seams snap at 150ms. The slab's own changes run slower and as a
 * unit: the paper's background and its lift arrive together at 200–250ms —
 * light arriving should be seen; it must never pop before its shadow exists,
 * and default `ease` on the shadow keeps leaving as calm as arriving.
 */
export const ROW =
  "relative flex w-full flex-col justify-center gap-1 border-b border-border/35 px-3 py-3 text-left last:border-b-0 transition-[color_150ms,background-color_200ms_ease-out,border-color_150ms,box-shadow_250ms]";

/**
 * The quiet. Once a piece is open the rest of the pile steps back to 70% —
 * dimmed, never blurred — so the list always has a here and an elsewhere.
 * Pointing at a row, or tabbing to it, hands that one its full light back.
 */
const QUIET =
  "opacity-70 delay-150 hover:opacity-100 hover:duration-200 hover:delay-0 group-focus-visible/row:opacity-100 group-focus-visible/row:duration-200 group-focus-visible/row:delay-0";

/**
 * The defocus — the quiet, deepened for the one context where the list is
 * not the surface: a document is open beside it. Softer and blurred, never
 * hidden, because then the page is where the eyes should be. Attention beats
 * it wholesale: pointer or focus anywhere in the pane lifts the blur and
 * every row returns to merely quiet, and the one under the pointer or the
 * cursor key comes back to full. Re-dimming waits 150ms so a cursor crossing
 * the pane on its way elsewhere never flashes the pile. The stacked variants
 * (`group-hover/list:hover:`) exist because pointing implies the pane is
 * hovered — the two-class selector is what lets the pointed row outrank the
 * pane's blanket restore.
 */
const DEFOCUSED =
  "opacity-60 blur-[1px] delay-150 " +
  "group-hover/list:opacity-70 group-hover/list:blur-[0px] group-hover/list:duration-200 group-hover/list:delay-0 " +
  "group-hover/list:hover:opacity-100 " +
  "group-focus-within/list:opacity-70 group-focus-within/list:blur-[0px] group-focus-within/list:duration-200 group-focus-within/list:delay-0 " +
  "group-focus-within/list:group-focus-visible/row:opacity-100 group-focus-within/list:group-focus-visible/row:blur-[0px]";

/** The progress line follows the same tiers minus the blur: a 2px rule only
 *  smears. */
const QUIET_PROGRESS =
  "opacity-70 delay-150 hover:opacity-100 hover:duration-200 hover:delay-0 group-focus-visible/row:opacity-100 group-focus-visible/row:duration-200 group-focus-visible/row:delay-0";
const DEFOCUSED_PROGRESS =
  "opacity-60 delay-150 group-hover/list:opacity-70 group-hover/list:duration-200 group-hover/list:delay-0 group-hover/list:hover:opacity-100 group-focus-within/list:opacity-70 group-focus-within/list:duration-200 group-focus-within/list:delay-0 group-focus-within/list:group-focus-visible/row:opacity-100";

/**
 * Whether the primary pointer can hover. Rows only get a HoverCard preview
 * when it can — not just because the card is pointless under a thumb, but
 * because Radix's trigger preventDefaults `touchstart` (to stop a tap from
 * focus-opening the card), and a touched-then-cancelled tap never becomes a
 * click: wrapped in the card, the whole row is dead on phones. (A finger tap
 * on a touchscreen *laptop* still lands in Radix's trap — that edge is
 * upstream's; a mouse or trackpad is how those machines click.)
 */
function useHoverCapable(): boolean {
  const [capable, setCapable] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(hover: hover)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(hover: hover)");
    const onChange = (event: MediaQueryListEvent) => setCapable(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return capable;
}

const FILTERS: { id: string | undefined; label: string; key: keyof LibraryCounts }[] = [
  { id: undefined, label: "All", key: "all" },
  { id: "unread", label: "Unread", key: "unread" },
  { id: "reading", label: "Reading", key: "reading" },
  { id: "read", label: "Read", key: "read" },
  { id: "starred", label: "Starred", key: "starred" },
  { id: "archived", label: "Archived", key: "archived" },
];

/** What the library holds, one entry per kind of reading. */
const KINDS: { id: string | undefined; label: string }[] = [
  { id: undefined, label: "Everything" },
  { id: "article", label: "Articles" },
  { id: "book", label: "Books" },
  { id: "newsletter", label: "Newsletters" },
  { id: "pdf", label: "PDFs" },
  { id: "note", label: "Notes" },
  { id: "video", label: "Videos" },
  { id: "thread", label: "Threads" },
  { id: "other", label: "Other" },
];

/** The middle pane: the reading list, its filter, and the way in. */
export function LibraryList({
  title,
  items,
  counts,
  selectedId,
  state,
  onState,
  kind,
  onKind,
  onSelect,
  query,
  onQuery,
  onOpenPalette,
  onAddBook,
  onPrefetch,
  onPublish,
  onDiscover,
  selectMode = false,
  selectedIds = [],
  onEnterSelect,
  onExitSelect,
  onToggleSelect,
  onPublishSelected,
  onShareSelected,
  mode = "library",
  spotlight = false,
  searching = false,
  loading = false,
  pendingUrl = null,
  skeletonCount = 3,
}: {
  title: string;
  items: LibraryItem[];
  counts: LibraryCounts;
  selectedId: number | null;
  state: string | undefined;
  onState: (state: string | undefined) => void;
  /** The kind of reading: books, articles, and the rest. */
  kind: string | undefined;
  onKind: (kind: string | undefined) => void;
  onSelect: (id: number) => void;
  query: string;
  onQuery: (value: string) => void;
  onOpenPalette: () => void;
  /** Open the book picker. The importer owns everything after the choice. */
  onAddBook: () => void;
  onPrefetch: (id: number) => void;
  /** Open the publish screen. The library header's second action. */
  onPublish?: () => void;
  /** The empty library's front door: other readers' lists. */
  onDiscover?: () => void;
  /**
   * Select mode. The library becomes a picker: every row is tappable, the picked
   * ones carry their place in the reading order, and a footer takes the
   * selection into the publish screen.
   */
  selectMode?: boolean;
  /** The picked document ids, in tap order. */
  selectedIds?: number[];
  onEnterSelect?: () => void;
  onExitSelect?: () => void;
  onToggleSelect?: (item: LibraryItem) => void;
  onPublishSelected?: () => void;
  /** Hand the picked pieces to the composer in share mode. Guests have none. */
  onShareSelected?: () => void;
  /** `search` replaces the list with a search surface, rather than a field parked above it. */
  mode?: "library" | "search";
  /** True only while a document is open next to the list — the one state in
      which the pile's resting quiet deepens into a defocus. The quiet itself
      is not gated: a list with an open piece always has a here and an
      elsewhere, on any screen. */
  spotlight?: boolean;
  searching?: boolean;
  /** First paint: no cached rows yet. */
  loading?: boolean;
  /** A link that is being read right now, shown above the list. */
  pendingUrl?: string | null;
  /** How many rows to draw while the first page loads. */
  skeletonCount?: number;
}) {
  const active = FILTERS.find((f) => f.id === state) ?? FILTERS[0]!;
  const activeKind = KINDS.find((k) => k.id === kind);
  // The Books filter is a shelf, not a list: a cover carries more than a title
  // line, and two covers fit side by side in the pane.
  const shelfMode = kind === "book";
  const asideRef = useRef<HTMLElement>(null);
  const hoverCapable = useHoverCapable();

  // The slab is what the keys move, so it is what the eye must be able to
  // follow: keep it in the port on any selection change. If focus is anywhere
  // in the pane it follows the slab too, so what the keyboard did last is
  // where the keyboard acts next — but a selection made from the reader (j/k)
  // never steals the article's focus.
  useEffect(() => {
    if (selectMode || selectedId === null) return;
    const row = asideRef.current?.querySelector<HTMLButtonElement>(
      `[data-row-id="${selectedId}"]`,
    );
    if (!row) return;
    row.scrollIntoView({ block: "nearest" });
    if (asideRef.current?.contains(document.activeElement)) {
      row.focus({ preventScroll: true });
    }
  }, [selectedId, selectMode]);

  // Arrow keys are the pile's own: they page the open piece from inside the
  // list. They live here and not in Shell because anywhere outside the list
  // an arrow already has a job — it scrolls what you are reading. Letters
  // (j/k) are Shell's for the same reason: they work where arrows may not.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (selectMode) return;
    const el = event.target as HTMLElement;
    if (el.closest("input, textarea, [contenteditable='true']")) return;
    const last = items.length - 1;
    let to: number;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const step = event.key === "ArrowDown" ? 1 : -1;
      const row = items.findIndex((item) => item.id === selectedId);
      to = row === -1 ? (step === 1 ? 0 : last) : Math.max(0, Math.min(last, row + step));
    } else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = last;
    else return;
    // Claim the key even at the ends: a clamped arrow stays put rather than
    // rubber-scrolling the list.
    event.preventDefault();
    const item = items[to];
    if (item && item.id !== selectedId) onSelect(item.id);
  };

  /**
   * One row of the pile.
   *
   * A book is dressed as a book: a cover, a byline, an imprint — because a
   * shelf of identical title lines cannot tell one from an article, and a book
   * is the one thing here a reader chose to keep whole. When the Books filter
   * is on the list becomes a shelf and each book is its cover.
   */
  const renderItem = (item: LibraryItem, i: number): ReactElement => {
    const order = selectedIds.indexOf(item.id) + 1;
    const picked = selectMode && order > 0;
    const read = item.readState === "read";
    const selected = !selectMode && item.id === selectedId;
    // The quiet and its deep tier, the same for a row and a card.
    const quiet = mode === "library" && selectedId !== null && !selected && !selectMode;
    const defocused = quiet && spotlight;
    const beforeSelected = mode === "library" && !selectMode && items[i + 1]?.id === selectedId;
    const book = item.kind === "book";
    const shelf = book && kind === "book";

    const chrome = {
      onClick: () => (selectMode ? onToggleSelect?.(item) : onSelect(item.id)),
      onMouseEnter: () => !selectMode && onPrefetch(item.id),
      onFocus: () => !selectMode && onPrefetch(item.id),
      "aria-current": !selectMode && item.id === selectedId ? (true as const) : undefined,
      "aria-pressed": selectMode ? picked : undefined,
      "data-row-id": item.id,
      // One Tab stop for the whole pile: the slab, or the first row while
      // nothing is open. The picker keeps native tabbing, because there every
      // row is a decision.
      tabIndex: selectMode
        ? undefined
        : item.id === selectedId || (selectedId === null && i === 0)
          ? 0
          : -1,
    };

    const badge = selectMode ? (
      <span
        className={cn(
          "grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-semibold tabular-nums transition-colors",
          picked ? "bg-foreground text-background" : "border border-border text-faint-foreground",
        )}
      >
        {picked ? order : <Plus className="h-3 w-3" weight="bold" />}
      </span>
    ) : null;

    const progress = (inset: string) =>
      item.readProgress > 0 && item.readProgress < 100 ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute h-[2px] overflow-hidden rounded-full bg-foreground/[0.08] transition-opacity duration-250",
            inset,
            defocused ? DEFOCUSED_PROGRESS : quiet && QUIET_PROGRESS,
          )}
        >
          <span
            className="block h-full rounded-full bg-green-600/70 dark:bg-green-500/70"
            style={{ width: `${item.readProgress}%` }}
          />
        </span>
      ) : null;

    const withPreview = (node: ReactElement): ReactElement => {
      if (!hoverCapable) return node;
      return (
        // The preview is a HoverCard: Radix owns the delay and the positioning,
        // and the panel is portaled so the list's scroll container cannot clip
        // it. Suppressed while picking, because a preview opening under the
        // pointer is noise. It shows what the row cannot: a taste of the piece.
        <HoverCard key={item.id} openDelay={350} closeDelay={80} open={selectMode ? false : undefined}>
          <HoverCardTrigger asChild>{node}</HoverCardTrigger>
          <HoverCardContent side="right" className="flex flex-col gap-2.5">
            <p className="type-heading line-clamp-2">{item.title || item.url}</p>
            <p className="type-caption line-clamp-3 text-muted-foreground">
              {item.summary || "No summary yet."}
            </p>
            {item.topics?.length ? (
              <p className="type-meta text-faint-foreground">
                {item.topics.slice(0, 3).join(" · ")}
              </p>
            ) : null}
          </HoverCardContent>
        </HoverCard>
      );
    };

    // The shelf: a book is its cover. Two up, the cover carrying the weight and
    // the title and byline beneath it.
    if (shelf) {
      return withPreview(
        <button
          key={item.id}
          {...chrome}
          className={cn(
            "relative flex w-full flex-col gap-2 rounded-[var(--radius-card)] p-1.5 text-left transition-colors",
            !selected && "hover:bg-foreground/[0.03]",
            selected && "bg-foreground/[0.04]",
            picked && "bg-foreground/[0.06]",
          )}
        >
          <span
            className={cn(
              "relative block aspect-[2/3] w-full overflow-hidden rounded-[var(--radius-row)] transition-[opacity,filter] duration-250",
              defocused ? DEFOCUSED : quiet && QUIET,
            )}
          >
            <BookCover item={item} className="h-full w-full rounded-[var(--radius-row)]" />
            {item.readProgress > 0 && item.readProgress < 100 ? (
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
                <span
                  className="block h-full bg-white/85"
                  style={{ width: `${item.readProgress}%` }}
                />
              </span>
            ) : null}
            {item.favorite ? (
              <Star
                weight="fill"
                aria-label="Starred"
                className="absolute right-1.5 top-1.5 h-3.5 w-3.5 text-[var(--favorite)] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
              />
            ) : null}
            {badge ? <span className="absolute left-1.5 top-1.5">{badge}</span> : null}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5 px-0.5 pb-0.5">
            <span
              className={cn(
                "type-body line-clamp-2 leading-snug",
                read ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {item.title || "Untitled"}
            </span>
            {bookBylineOf(item) ? (
              <span className="type-meta fade-truncate text-muted-foreground">
                {bookBylineOf(item)}
              </span>
            ) : null}
          </span>
        </button>,
      );
    }

    // A book in the mixed pile: the same row as everything else, but it leads
    // with its cover and names its author and house instead of a host and a
    // read time alone.
    if (book) {
      return withPreview(
        <button
          key={item.id}
          {...chrome}
          className={cn(
            ROW,
            !selected && "hover:bg-foreground/[0.03]",
            (selected || beforeSelected) && "border-transparent",
            selected && "isolate bg-background shadow-lift",
            picked && "bg-foreground/[0.06]",
          )}
        >
          <span
            className={cn(
              "flex w-full items-center gap-3 transition-[opacity,filter] duration-250",
              defocused ? DEFOCUSED : quiet && QUIET,
            )}
          >
            <BookCover item={item} className="h-[64px] w-[44px]" />
            <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
              <span className="flex items-center gap-2">
                {item.favorite ? (
                  <Star
                    weight="fill"
                    aria-label="Starred"
                    className="h-3.5 w-3.5 flex-none text-[var(--favorite)]"
                  />
                ) : null}
                <span
                  className={cn(
                    "type-body line-clamp-2 min-w-0 leading-snug",
                    read ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  {item.title || "Untitled"}
                </span>
                {badge ? <span className="ml-auto">{badge}</span> : null}
              </span>
              {bookBylineOf(item) ? (
                <span className="type-meta fade-truncate text-muted-foreground">
                  {bookBylineOf(item)}
                </span>
              ) : null}
              <span className="flex w-full items-baseline justify-between gap-3">
                <span className="type-meta fade-truncate min-w-0 flex-1 text-faint-foreground">
                  {bookImprintOf(item)}
                </span>
                {readingTimeOf(item) ? (
                  <span className="type-meta flex-none tabular-nums text-muted-foreground">
                    {readingTimeOf(item)}
                  </span>
                ) : null}
              </span>
            </span>
          </span>
          {progress("inset-x-3 bottom-1.5")}
        </button>,
      );
    }

    return withPreview(
      <button
        key={item.id}
        {...chrome}
        className={cn(
          ROW,
          !selected && "hover:bg-foreground/[0.03]",
          (selected || beforeSelected) && "border-transparent",
          selected && "isolate bg-background shadow-lift",
          picked && "bg-foreground/[0.06]",
        )}
      >
        <span
          className={cn(
            "flex w-full flex-col justify-center gap-1 transition-[opacity,filter] duration-250",
            defocused ? DEFOCUSED : quiet && QUIET,
          )}
        >
          <span className="flex w-full items-center gap-2.5">
            <Favicon item={item} />
            {item.favorite ? (
              <Star
                weight="fill"
                aria-label="Starred"
                className="h-3.5 w-3.5 flex-none text-[var(--favorite)]"
              />
            ) : null}
            <span
              className={cn(
                "type-body fade-truncate min-w-0 flex-1",
                read ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {item.title || item.url || "Untitled"}
            </span>
            {badge}
          </span>
          <MetaLine item={item} />
        </span>
        {progress("inset-x-3 bottom-2")}
      </button>,
    );
  };

  return (
    <aside ref={asideRef} onKeyDown={onKeyDown} className="group/list flex h-full min-w-0 flex-col bg-sidebar">
      {mode === "search" ? (
        <div className="header-bar flex shrink-0 items-center gap-2 border-b border-border px-3">
          <div className="relative flex-1">
            <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder="Search your library"
              aria-label="Search your library"
              className="h-9 pl-9 pr-9"
            />
            {query ? (
              <button
                aria-label="Clear search"
                onClick={() => onQuery("")}
                className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-[var(--radius-control)] text-faint-foreground hover:bg-[var(--hover)] hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : selectMode ? (
        <header className="header-bar flex shrink-0 items-center gap-1 border-b border-border px-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel selection"
            onClick={onExitSelect}
          >
            <X className="h-4 w-4" />
          </Button>
          <h1 className="type-heading min-w-0 flex-1 truncate">Select pieces</h1>
          <span className="type-meta pr-1.5 tabular-nums text-faint-foreground">
            {selectedIds.length}
          </span>
        </header>
      ) : (
        <header className="header-bar flex shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <h1 className="type-heading min-w-0 truncate">{title}</h1>

          <div className="flex shrink-0 items-center gap-0.5">
            {/* The filter is a popover, not a row of chips: it is a setting, not
              something you switch while reading. */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Filter by reading state"
                  className="h-8 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
                >
                  <FunnelSimple className="h-4 w-4" />
                  <span className="text-[13px]">
                    {active.label}
                    {activeKind ? ` · ${activeKind.label}` : ""}
                  </span>
                  <CaretDown className="h-3 w-3 opacity-60" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={6} className="w-48 p-1">
                {FILTERS.map((filter) => (
                  <button
                    key={filter.label}
                    onClick={() => onState(filter.id)}
                    data-active={state === filter.id}
                    className="flex w-full items-center justify-between rounded-[var(--radius-row)] px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-[var(--hover)] data-[active=true]:bg-foreground/[0.06] data-[active=true]:text-foreground"
                  >
                    <span>{filter.label}</span>
                    {counts[filter.key] ? (
                      <span className="text-[12px] text-faint-foreground">
                        {counts[filter.key]}
                      </span>
                    ) : null}
                  </button>
                ))}
                {/* One reading state reads the same as another, but an article
                    is not a book. The kind is its own choice, under the same
                    control, because both answer "what do I see". */}
                <div className="my-1 h-px bg-border" />
                {KINDS.map((option) => (
                  <button
                    key={option.label}
                    onClick={() => onKind(option.id)}
                    data-active={kind === option.id}
                    className="flex w-full items-center justify-between rounded-[var(--radius-row)] px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-[var(--hover)] data-[active=true]:bg-foreground/[0.06] data-[active=true]:text-foreground"
                  >
                    <span>{option.label}</span>
                  </button>
                ))}
              </PopoverContent>
            </Popover>

            {/* One + for both ways in: the palette is where a link is typed and
                where a book is picked, and the tooltip says so, because "add a
                link" hid half of what the button does. */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Add a link or a book"
                  onClick={onOpenPalette}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="flex items-center gap-2">
                Add a link or a book <Kbd>{keyFor("palette")}</Kbd>
              </TooltipContent>
            </Tooltip>

            {onEnterSelect ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Select pieces to publish"
                    onClick={onEnterSelect}
                  >
                    <ListChecks className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="flex items-center gap-2">
                  Select pieces <Kbd>{keyFor("select")}</Kbd>
                </TooltipContent>
              </Tooltip>
            ) : null}

            {onPublish ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="New list"
                    onClick={onPublish}
                  >
                    <NotePencil className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="flex items-center gap-2">
                  New list <Kbd>{keyFor("publish")}</Kbd>
                </TooltipContent>
              </Tooltip>
            ) : null}
          </div>
        </header>
      )}

      <div className="flex min-h-0 flex-1 flex-col scroll-contain scroll-thin overflow-y-auto pb-6">
        {loading ? (
          <ListSkeleton rows={skeletonCount} />
        ) : (
          <>
            {pendingUrl ? <PendingRow url={pendingUrl} /> : null}
            {items.length === 0 ? (
              counts.all === 0 && !query.trim() ? (
                <EmptyLibrary
                  onAddLink={onOpenPalette}
                  onAddBook={onAddBook}
                  onDiscover={onDiscover}
                  onPublish={onPublish}
                />
              ) : shelfMode && !query.trim() ? (
                <EmptyShelf onAddBook={onAddBook} />
              ) : (
                <p className="type-caption px-3 py-6">
                  {mode === "search"
                    ? searching
                      ? "Searching…"
                      : query.trim()
                        ? "Nothing matched. Search runs over the contents of everything you have saved, not just titles."
                        : "Type to search everything you have saved, by meaning or by exact words."
                    : "Nothing here. Press + to add a link or a book."}
                </p>
              )
            ) : shelfMode ? (
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 px-2 pt-2">
                {items.map(renderItem)}
              </div>
            ) : (
              items.map(renderItem)
            )}
          </>
        )}
      </div>

      {/* The picker's action bar. It appears only while picking, and it is the
          one place the selection goes anywhere. */}
      {selectMode ? (
        <div className="shrink-0 border-t border-border bg-sidebar px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span
              aria-live="polite"
              className="type-caption min-w-0 flex-1 truncate text-muted-foreground"
            >
              {selectedIds.length === 0
                ? "Tap pieces to add them"
                : `${selectedIds.length} ${selectedIds.length === 1 ? "piece" : "pieces"} selected`}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={selectedIds.length === 0}
              onClick={onShareSelected}
              className="flex-none"
            >
              Share
            </Button>
            <Button
              size="sm"
              disabled={selectedIds.length === 0}
              onClick={onPublishSelected}
              className="flex-none"
            >
              New list
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}

/**
 * The empty library as a front door.
 *
 * A new reader has nothing, so "nothing here" is the wrong thing to say. The
 * two real ways in are a list somebody else made, and a link of your own. Once
 * there are a few pieces, publishing one is the third.
 */
function EmptyLibrary({
  onAddLink,
  onAddBook,
  onDiscover,
}: {
  onAddLink: () => void;
  onAddBook: () => void;
  onDiscover?: () => void;
  onPublish?: () => void;
}) {
  return (
    <div className="px-3 py-8">
      <p className="type-heading">Your library is empty</p>
      <p className="type-caption mt-1.5 text-muted-foreground">
        Start with a link, a book, or a list from another reader.
      </p>
      <div className="mt-5 flex flex-col gap-2">
        {onDiscover ? (
          <Button onClick={onDiscover} className="justify-start gap-2">
            <Compass className="h-4 w-4" weight="bold" />
            Browse Discover
          </Button>
        ) : null}
        <Button variant="outline" onClick={onAddLink} className="justify-start gap-2">
          <Plus className="h-4 w-4" />
          Add a link
        </Button>
        <Button variant="outline" onClick={onAddBook} className="justify-start gap-2">
          <BookOpen className="h-4 w-4" />
          Add a book
        </Button>
      </div>
    </div>
  );
}

/**
 * The Books filter with nothing behind it.
 *
 * This is where a reader who came for books lands when they have none, so it
 * names both ways to put one there. A drag has no button of its own, so the
 * sentence is the whole affordance for it.
 */
function EmptyShelf({ onAddBook }: { onAddBook: () => void }) {
  return (
    <div className="px-3 py-8">
      <p className="type-heading">No books yet</p>
      <p className="type-caption mt-1.5 text-muted-foreground">
        Drop an EPUB anywhere in the window, or add one.
      </p>
      <Button variant="outline" onClick={onAddBook} className="mt-5 justify-start gap-2">
        <BookOpen className="h-4 w-4" />
        Add a book
      </Button>
    </div>
  );
}

/** The list's first paint: real row shapes, pulsing as one surface. */
function ListSkeleton({ rows }: { rows: number }) {
  return (
    <SkeletonGroup label="Loading your library">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className={cn("skeleton-row pointer-events-none", ROW)}
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <span className="flex w-full items-center gap-2.5">
            <Skeleton shimmer={false} className="h-5 w-5 flex-none rounded-[var(--radius-sm)]" />
            <Skeleton
              shimmer={false}
              className="h-2.5"
              style={{ width: `${52 + ((i * 23) % 34)}%` }}
            />
          </span>
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** A link being read right now. The title itself sweeps; the row is the item. */
function PendingRow({ url }: { url: string }) {
  const host = hostOf(url);
  return (
    <div className={ROW} role="status" aria-live="polite">
      <span className="flex w-full items-center gap-2.5">
        <Skeleton shimmer={false} className="h-5 w-5 flex-none rounded-[var(--radius-sm)]" />
        <ShimmerText className="type-body min-w-0 flex-1 truncate text-foreground">
          {host ?? url}
        </ShimmerText>
      </span>
    </div>
  );
}
