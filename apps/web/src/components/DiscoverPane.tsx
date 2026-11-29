"use client";

import { useState } from "react";
import { ArrowSquareOut, Check, Plus } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { useDiscoverLists, useSaveList } from "@/lib/queries";
import { useLocal } from "@/lib/local/provider";
import { ReaderAvatar } from "./ReaderAvatar";
import { Skeleton, SkeletonGroup } from "./Loading";
import type { DiscoverList } from "@/lib/api";

/**
 * Discover: what other readers chose.
 *
 * It is not a feed. A list is a finished thing somebody made, so there is no
 * ranking, no infinite scroll, and nothing that appears because it is new — it
 * is ordered by when it was published, and that is the whole rule. One action
 * per card: *Save to my library*, which runs every piece through the normal
 * pipeline and records who it came from.
 */
export function DiscoverPane({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  const discover = useDiscoverLists();
  const save = useSaveList();
  const { sync } = useLocal();
  const [savingSlug, setSavingSlug] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ slug: string; added: number; skipped: number } | null>(null);

  async function handleSave(slug: string) {
    setSavingSlug(slug);
    setSaved(null);
    try {
      const result = await save.mutateAsync(slug);
      setSaved({ slug, added: result.added, skipped: result.skipped });
      // The pieces land in the local list on the next pull.
      void sync?.run();
    } catch {
      setSaved(null);
    } finally {
      setSavingSlug(null);
    }
  }

  const lists = discover.data ?? [];

  return (
    <aside className="flex h-full min-w-0 flex-col bg-sidebar">
      <header className="header-bar flex shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <h1 className="type-heading truncate">Discover</h1>
      </header>

      <div className="min-h-0 flex-1 scroll-contain scroll-thin overflow-y-auto px-3 pb-8">
        <p className="type-caption pt-3 text-faint-foreground">
          Reading lists other people published. Nothing here arrives unless you pick it up.
        </p>

        {discover.isLoading ? (
          <SkeletonGroup label="Finding lists">
            <div className="mt-3 flex flex-col gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border p-3"
                  style={{ animationDelay: `${i * 60}ms` }}
                >
                  <Skeleton shimmer={false} className="h-4 w-1/2" />
                  <Skeleton shimmer={false} className="h-3 w-3/4" />
                  <Skeleton shimmer={false} className="h-3 w-2/3" />
                </div>
              ))}
            </div>
          </SkeletonGroup>
        ) : lists.length === 0 ? (
          <EmptyDiscover />
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {lists.map((list) => (
              <DiscoverCard
                key={list.slug}
                list={list}
                saving={savingSlug === list.slug}
                saved={saved?.slug === list.slug ? saved : null}
                onSave={() => void handleSave(list.slug)}
                onOpenLibrary={onOpenLibrary}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function DiscoverCard({
  list,
  saving,
  saved,
  onSave,
  onOpenLibrary,
}: {
  list: DiscoverList;
  saving: boolean;
  saved: { added: number; skipped: number } | null;
  onSave: () => void;
  onOpenLibrary: () => void;
}) {
  return (
    <article className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-border bg-card p-3">
      <a
        href={`/readers/${list.author.handle}`}
        className="flex items-center gap-2.5"
        title={`@${list.author.handle}`}
      >
        <ReaderAvatar name={list.author.handle} look={list.author.look} size={30} />
        <span className="min-w-0">
          <span className="type-meta block truncate text-foreground">@{list.author.handle}</span>
          <span className="type-meta block truncate text-faint-foreground">{list.author.name}</span>
        </span>
      </a>

      <div>
        <h2 className="type-heading leading-snug">{list.title}</h2>
        {list.description ? (
          <p className="type-caption mt-0.5 text-muted-foreground">{list.description}</p>
        ) : null}
      </div>

      {list.preview.length ? (
        <ol className="flex flex-col gap-1">
          {list.preview.map((title, index) => (
            <li key={`${title}-${index}`} className="flex gap-2">
              <span className="type-meta w-3 flex-none tabular-nums text-faint-foreground">
                {index + 1}
              </span>
              <span className="type-meta fade-truncate min-w-0 flex-1 text-muted-foreground">
                {title}
              </span>
            </li>
          ))}
          {list.itemCount > list.preview.length ? (
            <li className="type-meta pl-5 text-faint-foreground">
              +{list.itemCount - list.preview.length} more
            </li>
          ) : null}
        </ol>
      ) : null}

      <div className="flex items-center gap-1.5 pt-0.5">
        {saved ? (
          <Button size="sm" variant="ghost" onClick={onOpenLibrary} className="gap-1.5 px-2">
            <Check className="h-3.5 w-3.5" weight="bold" />
            {saved.added > 0
              ? `Added ${saved.added}${saved.skipped ? `, ${saved.skipped} already here` : ""}`
              : "Already in your library"}
          </Button>
        ) : (
          <Button size="sm" onClick={onSave} disabled={saving} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" weight="bold" />
            {saving ? "Adding…" : "Save to my library"}
          </Button>
        )}
        <Button asChild size="sm" variant="ghost" className="gap-1.5 px-2 text-muted-foreground">
          <a href={`/lists/${list.slug}`} target="_blank" rel="noreferrer">
            View
            <ArrowSquareOut className="h-3.5 w-3.5" />
          </a>
        </Button>
      </div>
      <p className="type-meta text-faint-foreground">
        {list.itemCount} {list.itemCount === 1 ? "piece" : "pieces"}
      </p>
    </article>
  );
}

function EmptyDiscover() {
  return (
    <div className="mt-3 rounded-[var(--radius-card)] border border-dashed border-border p-4">
      <p className="type-body text-foreground">No lists published yet.</p>
      <p className="type-caption mt-1 text-muted-foreground">
        A reading list is a finished thing somebody made, not a feed. Publish one from your library
        and it shows up here for the next reader.
      </p>
    </div>
  );
}
