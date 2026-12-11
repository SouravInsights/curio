"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowSquareOut,
  CaretLeft,
  CaretRight,
  Check,
  Compass,
  Plus,
  ShareNetwork,
  UserPlus,
  Users,
} from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { toast } from "@curio/ui/components/toast";
import { cn } from "@curio/ui/lib/utils";
import {
  useAcceptShare,
  useDiscoverLists,
  useDismissShare,
  useFollowReader,
  useMe,
  useMyLists,
  usePublicList,
  usePublicProfile,
  useSaveList,
  type DiscoverFeed,
  type DiscoverSegment,
} from "@/data/queries";
import { SiteIcon } from "@/components/SiteIcon";
import { useLocal } from "@/local/provider";
import { guestSaveList } from "@/local/guest";
import { ReaderAvatar } from "./ReaderAvatar";
import { Skeleton, SkeletonGroup } from "@/shell/Skeleton";
import type { DiscoverList, MyList, ReaderCard, ReceivedShare } from "@/data/api";

/**
 * Discover, the way every other destination works: an index in the list pane,
 * the thing you picked in the middle.
 *
 * Discover is *other readers*. Three segments, one rule:
 *
 * - **Lists**: lists other readers published, newest first.
 * - **People**: the readers behind those lists.
 * - **Following**: the same feed, filtered to the readers you chose.
 *
 * You never appear in your own Discover. Your lists are in your library and on
 * your profile; the room you go to find someone else's should not recommend
 * them back to you. Following is a subscription, the one kind of growth the
 * product allows: nothing is pushed, nothing is ranked, and a reader's library
 * is never readable, only the lists they published.
 */

/** What the middle column is showing. One thing at a time. */
export type DiscoverSelection =
  | { kind: "list"; slug: string }
  | { kind: "reader"; handle: string }
  | { kind: "share"; listId: number }
  | null;

const SEGMENTS: { value: DiscoverSegment; label: string }[] = [
  { value: "lists", label: "Lists" },
  { value: "people", label: "People" },
  { value: "following", label: "Following" },
  { value: "shared", label: "Shared" },
];

/** The list pane: segments in the header, then the rows for the segment. */
export function Discover({
  segment,
  feed,
  onSegment,
  selection,
  onSelect,
  autoSelect = true,
  guest = false,
  onSignIn,
}: {
  segment: DiscoverSegment;
  feed: DiscoverFeed;
  onSegment: (next: DiscoverSegment) => void;
  selection: DiscoverSelection;
  onSelect: (next: DiscoverSelection) => void;
  /**
   * Open the first thing on arrival. On a desk the middle column is always
   * there, so an empty one is a question the reader did not ask. On a phone the
   * detail replaces the index, so auto-opening would fight the back button.
   */
  autoSelect?: boolean;
  /** A visitor with no account. Following needs one, so the tab is not offered. */
  guest?: boolean;
  onSignIn?: () => void;
}) {
  const activeHandle = selection?.kind === "reader" ? selection.handle : null;
  const activeSlug = selection?.kind === "list" ? selection.slug : null;
  const activeShare = selection?.kind === "share" ? selection.listId : null;
  // Following and Shared both need an account, so neither tab is offered to a guest.
  const segments = guest
    ? SEGMENTS.filter((item) => item.value !== "following" && item.value !== "shared")
    : SEGMENTS;

  // The first row of the active segment, as a primitive, so the effect below
  // fires when the data arrives and not on every render.
  const firstHandle = segment === "people" ? (feed.readers[0]?.handle ?? null) : null;
  const firstSlug =
    segment === "people" || segment === "shared"
      ? null
      : ((segment === "following" ? feed.following[0]?.slug : feed.lists[0]?.slug) ?? null);
  const firstShare = segment === "shared" ? (feed.shared[0]?.listId ?? null) : null;

  useEffect(() => {
    if (!autoSelect || selection) return;
    if (firstHandle) onSelect({ kind: "reader", handle: firstHandle });
    else if (firstSlug) onSelect({ kind: "list", slug: firstSlug });
    else if (firstShare) onSelect({ kind: "share", listId: firstShare });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSelect, selection, firstHandle, firstSlug, firstShare]);

  return (
    <aside className="flex h-full min-w-0 flex-col bg-sidebar">
      {/* The bar is the header, and each tab owns an equal third of it. Not
          little chips floating at one end: the tabs fill the header, and the
          active one is the one with the rule under it. */}
      <header className="header-bar flex shrink-0 items-stretch border-b border-border">
        <div role="tablist" aria-label="Discover sections" className="flex w-full items-stretch">
          {segments.map((item) => {
            const active = segment === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (!active) onSegment(item.value);
                }}
                className={cn(
                  "relative flex flex-1 items-center justify-center px-2 text-[13px] font-medium transition-colors",
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-0 -bottom-px h-[2px] transition-colors",
                    active ? "bg-foreground" : "bg-transparent",
                  )}
                />
              </button>
            );
          })}
        </div>
      </header>

      <div
        role="tabpanel"
        className="flex min-h-0 flex-1 flex-col scroll-contain scroll-thin overflow-y-auto pb-6"
      >
        {segment === "people" ? (
          <ReaderList
            readers={feed.readers}
            loading={feed.loading}
            selectedHandle={activeHandle}
            onSelect={onSelect}
            guest={guest}
            onSignIn={onSignIn}
          />
        ) : segment === "following" ? (
          <FollowingList
            lists={feed.following}
            loading={feed.loading}
            selectedSlug={activeSlug}
            onSelect={onSelect}
            onFindPeople={() => onSegment("people")}
          />
        ) : segment === "shared" ? (
          <SharedList
            shares={feed.shared}
            loading={feed.loading}
            selectedListId={activeShare}
            onSelect={onSelect}
          />
        ) : (
          <ListsList
            lists={feed.lists}
            loading={feed.loading}
            myListSlugs={feed.myListSlugs}
            selectedSlug={activeSlug}
            onSelect={onSelect}
          />
        )}
      </div>
    </aside>
  );
}

/**
 * The published-lists feed.
 *
 * Your own lists come first, under a "Your lists" heading; everyone else's
 * follow. Ownership is a **group**, not a badge: that is how a library, a feed
 * or a files app separates "mine" from "theirs", and it needs no label on the
 * row to read. When there is only one group, there is no heading to add noise.
 */
function ListsList({
  lists,
  loading,
  myListSlugs,
  selectedSlug,
  onSelect,
}: {
  lists: DiscoverList[];
  loading: boolean;
  myListSlugs: Set<string>;
  selectedSlug: string | null;
  onSelect: (next: DiscoverSelection) => void;
}) {
  if (loading) return <RowsSkeleton />;
  if (lists.length === 0) {
    return (
      <EmptyIndex
        icon={<Compass className="h-4 w-4" weight="bold" />}
        title="No lists published yet"
        body="A list is a finished thing someone made. Publish one from your library and it shows up here for the next reader."
      />
    );
  }

  const mine = lists.filter((list) => myListSlugs.has(list.slug));
  const others = lists.filter((list) => !myListSlugs.has(list.slug));
  const grouped = mine.length > 0 && others.length > 0;

  const rows = (group: DiscoverList[]) =>
    group.map((list) => (
      <ListRow
        key={list.slug}
        list={list}
        active={list.slug === selectedSlug}
        onSelect={() => onSelect({ kind: "list", slug: list.slug })}
      />
    ));

  // No own lists (or no others): one unlabelled feed, exactly as before.
  if (!grouped) return <>{rows(lists)}</>;

  return (
    <>
      <SectionLabel count={mine.length}>Your lists</SectionLabel>
      {rows(mine)}
      <SectionLabel count={others.length}>From other readers</SectionLabel>
      {rows(others)}
    </>
  );
}

/**
 * A section heading: the label, and how many rows are under it — nothing else.
 * No rule, no chip. The type and the space around it are the whole design.
 */
function SectionLabel({ children, count }: { children: React.ReactNode; count: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-3 pb-1.5 pt-4">
      <p className="type-label">{children}</p>
      <span className="text-[11px] tabular-nums text-faint-foreground">{count}</span>
    </div>
  );
}

/** The same feed, filtered to the readers the reader follows. */
function FollowingList({
  lists,
  loading,
  selectedSlug,
  onSelect,
  onFindPeople,
}: {
  lists: DiscoverList[];
  loading: boolean;
  selectedSlug: string | null;
  onSelect: (next: DiscoverSelection) => void;
  onFindPeople: () => void;
}) {
  if (loading) return <RowsSkeleton />;
  if (lists.length === 0) {
    return (
      <EmptyIndex
        icon={<UserPlus className="h-4 w-4" weight="bold" />}
        title="Nothing to read yet"
        body="Follow a reader and their published lists show up here. Nothing else from their library is ever visible."
        action={
          <Button size="sm" variant="outline" onClick={onFindPeople}>
            Find people
          </Button>
        }
      />
    );
  }
  return (
    <>
      {lists.map((list) => (
        <ListRow
          key={list.slug}
          list={list}
          active={list.slug === selectedSlug}
          onSelect={() => onSelect({ kind: "list", slug: list.slug })}
        />
      ))}
    </>
  );
}

/** Readers who published a list, newest output first. */
function ReaderList({
  readers,
  loading,
  selectedHandle,
  onSelect,
  guest = false,
  onSignIn,
}: {
  readers: ReaderCard[];
  loading: boolean;
  selectedHandle: string | null;
  onSelect: (next: DiscoverSelection) => void;
  guest?: boolean;
  onSignIn?: () => void;
}) {
  if (loading) return <RowsSkeleton />;
  if (readers.length === 0) {
    return (
      <EmptyIndex
        icon={<Users className="h-4 w-4" weight="bold" />}
        title="No readers yet"
        body="A reader appears here when they publish a list. Publish one and you are in it."
      />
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
              "flex items-center gap-3 border-b border-border/35 px-3 py-3 transition-colors last:border-b-0",
              active ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]",
            )}
          >
            <button
              type="button"
              onClick={() => onSelect({ kind: "reader", handle: reader.handle })}
              aria-current={active}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <ReaderAvatar name={reader.handle} look={reader.look} size={36} />
              <span className="min-w-0 flex-1">
                <span className="type-body block truncate text-foreground">{reader.name}</span>
                <span className="type-meta block truncate text-faint-foreground">
                  @{reader.handle}
                </span>
                {reader.bio ? (
                  <span className="type-meta mt-0.5 line-clamp-1 block text-muted-foreground">
                    {reader.bio}
                  </span>
                ) : null}
              </span>
            </button>
            <FollowButton
              handle={reader.handle}
              following={reader.following}
              guest={guest}
              onSignIn={onSignIn}
            />
          </div>
        );
      })}
    </>
  );
}

/**
 * One row in the feed: the list first, then what it is, then who made it. The
 * title leads because that is what the reader is scanning for; the byline is
 * provenance and sits underneath, the author on the left and the count at the
 * far edge — the same two-ends meta line the library's rows use, so the feed
 * and the library read as one list.
 */
function ListRow({
  list,
  active,
  onSelect,
}: {
  list: DiscoverList;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active}
      className={cn(
        "flex w-full items-start gap-3 border-b border-border/35 px-3 py-3 text-left transition-colors last:border-b-0",
        active ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]",
      )}
    >
      <ReaderAvatar name={list.author.handle} look={list.author.look} size={30} className="flex-none" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="type-body line-clamp-2 text-foreground">{list.title}</span>
        {list.description ? (
          <span className="type-caption line-clamp-2 text-muted-foreground">
            {list.description}
          </span>
        ) : null}
        {/* The handle gets the whole row it needs; the count sits at the edge.
            `fade-truncate` is a mask, so it must own a flex track — sized to
            its text it would dim the last letters even when there is room. */}
        <span className="flex w-full items-baseline justify-between gap-3">
          <span className="type-meta fade-truncate min-w-0 flex-1 text-faint-foreground">
            @{list.author.handle}
          </span>
          <span className="type-meta flex-none tabular-nums text-faint-foreground">
            {list.itemCount} {list.itemCount === 1 ? "piece" : "pieces"}
          </span>
        </span>
      </span>
    </button>
  );
}

/** A small, unmissable toggle: it is the whole of following. */
function FollowButton({
  handle,
  following,
  size = "sm",
  guest = false,
  onSignIn,
}: {
  handle: string;
  following: boolean;
  size?: "sm" | "default";
  guest?: boolean;
  onSignIn?: () => void;
}) {
  const follow = useFollowReader();
  // A guest cannot follow — that is the one edge that needs an account. The
  // button still appears, and it is the invitation rather than a dead control.
  return (
    <Button
      size={size}
      variant={following ? "outline" : "default"}
      aria-pressed={following}
      disabled={!guest && follow.isPending}
      onClick={() =>
        guest
          ? onSignIn?.()
          : follow.mutate(
              { handle, follow: !following },
              { onError: () => toast.error("Could not update who you follow. Try again.") },
            )
      }
      className={cn("flex-none", following && "text-muted-foreground")}
    >
      {following ? "Following" : "Follow"}
    </Button>
  );
}

/**
 * Lists addressed to this reader by name, waiting to be accepted.
 *
 * A place, not a feed: it only holds shares someone aimed at this reader, and a
 * share leaves it once it is added or dismissed. Accept is the whole point, so
 * it lives in the detail; the row is quiet.
 */
function SharedList({
  shares,
  loading,
  selectedListId,
  onSelect,
}: {
  shares: ReceivedShare[];
  loading: boolean;
  selectedListId: number | null;
  onSelect: (next: DiscoverSelection) => void;
}) {
  if (loading) return <RowsSkeleton />;
  if (shares.length === 0) {
    return (
      <EmptyIndex
        icon={<ShareNetwork className="h-4 w-4" weight="bold" />}
        title="Nothing shared with you"
        body="When another reader shares a list with you by name, it waits here until you add it to your library."
      />
    );
  }
  return (
    <>
      {shares.map((share) => (
        <SharedRow
          key={share.listId}
          share={share}
          active={share.listId === selectedListId}
          onSelect={() => onSelect({ kind: "share", listId: share.listId })}
        />
      ))}
    </>
  );
}

/** The same row language as a list, with the sharer named and no count churn. */
function SharedRow({
  share,
  active,
  onSelect,
}: {
  share: ReceivedShare;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active}
      className={cn(
        "flex w-full items-start gap-3 border-b border-border/35 px-3 py-3 text-left transition-colors last:border-b-0",
        active ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]",
      )}
    >
      <ReaderAvatar name={share.handle} look={share.look} size={30} className="flex-none" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="type-body line-clamp-2 text-foreground">{share.title}</span>
        {share.description ? (
          <span className="type-caption line-clamp-2 text-muted-foreground">
            {share.description}
          </span>
        ) : null}
        <span className="flex w-full items-baseline justify-between gap-3">
          <span className="type-meta fade-truncate min-w-0 flex-1 text-faint-foreground">
            from @{share.handle}
          </span>
          <span className="type-meta flex-none tabular-nums text-faint-foreground">
            {share.itemCount} {share.itemCount === 1 ? "piece" : "pieces"}
          </span>
        </span>
      </span>
    </button>
  );
}

/**
 * A named share, opened. The preview is what the sharer chose, and the one
 * action adds every piece to the library. Nothing arrives before that tap.
 */
function SharedDetail({
  share,
  onBack,
  onOpenLibrary,
}: {
  share: ReceivedShare | null;
  onBack?: () => void;
  onOpenLibrary: () => void;
}) {
  const accept = useAcceptShare();
  const dismiss = useDismissShare();
  const { sync } = useLocal();

  return (
    <div className="scroll-contain scroll-thin h-full overflow-y-auto bg-background">
      {onBack ? <DetailHeader title={share?.title ?? "Shared with you"} onBack={onBack} /> : null}

      {!share ? (
        <EmptyState
          icon={<ShareNetwork className="h-5 w-5" weight="bold" />}
          title="Nothing open"
          body="Pick a shared list on the left to see what someone sent you."
        />
      ) : (
        <div className="mx-auto w-full max-w-[640px] px-5 pb-20 pt-8 md:px-10 md:pt-12">
          <p className="type-label text-faint-foreground">Shared with you</p>
          <h1 className="type-title mt-2 text-balance">{share.title}</h1>

          <div className="mt-5 flex items-center gap-3">
            <ReaderAvatar name={share.handle} look={share.look} size={36} />
            <div className="min-w-0">
              <p className="type-body truncate text-foreground">{share.name || `@${share.handle}`}</p>
              <p className="type-meta text-faint-foreground">
                @{share.handle} · {share.itemCount} {share.itemCount === 1 ? "piece" : "pieces"}
              </p>
            </div>
          </div>

          {share.description ? (
            <p className="type-body mt-5 text-muted-foreground">{share.description}</p>
          ) : null}

          <ol className="mt-8 flex flex-col gap-2.5">
            {share.preview.map((title, index) => (
              <li key={`${title}-${index}`} className="flex gap-3">
                <span className="type-meta w-5 flex-none text-right tabular-nums text-faint-foreground">
                  {index + 1}
                </span>
                <span className="type-body min-w-0 text-foreground">{title}</span>
              </li>
            ))}
          </ol>

          <div className="mt-10 flex items-center gap-2 border-t border-border pt-6">
            <Button
              disabled={accept.isPending}
              onClick={() =>
                accept.mutate(share.listId, {
                  onSuccess: (result) => {
                    toast.success(
                      result.added > 0
                        ? `Added ${result.added} ${result.added === 1 ? "piece" : "pieces"} to your library.`
                        : "Everything on that list was already in your library.",
                    );
                    void sync?.run();
                    onOpenLibrary();
                  },
                  onError: () => toast.error("Could not add that list. Try again."),
                })
              }
            >
              <Plus className="h-4 w-4" weight="bold" />
              Add to my library
            </Button>
            <Button
              variant="ghost"
              disabled={dismiss.isPending}
              onClick={() =>
                dismiss.mutate(share.listId, {
                  onSuccess: () => toast.success("Dismissed. The list stays where it is."),
                  onError: () => toast.error("Could not dismiss that list."),
                })
              }
            >
              Dismiss
            </Button>
          </div>
          <p className="type-meta mt-3 text-faint-foreground">
            Nothing enters your library until you add it.
          </p>
        </div>
      )}
    </div>
  );
}

function RowsSkeleton() {
  return (
    <SkeletonGroup label="Finding readers and lists">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="flex items-start gap-3 border-b border-border/35 px-3 py-3.5"
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <Skeleton shimmer={false} className="h-8 w-8 flex-none rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton shimmer={false} className="h-2.5 w-24" />
            <Skeleton shimmer={false} className="h-3 w-4/5" />
            <Skeleton shimmer={false} className="h-2.5 w-3/5" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** The middle column: a list, a reader, or a reason there is nothing to show. */
export function DiscoverDetail({
  segment,
  count,
  loading,
  selection,
  share,
  onNavigate,
  onOpenLibrary,
  onEdit,
  onFindPeople,
  onBack,
  guest = false,
  onSignIn,
  onOpenPiece,
}: {
  segment: DiscoverSegment;
  /** How many rows the active segment has, so the empty state can be honest. */
  count: number;
  /** The index is still fetching, so "nothing here" would be a lie. */
  loading: boolean;
  selection: DiscoverSelection;
  /** The share the selection points at, when the segment is Shared. */
  share?: ReceivedShare | null;
  onNavigate: (next: DiscoverSelection) => void;
  onOpenLibrary: () => void;
  /** Reopen the publish screen when the list is the reader's own. */
  onEdit?: (list: MyList) => void;
  onFindPeople?: () => void;
  /** On a phone the detail replaces the index, so it needs a way back. */
  onBack?: () => void;
  /** A visitor with no account. */
  guest?: boolean;
  onSignIn?: () => void;
  /** Read a piece in the app, before the list is saved. Guests only. */
  onOpenPiece?: (url: string) => void;
}) {
  if (!selection) {
    // Auto-select is about to open the first row; until it does, show the shape
    // of a detail rather than an empty state that will be wrong in a moment.
    if (loading) return <DetailSkeleton />;
    return <EmptyDetail segment={segment} count={count} onFindPeople={onFindPeople} />;
  }
  if (selection.kind === "reader") {
    return (
      <ReaderProfile
        handle={selection.handle}
        onNavigate={onNavigate}
        onBack={onBack}
        guest={guest}
        onSignIn={onSignIn}
      />
    );
  }
  if (selection.kind === "share") {
    return (
      <SharedDetail share={share ?? null} onBack={onBack} onOpenLibrary={onOpenLibrary} />
    );
  }
  return (
    <ListDetail
      segment={segment}
      slug={selection.slug}
      onNavigate={onNavigate}
      onOpenLibrary={onOpenLibrary}
      onEdit={onEdit}
      onBack={onBack}
      guest={guest}
      onSignIn={onSignIn}
      onOpenPiece={onOpenPiece}
    />
  );
}

/**
 * The middle when nothing is open. It says the thing the segment is actually
 * about, not a generic "pick something": an empty Following is a dead end, so
 * it offers the way out.
 */
function EmptyDetail({
  segment,
  count,
  onFindPeople,
}: {
  segment: DiscoverSegment;
  count: number;
  onFindPeople?: () => void;
}) {
  if (segment === "shared" && count === 0) {
    return (
      <EmptyState
        icon={<ShareNetwork className="h-5 w-5" weight="bold" />}
        title="Nothing shared with you"
        body="When another reader shares a list with you by name, it waits here until you add it to your library."
      />
    );
  }
  if (segment === "following" && count === 0) {
    return (
      <EmptyState
        icon={<UserPlus className="h-5 w-5" weight="bold" />}
        title="You are not following anyone yet"
        body="Follow a reader and their published lists show up here. Nothing else from their library is ever visible."
        action={
          onFindPeople ? (
            <Button onClick={onFindPeople}>
              <Users className="h-4 w-4" weight="bold" />
              Find people
            </Button>
          ) : null
        }
      />
    );
  }
  if (count === 0) {
    return segment === "people" ? (
      <EmptyState
        icon={<Users className="h-5 w-5" weight="bold" />}
        title="No readers yet"
        body="A reader appears here when they publish a list. Publish one and you are in it."
      />
    ) : (
      <EmptyState
        icon={<Compass className="h-5 w-5" weight="bold" />}
        title="No lists published yet"
        body="A list is a finished thing someone made. When another reader publishes one, it shows up here."
      />
    );
  }
  return (
    <EmptyState
      icon={segment === "people" ? <Users className="h-5 w-5" weight="bold" /> : <Compass className="h-5 w-5" weight="bold" />}
      title="Nothing open"
      body={
        segment === "people"
          ? "Pick a reader on the left to see what they published."
          : "Pick a list on the left to read it here."
      }
    />
  );
}

/** A centered reason and, sometimes, one action. */
function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    // `min-h` rather than `h-full`: this also renders under a detail's sticky
    // header, where a full-height child would push the pane into a scroll.
    <div className="grid min-h-[70%] place-items-center bg-background px-6 py-16">
      <div className="flex w-full max-w-[24rem] flex-col items-center text-center">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-foreground/[0.04] text-muted-foreground">
          {icon}
        </span>
        <p className="type-heading mt-4">{title}</p>
        <p className="type-caption mt-1.5">{body}</p>
        {action ? <div className="mt-5">{action}</div> : null}
      </div>
    </div>
  );
}

/** A compact reason inside the narrow index pane. */
function EmptyIndex({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-foreground/[0.04] text-muted-foreground">
        {icon}
      </span>
      <p className="type-body mt-3 font-medium text-foreground">{title}</p>
      <p className="type-caption mt-1.5">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** The sticky header a phone gets when a detail has replaced the index. */
function DetailHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="header-bar sticky top-0 z-10 flex items-center gap-1.5 border-b border-border bg-background/95 px-2 backdrop-blur">
      <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" />
      </Button>
      <span className="type-heading min-w-0 truncate">{title}</span>
    </div>
  );
}

/** A reader's profile, in the app: who they are, and what they published. */
function ReaderProfile({
  handle,
  onNavigate,
  onBack,
  guest = false,
  onSignIn,
}: {
  handle: string;
  onNavigate: (next: DiscoverSelection) => void;
  onBack?: () => void;
  guest?: boolean;
  onSignIn?: () => void;
}) {
  const profile = usePublicProfile(handle);
  const data = profile.data;

  return (
    <div className="scroll-contain scroll-thin h-full overflow-y-auto bg-background">
      {onBack ? <DetailHeader title={data?.name ?? `@${handle}`} onBack={onBack} /> : null}

      {!data ? (
        profile.isPending ? (
          <ProfileSkeleton />
        ) : (
          <EmptyState
            icon={<Users className="h-5 w-5" weight="bold" />}
            title="Reader not found"
            body="No reader has that handle. The link may be old, or the handle may have changed."
          />
        )
      ) : (
        <div className="mx-auto w-full max-w-[600px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
          <div className="flex items-start gap-5">
            <ReaderAvatar name={data.handle} look={data.look} size={80} className="flex-none" />
            <div className="min-w-0 flex-1 pt-1">
              <h1 className="type-title truncate">{data.name}</h1>
              <p className="type-body mt-0.5 text-faint-foreground">@{data.handle}</p>
            </div>
          </div>

          {data.bio ? <p className="type-body mt-5 text-muted-foreground">{data.bio}</p> : null}

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <FollowButton
              handle={data.handle}
              following={data.following}
              size="default"
              guest={guest}
              onSignIn={onSignIn}
            />
            <span className="type-meta tabular-nums text-muted-foreground">
              {data.lists.length} {data.lists.length === 1 ? "list" : "lists"} · {data.followers}{" "}
              {data.followers === 1 ? "follower" : "followers"}
            </span>
          </div>

          <div className="mt-9 border-t border-border pt-6">
            <h2 className="type-label">Lists</h2>
            {data.lists.length === 0 ? (
              <p className="type-caption mt-3">Nothing published yet.</p>
            ) : (
              <ul className="mt-1 flex flex-col">
                {data.lists.map((list) => (
                  <li key={list.slug} className="border-b border-border/35 last:border-b-0">
                    <button
                      type="button"
                      onClick={() => onNavigate({ kind: "list", slug: list.slug })}
                      className="group flex w-full items-center justify-between gap-4 py-4 text-left"
                    >
                      <span className="min-w-0">
                        <span className="type-body block text-foreground">{list.title}</span>
                        {list.description ? (
                          <span className="type-meta mt-0.5 line-clamp-2 block text-muted-foreground">
                            {list.description}
                          </span>
                        ) : null}
                        <span className="type-meta mt-1 block text-faint-foreground">
                          {list.itemCount} {list.itemCount === 1 ? "piece" : "pieces"}
                        </span>
                      </span>
                      <ArrowRight className="h-4 w-4 flex-none text-faint-foreground transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The middle: one list, in full. */
function ListDetail({
  segment,
  slug,
  onNavigate,
  onOpenLibrary,
  onEdit,
  onBack,
  guest = false,
  onSignIn,
  onOpenPiece,
}: {
  segment: DiscoverSegment;
  slug: string;
  onNavigate: (next: DiscoverSelection) => void;
  onOpenLibrary: () => void;
  onEdit?: (list: MyList) => void;
  onBack?: () => void;
  guest?: boolean;
  onSignIn?: () => void;
  onOpenPiece?: (url: string) => void;
}) {
  const list = usePublicList(slug);
  // A guest has no own lists, and the endpoint needs a session: skip it.
  const mine = useMyLists(!guest);
  const me = useMe();
  // The feed is what the arrows move through. It only matches the index on the
  // Lists segment, so the arrows show only there.
  const discover = useDiscoverLists(segment === "lists");
  const data = list.data;

  const slugs = (discover.data ?? []).map((row) => row.slug);
  const at = slugs.indexOf(slug);
  const newer = at > 0 ? slugs[at - 1]! : null;
  const older = at >= 0 && at < slugs.length - 1 ? slugs[at + 1]! : null;
  // Your own list is not something to save into your own library: the pieces
  // are already there. It is something to edit.
  const own = data ? ((mine.data ?? []).find((row) => row.slug === data.slug) ?? null) : null;
  // And you cannot follow yourself, even while your own-list cache is cold.
  const isSelf = Boolean(data && me.data?.handle === data.author.handle);
  const count = data?.items.length ?? 0;
  // The author's profile, for the follow edge — only when there is an edge to
  // show. Its key is the one the reader profile and the People list use, so
  // following here flips every surface at once.
  const author = usePublicProfile(!own && !isSelf && data ? data.author.handle : null);

  return (
    <div className="scroll-contain scroll-thin h-full overflow-y-auto bg-background">
      {onBack ? <DetailHeader title={data?.title ?? "List"} onBack={onBack} /> : null}

      {!data ? (
        list.isPending ? (
          <DetailSkeleton />
        ) : (
          <EmptyState
            icon={<Compass className="h-5 w-5" weight="bold" />}
            title="List not available"
            body="That list is not published any more, or the link is wrong."
          />
        )
      ) : (
        <div className="mx-auto w-full max-w-[640px] px-5 pb-20 pt-8 md:px-10 md:pt-12">
          <div className="flex items-start justify-between gap-4">
            <h1 className="type-title min-w-0 text-balance">{data.title}</h1>

            {/* Move through the feed without going back to the column to find
                your place. The index is newest-first, so up is newer. */}
            {segment === "lists" && at >= 0 && slugs.length > 1 ? (
              <div className="mt-1 flex flex-none items-center gap-0.5">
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
          </div>

          <div className="mt-4 flex items-center gap-3">
            <ReaderAvatar
              name={data.author.handle}
              look={data.author.look}
              size={36}
              className="flex-none"
            />
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onNavigate({ kind: "reader", handle: data.author.handle })}
                className="type-body block max-w-full truncate text-left text-foreground underline-offset-4 hover:underline"
              >
                {data.author.name || `@${data.author.handle}`}
              </button>
              {/* A hairline between the two, not a middot. A dot is type — it
                  joins words; a rule is structure, and it separates two facts
                  without asking to be read. */}
              <p className="type-meta flex items-center gap-2 text-faint-foreground">
                <span className="min-w-0 truncate">@{data.author.handle}</span>
                <span aria-hidden="true" className="h-3 w-px flex-none bg-border" />
                <span className="flex-none tabular-nums">
                  {count} {count === 1 ? "piece" : "pieces"}
                </span>
              </p>
            </div>
            {!own && !isSelf ? (
              <FollowButton
                handle={data.author.handle}
                following={author.data?.following ?? false}
                guest={guest}
                onSignIn={onSignIn}
              />
            ) : null}
          </div>

          {data.description ? (
            <p className="type-body mt-4 text-muted-foreground">{data.description}</p>
          ) : null}

          <div className="mt-5 flex items-center gap-1.5">
            {own ? (
              <>
                <span className="type-meta text-muted-foreground">Yours</span>
                <Button size="sm" variant="ghost" onClick={() => onEdit?.(own)} className="px-2">
                  Edit
                </Button>
              </>
            ) : (
              <SaveListButton
                key={data.slug}
                slug={data.slug}
                onOpenLibrary={onOpenLibrary}
                guest={guest}
              />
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
                    <SiteIcon host={host} className="mt-[3px] h-4 w-4" />
                  ) : (
                    <span className="mt-[3px] h-4 w-4 flex-none rounded-[var(--radius-sm)] bg-muted" />
                  )}
                  <div className="min-w-0 flex-1">
                    {item.url && onOpenPiece ? (
                      <button
                        type="button"
                        onClick={() => onOpenPiece(item.url as string)}
                        className="type-body block text-left text-foreground underline-offset-4 hover:underline"
                      >
                        {item.title}
                      </button>
                    ) : item.url ? (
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
      )}
    </div>
  );
}

/** One action, and it says what happened: the pieces land in your library. */
function SaveListButton({
  slug,
  onOpenLibrary,
  guest = false,
}: {
  slug: string;
  onOpenLibrary: () => void;
  guest?: boolean;
}) {
  const save = useSaveList();
  const { db, sync } = useLocal();
  const [saved, setSaved] = useState<{ added: number; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);

  function take() {
    // A guest's save is local and instant: the list is read from the public
    // endpoint and its pieces land in the guest library, with no account and no
    // pipeline run. Signing in later brings them through the real pipeline.
    if (guest) {
      if (!db) return;
      setBusy(true);
      void guestSaveList(db, slug)
        .then((result) => setSaved({ added: result.added, skipped: result.skipped }))
        .finally(() => setBusy(false));
      return;
    }
    save.mutate(slug, {
      onSuccess: (result) => {
        setSaved({ added: result.added, skipped: result.skipped });
        void sync?.run();
      },
    });
  }

  const pending = guest ? busy : save.isPending;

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
    <Button size="sm" onClick={take} disabled={pending} className="gap-1.5">
      <Plus className="h-3.5 w-3.5" weight="bold" />
      {pending ? "Adding…" : "Save to my library"}
    </Button>
  );
}

function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[600px] px-5 py-10 md:px-10">
      <div className="flex items-center gap-5">
        <Skeleton shimmer={false} className="h-20 w-20 flex-none rounded-full" />
        <div className="flex-1">
          <Skeleton shimmer={false} className="h-6 w-1/3" />
          <Skeleton shimmer={false} className="mt-2 h-4 w-1/4" />
        </div>
      </div>
      <Skeleton shimmer={false} className="mt-8 h-3 w-4/5" />
      <Skeleton shimmer={false} className="mt-3 h-3 w-3/5" />
      <Skeleton shimmer={false} className="mt-10 h-3 w-1/4" />
      <Skeleton shimmer={false} className="mt-4 h-4 w-full" />
      <Skeleton shimmer={false} className="mt-3 h-4 w-5/6" />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[640px] px-5 py-12 md:px-10">
      <Skeleton shimmer={false} className="h-6 w-2/3" />
      <Skeleton shimmer={false} className="mt-4 h-4 w-40" />
      <Skeleton shimmer={false} className="mt-8 h-3 w-full" />
      <Skeleton shimmer={false} className="mt-3 h-3 w-4/5" />
    </div>
  );
}

function hostOf(url: string | null): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}
