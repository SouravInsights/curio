import { env } from "@curio/core/platform/config";

/**
 * Open-web search. One file, one job: send a query to the search service and
 * return results. The caller never names the service.
 */

export interface WebResult {
  url: string;
  title: string;
  description: string;
}

/** Whether the web search can be reached. */
export function webSearchConfigured(): boolean {
  return Boolean(env.FIRECRAWL_API_KEY);
}

/** Search the open web. Empty with no key; throws when the service fails. */
export async function webSearch(query: string, limit: number): Promise<WebResult[]> {
  const key = env.FIRECRAWL_API_KEY;
  if (!key) return [];

  const res = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, limit }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`web search → http ${res.status}`);

  const body = (await res.json()) as {
    data?: { web?: { url?: string; title?: string; description?: string }[] };
  };
  return (body.data?.web ?? [])
    .filter((r): r is Required<typeof r> => Boolean(r.url) && /^https?:/i.test(r.url!))
    .map((r) => ({ url: r.url, title: r.title ?? "", description: r.description ?? "" }));
}
