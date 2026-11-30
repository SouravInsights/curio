import type { MetadataRoute } from "next";

/**
 * Crawler rules.
 *
 * The app root is the running product, so it is not much use to an index, but
 * every published list and reader profile is server-rendered and worth finding.
 * The API is closed to crawlers; there is nothing there but JSON.
 */
export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
