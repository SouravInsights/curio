"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowSquareOut,
  CaretLeft,
  CaretRight,
  Check,
  Plus,
} from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { SegmentedControl } from "@curio/ui/components/ui/segmented-control";
import { cn } from "@curio/ui/lib/utils";
import {
  useDiscoverLists,
  useFollowReader,
  useFollowingLists,
  useMyLists,
  usePublicList,
  usePublicProfile,
  useReaders,
  useSaveList,
} from "@/lib/queries";
import { useLocal } from "@/lib/local/provider";
import { ReaderAvatar } from "./ReaderAvatar";
import { Skeleton, SkeletonGroup } from "./Loading";
import type { DiscoverList, MyList, ReaderCard } from "@/lib/api";

/**
 * Discover, the way every other destination works: a feed in the list pane, the
 * thing you picked in the middle.
 *
 * Three segments, one rule. **Lists** is what other readers published, newest
 * first. **People** is the readers behind those lists. **Following** is the same
 * feed, filtered to the people you chose. Following is a subscription, the one
 * kind of growth the product allows — nothing is pushed, nothing is ranked, and
 * a reader's library is never readable, only the lists they published.
 *
 * The feed is posts, not an index: who published it, what it is called, what it
 * is about, how much is in it. The first item is open before you touch anything.
 * It is not an algorithmic feed; it is ordered by when it was published, and
 * that is the whole rule.
 */

/** What the middle column is showing. One thing at a time. */
export type DiscoverSelection =
  | { kind: "list"; slug: string }
  | { kind: "reader"; handle: string }
  | null;

type Segment = "lists" | "people" | "following";

function hostOf(url: string | null): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/** The list pane: segments, then the rows for the segment. */
export function DiscoverPane({
  selection,
  onSelect,
  autoSelect = true,
}: {
  selection: DiscoverSelection;
  onSelect: (next: DiscoverSelection) => void;
  /**
   * Open the first thing on arrival. On a desk the middle column is always
   * there, so an empty one is a question the reader did not ask. On a phone the
   * detail replaces the feed, so auto-opening would fight the back button.
   */
  autoSelect?: boolean;
}) {
  const [segment, setSegment] = useState<Segment>("lists");

  const discover = useDiscoverLists();
  const readers = useReaders(segment === "people");
  const following = useFollowingLists(segment === "following");
  const mine = useMyLists();

  const lists = discover.data ?? [];
  const mySlugs = new Set((mine.data ?? []).map((list) => list.slug));

  // The rows the active segment shows. `people` is its own shape; the other two
  // are lists and differ only in which query answered.
  const feed: DiscoverList[] =
    segment === "following" ? (following.data ?? []) : segment === "lists" ? lists : [];

  useEffect(() => {
    if (!autoSelect || selection) return;
    if (segment === "people") {
      const first = readers.data?.[0];
      if (first) onSelect({ kind: "reader", handle: first.handle });
    } else if (feed.length > 0) {
      onSelect({ kind: "list", slug: feed[0]!.slug });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSelect, selection, segment, feed.length, readers.data?.length]);

  function pickSegment(next: Segment) {
    setSegment(next);
    // The middle belongs to the segment: clear it so the first row can open.
    onSelect(null);
  }

  return (
    <aside className="flex h-full min-w-0 flex-col bg-sidebar">
      <header className="header-bar flex shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <h1 className="type-heading min-w-0 truncate">Discover</h1>
        <span className="type-meta flex-none tabular-nums text-faint-foreground">
          {segment === "people" ? (readers.data ?? []).length : feed.length}
        </span>
      </header>

      <div className="shrink-0 border-b border-border px-3 py-2">
        <SegmentedControl
          label="What to discover"
          value={segment}
          onChange={pickSegment}
          options={[
            { value: "lists", label: "Lists" },
            { value: "people", label: "People" },
            { value: "following", label: "Following" },
          ]}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col scroll-contain scroll-thin overflow-y-auto pb-6">
        {segment === "people" ? (
          <ReaderRows
            readers={readers.data ?? []}
            loading={readers.isLoading}
            selectedHandle={selection?.kind === "reader" ? selection.handle : null}
            onSelect={onSelect}
          />
        ) : segment === "following" ? (
          <FollowingRows
            lists={feed}
            loading={following.isLoading}
            mySlugs={mySlugs}
            selectedSlug={selection?.kind === "list" ? selection.slug : null}
            onSelect={onSelect}
            onFindPeople={() => pickSegment("people")}
          />
        ) : (
          <ListRows
            lists={lists}
            loading={discover.isLoading}
            mySlugs={mySlugs}
            selectedSlug={selection?.kind === "list" ? selection.slug : null}
            onSelect={onSelect}
          />
        )}
      </div>
    </aside>
  );
}

/** The published-lists feed. */
function ListRows({
  lists,
  loading,
  mySlugs,
  selectedSlug,
  onSelect,
}: {
  lists: DiscoverList[];
  loading: boolean;
  mySlugs: Set<string>;
  selectedSlug: string | null;
  onSelect: (next: DiscoverSelection) => void;
}) {
  if (loading) return <RowsSkeleton />;
  if (lists.length === 0) return <EmptyDiscover />;
  return (
    <>
      {lists.map((list) => (
        <ListRow
          key={list.slug}
          list={list}
          mine={mySlugs.has(list.slug)}
          active={list.slug === selectedSlug}
          onSelect={() => onSelect({ kind: "list", slug: list.slug })}
        />
      ))}
    </>
  );
}

/** The same feed, filtered to the readers the reader follows. */
function FollowingRows({
  lists,
  loading,
  mySlugs,
  selectedSlug,
  onSelect,
  onFindPeople,
}: {
  lists: DiscoverList[];
  loading: boolean;
  mySlugs: Set<string>;
  selectedSlug: string | null;
  onSelect: (next: DiscoverSelection) => void;
  onFindPeople: () => void;
}) {
  if (loading) return <RowsSkeleton />;
  if (lists.length === 0) {
    return (
      <div className="px-3 py-8">
        <p className="type-body text-foreground">No lists yet from the people you follow.</p>
        <p className="type-caption mt-1.5">
          Following is a subscription, nothing more: their published lists show up here, and nothing
          else from their library is ever visible.
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={onFindPeople}>
          Find people
        </Button>
      </div>
    );
  }
  return (
    <>
      {lists.map((list) => (
        <ListRow
          key={list.slug}
          list={list}
          mine={mySlugs.has(list.slug)}
          active={list.slug === selectedSlug}
          onSelect={() => onSelect({ kind: "list", slug: list.slug })}
        />
      ))}
    </>
  );
}

/** Readers who published a list, newest output first. */
function ReaderRows({
  readers,
  loading,
  selectedHandle,
  onSelect,
}: {
  readers: ReaderCard[];
  loading: boolean;
  selectedHandle: string | null;
  onSelect: (next: DiscoverSelection) => void;
}) {
  if (loading) return <RowsSkeleton />;
  if (readers.length === 0) {
    return (
      <div className="px-3 py-8">
        <p className="type-body text-foreground">No readers yet.</p>
        <p className="type-caption mt-1.5">
          A reader appears here when they publish a list. Publish one and you are in it.
        </p>
      </div>
    );
  }
  return (
    <>
      {readers.map((reader) => {
        const active = reader.handle === selectedHandle;
        return (
          <div
            key={reader.handle}
            className={cn(
              "flex items-center gap-2 border-b border-border/35 px-3 py-3 last:border-b-0",
              active ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]",
            )}
          >
            <button
              type="button"
              onClick={() => onSelect({ kind: "reader", handle: reader.handle })}
              aria-current={active}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <ReaderAvatar name={reader.handle} look={reader.look} size={32} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5">
                  <span className="type-body truncate text-foreground">{reader.name}</span>
                  <span className="type-meta fade-truncate text-faint-foreground">
                    @{reader.handle}
                  </span>
                </span>
                <span className="type-meta line-clamp-1 text-muted-foreground">
                  {reader.bio ||
                    `${reader.listCount} ${reader.listCount === 1 ? "list" : "lists"}`}
                </span>
              </span>
            </button>
            <FollowButton handle={reader.handle} following={reader.following} />
          </div>
        );
      })}
    </>
  );
}

/** One row in the feed. */
function ListRow({
  list,
  mine,
  active,
  onSelect,
}: {
  list: DiscoverList;
  mine: boolean;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active}
      className={cn(
        "flex flex-col gap-1.5 border-b border-border/35 px-3 py-3.5 text-left transition-colors last:border-b-0",
        active ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]",
      )}
    >
      <span className="flex items-center gap-2">
        <ReaderAvatar name={list.author.handle} look={list.author.look} size={20} />
        <span className="type-meta fade-truncate min-w-0 flex-1 text-muted-foreground">
          @{list.author.handle}
          {mine ? " · yours" : ""}
        </span>
        <span className="type-meta flex-none tabular-nums text-faint-foreground">
          {list.itemCount}
        </span>
      </span>
      <span className="type-body text-pretty text-foreground">{list.title}</span>
      {list.description ? (
        <span className="type-meta line-clamp-2 text-muted-foreground">{list.description}</span>
      ) : null}
    </button>
  );
}

/** A small, unmissable toggle: it is the whole of following. */
function FollowButton({ handle, following }: { handle: string; following: boolean }) {
  const follow = useFollowReader();
  return (
    <Button
      size="sm"
      variant={following ? "ghost" : "outline"}
      aria-pressed={following}
      disabled={follow.isPending}
      onClick={() => follow.mutate({ handle, follow: !following })}
      className={cn("flex-none px-2.5", following && "text-muted-foreground")}
    >
      {following ? "Following" : "Follow"}
    </Button>
  );
}

function RowsSkeleton() {
  return (
    <SkeletonGroup label="Finding lists">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="flex flex-col gap-2 border-b border-border/35 px-3 py-3.5"
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <div className="flex items-center gap-2">
            <Skeleton shimmer={false} className="h-5 w-5 flex-none rounded-full" />
            <Skeleton shimmer={false} className="h-2.5 w-24" />
          </div>
          <Skeleton shimmer={false} className="h-3 w-4/5" />
          <Skeleton shimmer={false} className="h-2.5 w-3/5" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** The middle column: a list, or a reader, by what is selected. */
export function DiscoverDetail({
  selection,
  onNavigate,
  onOpenLibrary,
  onEdit,
  onBack,
}: {
  selection: DiscoverSelection;
  onNavigate: (next: DiscoverSelection) => void;
  onOpenLibrary: () => void;
  /** Reopen the publish screen when the list is the reader's own. */
  onEdit?: (list: MyList) => void;
  /** On a phone the detail replaces the feed, so it needs a way back. */
  onBack?: () => void;
}) {
  if (!selection) {
    return (
      <div className="grid h-full place-items-center bg-background px-6">
        <p className="type-caption max-w-[22rem] text-center">
          Pick a list or a reader on the left. Nothing shows up here unless you chose it.
        </p>
      </div>
    );
  }
  if (selection.kind === "reader") {
    return <ReaderProfile handle={selection.handle} onNavigate={onNavigate} onBack={onBack} />;
  }
  return (
    <ListDetail
      slug={selection.slug}
      onNavigate={onNavigate}
      onOpenLibrary={onOpenLibrary}
      onEdit={onEdit}
      onBack={onBack}
    />
  );
}

/** A reader's profile, in the app: who they are, and what they published. */
function ReaderProfile({
  handle,
  onNavigate,
  onBack,
}: {
  handle: string;
  onNavigate: (next: DiscoverSelection) => void;
  onBack?: () => void;
}) {
  const profile = usePublicProfile(handle);

  if (profile.isLoading) {
    return (
      <div className="mx-auto w-full max-w-[640px] px-5 py-12 md:px-10">
        <div className="flex items-center gap-4">
          <Skeleton shimmer={false} className="h-16 w-16 flex-none rounded-full" />
          <div className="flex-1">
            <Skeleton shimmer={false} className="h-6 w-1/3" />
            <Skeleton shimmer={false} className="mt-2 h-4 w-1/4" />
          </div>
        </div>
        <Skeleton shimmer={false} className="mt-8 h-3 w-4/5" />
        <Skeleton shimmer={false} className="mt-3 h-3 w-3/5" />
      </div>
    );
  }

  const data = profile.data;
  if (!data) {
    return (
      <div className="grid h-full place-items-center bg-background px-6">
        <p className="type-caption">No reader with that handle.</p>
      </div>
    );
  }

  return (
    <div className="scroll-contain scroll-thin h-full overflow-y-auto bg-background">
      {onBack ? (
        <div className="header-bar sticky top-0 z-10 flex items-center gap-1 border-b border-border bg-background px-2">
          <Button variant="ghost" size="icon-sm" aria-label="All readers" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <span className="type-heading min-w-0 truncate">Reader</span>
        </div>
      ) : null}

      <div className="mx-auto w-full max-w-[640px] px-5 pb-20 pt-10 md:px-10 md:pt-14">
        <div className="flex items-start gap-4">
          <ReaderAvatar name={data.handle} look={data.look} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="type-title truncate">{data.name}</h1>
            <p className="type-body text-faint-foreground">@{data.handle}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <FollowButton handle={data.handle} following={data.following} />
              <span className="type-meta tabular-nums text-muted-foreground">
                {data.followers} {data.followers === 1 ? "follower" : "followers"} ·{" "}
                {data.lists.length} {data.lists.length === 1 ? "list" : "lists"}
              </span>
            </div>
          </div>
          <Button
            asChild
            variant="ghost"
            size="icon-sm"
            aria-label="Open the public profile"
            className="text-muted-foreground"
          >
            <a href={`/readers/${data.handle}`} target="_blank" rel="noreferrer">
              <ArrowSquareOut className="h-4 w-4" />
            </a>
          </Button>
        </div>

        {data.bio ? <p className="type-body mt-6 text-muted-foreground">{data.bio}</p> : null}

        <h2 className="type-label mt-10">Lists</h2>
        {data.lists.length === 0 ? (
          <p className="type-caption mt-3 text-faint-foreground">Nothing published yet.</p>
        ) : (
          <ul className="mt-1 flex flex-col">
            {data.lists.map((list) => (
              <li key={list.slug} className="border-b border-border/35 last:border-b-0">
                <button
                  type="button"
                  onClick={() => onNavigate({ kind: "list", slug: list.slug })}
                  className="flex w-full flex-col gap-0.5 py-3.5 text-left"
                >
                  <span className="type-body text-foreground">{list.title}</span>
                  {list.description ? (
                    <span className="type-meta line-clamp-1 text-muted-foreground">
                      {list.description}
                    </span>
                  ) : null}
                  <span className="type-meta text-faint-foreground">
                    {list.itemCount} {list.itemCount === 1 ? "piece" : "pieces"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The middle: one list, in full. */
function ListDetail({
  slug,
  onNavigate,
  onOpenLibrary,
  onEdit,
  onBack,
}: {
  slug: string;
  onNavigate: (next: DiscoverSelection) => void;
  onOpenLibrary: () => void;
  onEdit?: (list: MyList) => void;
  onBack?: () => void;
}) {
  const list = usePublicList(slug);
  const mine = useMyLists();
  const discover = useDiscoverLists();

  const slugs = (discover.data ?? []).map((row) => row.slug);
  const at = slugs.indexOf(slug);
  const newer = at > 0 ? slugs[at - 1]! : null;
  const older = at >= 0 && at < slugs.length - 1 ? slugs[at + 1]! : null;

  if (list.isLoading) {
    return (
      <div className="mx-auto w-full max-w-[640px] px-5 py-12 md:px-10">
        <Skeleton shimmer={false} className="h-6 w-2/3" />
        <Skeleton shimmer={false} className="mt-4 h-4 w-40" />
        <Skeleton shimmer={false} className="mt-8 h-3 w-full" />
        <Skeleton shimmer={false} className="mt-3 h-3 w-4/5" />
      </div>
    );
  }

  const data = list.data;
  if (!data) {
    return (
      <div className="grid h-full place-items-center bg-background px-6">
        <p className="type-caption">That list is not published any more.</p>
      </div>
    );
  }

  const count = data.items.length;
  // Your own list is not something to save into your own library — the pieces
  // are already there. It is something to edit.
  const own = (mine.data ?? []).find((row) => row.slug === data.slug) ?? null;

  return (
    <div className="scroll-contain scroll-thin h-full overflow-y-auto bg-background">
      {onBack ? (
        <div className="header-bar sticky top-0 z-10 flex items-center gap-1 border-b border-border bg-background px-2">
          <Button variant="ghost" size="icon-sm" aria-label="All lists" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <span className="type-heading min-w-0 truncate">List</span>
        </div>
      ) : null}

      <div className="mx-auto w-full max-w-[640px] px-5 pb-20 pt-8 md:px-10 md:pt-12">
        <h1 className="type-title text-balance">{data.title}</h1>

        <div className="mt-4 flex items-center gap-2.5">
          <ReaderAvatar name={data.author.handle} look={data.author.look} size={28} />
          <button
            type="button"
            onClick={() => onNavigate({ kind: "reader", handle: data.author.handle })}
            className="type-body min-w-0 truncate text-foreground underline-offset-4 hover:underline"
          >
            @{data.author.handle}
          </button>
          <span className="type-meta flex-none text-muted-foreground">
            · {count} {count === 1 ? "piece" : "pieces"}
          </span>

          <div className="ml-auto flex flex-none items-center gap-2">
            {/* Move through the feed without going back to the column to find
                your place. The index is newest-first, so up is newer. */}
            {slugs.length > 1 ? (
              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Newer list"
                  disabled={!newer}
                  onClick={() => newer && onNavigate({ kind: "list", slug: newer })}
                  className="text-muted-foreground"
                >
                  <CaretLeft className="h-4 w-4" />
                </Button>
                <span className="type-meta tabular-nums text-faint-foreground">
                  {at + 1}/{slugs.length}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Older list"
                  disabled={!older}
                  onClick={() => older && onNavigate({ kind: "list", slug: older })}
                  className="text-muted-foreground"
                >
                  <CaretRight className="h-4 w-4" />
                </Button>
              </div>
            ) : null}

            {own ? (
              <>
                <span className="type-meta text-muted-foreground">Yours</span>
                <Button size="sm" variant="ghost" onClick={() => onEdit?.(own)} className="px-2">
                  Edit
                </Button>
              </>
            ) : (
              <SaveListButton key={data.slug} slug={data.slug} onOpenLibrary={onOpenLibrary} />
            )}
            <Button
              asChild
              variant="ghost"
              size="icon-sm"
              aria-label="Open the public page"
              className="text-muted-foreground"
            >
              <a href={`/lists/${data.slug}`} target="_blank" rel="noreferrer">
                <ArrowSquareOut className="h-4 w-4" />
              </a>
            </Button>
          </div>
        </div>

        {data.description ? (
          <p className="type-body mt-4 text-muted-foreground">{data.description}</p>
        ) : null}

        <ol className="mt-8 flex flex-col">
          {data.items.map((item, index) => {
            const host = hostOf(item.url);
            return (
              <li
                key={`${item.title}-${index}`}
                className="flex gap-3 border-b border-border/35 py-3.5 last:border-b-0"
              >
                <span className="type-meta w-4 flex-none pt-[3px] text-right tabular-nums text-muted-foreground">
                  {index + 1}
                </span>
                {host ? (
                  <img
                    src={`https://www.google.com/s2/favicons?sz=64&domain=${host}`}
                    alt=""
                    loading="lazy"
                    className="mt-[3px] h-4 w-4 flex-none rounded-[var(--radius-sm)]"
                  />
                ) : (
                  <span className="mt-[3px] h-4 w-4 flex-none rounded-[var(--radius-sm)] bg-muted" />
                )}
                <div className="min-w-0 flex-1">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="type-body block text-foreground underline-offset-4 hover:underline"
                    >
                      {item.title}
                    </a>
                  ) : (
                    <span className="type-body block text-foreground">{item.title}</span>
                  )}
                  <p className="type-meta mt-0.5 text-muted-foreground">
                    {item.site || item.author || item.kind}
                  </p>
                  {item.note ? (
                    <p className="type-caption mt-1.5 border-l-2 border-border pl-3">{item.note}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** One action, and it says what happened: the pieces land in your library. */
function SaveListButton({ slug, onOpenLibrary }: { slug: string; onOpenLibrary: () => void }) {
  const save = useSaveList();
  const { sync } = useLocal();
  const [saved, setSaved] = useState<{ added: number; skipped: number } | null>(null);

  function take() {
    save.mutate(slug, {
      onSuccess: (result) => {
        setSaved({ added: result.added, skipped: result.skipped });
        void sync?.run();
      },
    });
  }

  if (saved) {
    return (
      <Button size="sm" variant="ghost" onClick={onOpenLibrary} className="gap-1.5 px-2">
        <Check className="h-3.5 w-3.5" weight="bold" />
        {saved.added > 0
          ? `Added ${saved.added}${saved.skipped ? `, ${saved.skipped} already here` : ""}`
          : "Already in your library"}
      </Button>
    );
  }

  return (
    <Button size="sm" onClick={take} disabled={save.isPending} className="gap-1.5">
      <Plus className="h-3.5 w-3.5" weight="bold" />
      {save.isPending ? "Adding…" : "Save to my library"}
    </Button>
  );
}

function EmptyDiscover() {
  return (
    <div className="px-3 py-8">
      <p className="type-body text-foreground">No lists published yet.</p>
      <p className="type-caption mt-1.5">
        A reading list is a finished thing somebody made, not a feed. Publish one from your library
        and it shows up here for the next reader.
      </p>
    </div>
  );
}
