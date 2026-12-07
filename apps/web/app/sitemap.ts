import type { MetadataRoute } from "next";
import type { DiscoverList, ReaderCard } from "@curio/api-client";
import { fetchPublic } from "@/data/public-api";

/**
 * The sitemap: the app root, then every published list and reader profile.
 *
 * It is dynamic because the public pages are: a list published a minute ago
 * should be findable a minute later, not at the next build. Both reads go
 * through the public API and fall back to just the root if the API does not
 * answer, so a cold API never breaks the sitemap.
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const [lists, readers] = await Promise.all([
    fetchPublic<DiscoverList[]>("/api/v1/lists/discover?limit=100"),
    fetchPublic<ReaderCard[]>("/api/v1/profiles?limit=100"),
  ]);

  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
  ];
  for (const list of lists ?? []) {
    entries.push({ url: `${base}/lists/${list.slug}`, changeFrequency: "weekly" });
  }
  for (const reader of readers ?? []) {
    entries.push({ url: `${base}/readers/${reader.handle}`, changeFrequency: "weekly" });
  }
  return entries;
}
