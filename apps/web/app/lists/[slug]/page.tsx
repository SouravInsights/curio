import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListPage } from "@/social/ListPage";
import { fetchPublic } from "@/data/public-api";
import type { PublicList } from "@curio/api-client";

/**
 * A published reading list — the link people share.
 *
 * It has to stand alone: no sign-in, no app shell, and no path from here into
 * anyone's library. The pieces are a snapshot the author wrote, so the page can
 * show the title, the source and the note and nothing else. The one action adds
 * every piece to the visitor's own library, through the normal pipeline.
 *
 * The private page (`/s/<token>`) renders the same thing through `ListPage`; the
 * difference is the address it was reached by, not the page.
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

export default async function ListPageRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const list = await getList(slug);
  if (!list) notFound();

  return <ListPage list={list} saveHref={`/?save=${encodeURIComponent(list.slug)}`} />;
}
