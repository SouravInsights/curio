import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { ReaderAvatar } from "@/components/ReaderAvatar";
import { fetchPublic } from "@/lib/public-api";
import type { PublicList } from "@curio/api-client";

/**
 * A published reading list — the link people share.
 *
 * It has to stand alone: no sign-in, no app shell, and no path from here into
 * anyone's library. The pieces are a snapshot the author wrote, so the page can
 * show the title, the source and the note and nothing else. The one action adds
 * every piece to the visitor's own library, through the normal pipeline.
 */

export const dynamic = "force-dynamic";

async function getList(slug: string): Promise<PublicList | null> {
  return fetchPublic<PublicList>(`/api/v1/lists/${encodeURIComponent(slug)}`);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const list = await getList(slug);
  if (!list) return { title: "List not found" };
  return {
    title: list.title,
    description:
      list.description || `${list.items.length} pieces, chosen by @${list.author.handle}.`,
    openGraph: {
      title: list.title,
      description: list.description || undefined,
      type: "article",
    },
  };
}

export default async function ListPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const list = await getList(slug);
  if (!list) notFound();

  const count = list.items.length;

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-[680px] px-6 py-14 sm:py-20">
        <a
          href="/"
          className="type-label transition-colors hover:text-foreground"
          aria-label="Curio"
        >
          Curio
        </a>

        <h1 className="type-display mt-10 text-balance">{list.title}</h1>

        <div className="mt-5 flex items-center gap-3">
          <a href={`/readers/${list.author.handle}`} className="shrink-0">
            <ReaderAvatar name={list.author.handle} look={list.author.look} size={40} />
          </a>
          <div className="min-w-0">
            <a
              href={`/readers/${list.author.handle}`}
              className="type-body block truncate text-foreground underline-offset-4 hover:underline"
            >
              @{list.author.handle}
            </a>
            <p className="type-meta text-faint-foreground">
              {count} {count === 1 ? "piece" : "pieces"}
            </p>
          </div>
        </div>

        {list.description ? (
          <p className="type-body mt-6 text-muted-foreground">{list.description}</p>
        ) : null}

        <ol className="mt-10 flex flex-col gap-7">
          {list.items.map((item, index) => (
            <li key={`${item.title}-${index}`} className="flex gap-4">
              <span className="type-meta w-5 flex-none pt-1 text-right tabular-nums text-faint-foreground">
                {index + 1}
              </span>
              <div className="min-w-0">
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="type-body text-foreground underline-offset-4 hover:underline"
                  >
                    {item.title}
                  </a>
                ) : (
                  <span className="type-body text-foreground">{item.title}</span>
                )}
                <p className="type-meta mt-0.5 text-faint-foreground">
                  {item.site || item.author || item.kind}
                </p>
                {item.note ? (
                  <p className="type-caption mt-2 border-l-2 border-border pl-3 text-muted-foreground">
                    {item.note}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-12 border-t border-border pt-8">
          <a
            href={`/?save=${encodeURIComponent(list.slug)}`}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] bg-foreground px-4 text-[13.5px] font-medium text-background transition-opacity hover:opacity-90"
          >
            Add all {count} to my library
            <ArrowRight className="h-4 w-4" weight="bold" />
          </a>
          <p className="type-meta mt-3 text-faint-foreground">
            They arrive through the normal pipeline, marked as from @{list.author.handle}.
            {list.author.handle ? " Nothing else from the author's library is shared." : ""}
          </p>
        </div>
      </div>
    </main>
  );
}
