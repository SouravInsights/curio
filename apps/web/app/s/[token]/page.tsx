import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListPage } from "@/social/ListPage";
import { fetchPublic } from "@/data/public-api";
import type { PublicList } from "@curio/api-client";

/**
 * A privately shared reading list — `/s/<token>`.
 *
 * The token is the capability: whoever holds the link may read, signed in or
 * not. The page is the same snapshot as a public list, so it still carries no
 * path into the owner's library. It renders the same component as `/l/<slug>`;
 * only the address and the action's destination differ.
 *
 * It is kept out of search engines. The link was given to one person, and a
 * crawler that finds it would turn a private list into a public one.
 */

export const dynamic = "force-dynamic";

async function getList(token: string): Promise<PublicList | null> {
  return fetchPublic<PublicList>(`/api/v1/lists/shared/${encodeURIComponent(token)}`);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const list = await getList(token);
  if (!list) return { title: "List not found" };
  return {
    title: list.title,
    description: `${list.items.length} pieces, shared by @${list.author.handle}.`,
    robots: { index: false, follow: false },
  };
}

export default async function SharedListPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const list = await getList(token);
  if (!list) notFound();

  return (
    <ListPage
      list={list}
      saveHref={`/?shared=${encodeURIComponent(token)}`}
      kicker={`@${list.author.handle} shared this with you`}
    />
  );
}
