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
import { cn } from "@curio/ui/lib/utils";
import { useDiscoverLists, useMyLists, usePublicList, useSaveList } from "@/lib/queries";
import { useLocal } from "@/lib/local/provider";
import { ReaderAvatar } from "./ReaderAvatar";
import { Skeleton, SkeletonGroup } from "./Loading";
import type { MyList } from "@/lib/api";

/**
 * Discover, the way every other destination works: a feed in the list pane, the
 * list you picked in the middle.
 *
 * The feed is posts, not an index: who published it, what it is called, what it
 * is about, how much is in it. The newest is open before you touch anything —
 * an empty middle beside a full column is a question the reader did not ask —
 * and the arrows at the top of the list move through the feed without going back
 * to the column to find your place.
 *
 * It is not an algorithmic feed. A list is a finished thing somebody made, so
 * there is no ranking and no infinite scroll; it is ordered by when it was
 * published, and that is the whole rule.
 */

function hostOf(url: string | null): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/** The feed: published lists, newest first. */
export function DiscoverPane({
  selected,
  onSelect,
  autoSelect = true,
}: {
  selected: string | null;
  onSelect: (slug: string) => void;
  /**
   * Open the newest list on arrival. On a desk the middle column is always
   * there, so an empty one is a question the reader did not ask. On a phone the
   * detail replaces the feed, so auto-opening would fight the back button.
   */
  autoSelect?: boolean;
}) {
  const discover = useDiscoverLists();
  const mine = useMyLists();
  const lists = discover.data ?? [];
  const mySlugs = new Set((mine.data ?? []).map((list) => list.slug));

  useEffect(() => {
    if (autoSelect && !selected && lists.length > 0) onSelect(lists[0]!.slug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSelect, selected, lists.length]);

  return (
    <aside className="flex h-full min-w-0 flex-col bg-sidebar">
      <header className="header-bar flex shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <h1 className="type-heading min-w-0 truncate">Discover</h1>
        <span className="type-meta flex-none tabular-nums text-faint-foreground">
          {lists.length}
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col scroll-contain scroll-thin overflow-y-auto pb-6">
        {discover.isLoading ? (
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
        ) : lists.length === 0 ? (
          <EmptyDiscover />
        ) : (
          lists.map((list) => {
            const active = list.slug === selected;
            return (
              <button
                key={list.slug}
                type="button"
                onClick={() => onSelect(list.slug)}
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
                    {mySlugs.has(list.slug) ? " · yours" : ""}
                  </span>
                  <span className="type-meta flex-none tabular-nums text-faint-foreground">
                    {list.itemCount}
                  </span>
                </span>
                <span className="type-body text-pretty text-foreground">{list.title}</span>
                {list.description ? (
                  <span className="type-meta line-clamp-2 text-muted-foreground">
                    {list.description}
                  </span>
                ) : null}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}

/** The middle: the list you picked, in full. */
export function DiscoverDetail({
  slug,
  onNavigate,
  onOpenLibrary,
  onEdit,
  onBack,
}: {
  slug: string | null;
  onNavigate: (slug: string) => void;
  onOpenLibrary: () => void;
  /** Reopen the publish screen when the list is the reader's own. */
  onEdit?: (list: MyList) => void;
  /** On a phone the detail replaces the feed, so it needs a way back. */
  onBack?: () => void;
}) {
  const list = usePublicList(slug);
  const mine = useMyLists();
  const discover = useDiscoverLists();

  const slugs = (discover.data ?? []).map((row) => row.slug);
  const at = slug ? slugs.indexOf(slug) : -1;
  const newer = at > 0 ? slugs[at - 1]! : null;
  const older = at >= 0 && at < slugs.length - 1 ? slugs[at + 1]! : null;

  if (!slug) {
    return (
      <div className="grid h-full place-items-center bg-background px-6">
        <p className="type-caption max-w-[22rem] text-center">
          No published lists yet. When someone publishes one it shows up here.
        </p>
      </div>
    );
  }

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
          <a
            href={`/readers/${data.author.handle}`}
            className="type-body min-w-0 truncate text-foreground underline-offset-4 hover:underline"
          >
            @{data.author.handle}
          </a>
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
                  onClick={() => newer && onNavigate(newer)}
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
                  onClick={() => older && onNavigate(older)}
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
