import { env } from "@curio/core/config";
import { addLink } from "@curio/core/imports/ingest";
import type { Scope } from "./scope";

/**
 * The scout — the agent fetches the web for the reader.
 *
 * Every other tool works on what the reader saved. This one reaches past the
 * library: search the open web, bring back the best few, and run each through
 * the same pipeline a hand-saved link takes. The reader asks "what should I
 * read about X"; the library grows an answer.
 *
 * Two homes, chosen by env, not code — the same rule as email.ts:
 *
 *   connector : SPRITES_FIRECRAWL_URL is the Firecrawl gateway base. No key.
 *   direct    : FIRECRAWL_API_KEY, posted to Firecrawl itself.
 *
 * Both speak the same shape (`POST /v2/search`), so the only difference is the
 * base and the credential.
 */

export interface WebResult {
  url: string;
  title: string;
  description: string;
}

export interface ScoutOutcome {
  query: string;
  /** Candidates the search returned that were real, fetchable pages. */
  found: number;
  /** New or existing documents, each through the pipeline. */
  added: {
    documentId: number;
    url: string;
    created: boolean;
    read: string;
    passages: number;
  }[];
}

/** Whether scouting is possible at all — a way to reach the search API. */
export function scoutConfigured(): boolean {
  return Boolean(env.SPRITES_FIRECRAWL_URL || env.FIRECRAWL_API_KEY);
}

/**
 * Hosts that are not reading.
 *
 * A web search returns the loudest page on a topic, and on many topics that is
 * a social post or a syndicated copy. Filing those is what turned one scout run
 * into a row of Facebook, X and Medium links. The reader asked for something to
 * read; a social network is not it, and a syndicated copy is not the piece.
 */
const NOT_READING_HOSTS = [
  "facebook.com",
  "fb.com",
  "fb.watch",
  "instagram.com",
  "x.com",
  "twitter.com",
  "t.co",
  "linkedin.com",
  "tiktok.com",
  "pinterest.com",
  "threads.net",
  "reddit.com",
  "quora.com",
  "youtube.com",
  "youtu.be",
  // Medium and the publications it hosts on custom domains: the URL is not
  // medium.com, but the page is a syndicated post on Medium's rail.
  "medium.com",
  "gitconnected.com",
  "towardsdatascience.com",
  "betterprogramming.pub",
  "levelup.gitconnected.com",
];

/** True when a URL is a page worth filing, not a social post or a mirror. */
export function isReadingHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return !NOT_READING_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

/** Search the open web. Returns null when the scout has no way out. */
export async function searchWeb(query: string, limit: number): Promise<WebResult[] | null> {
  const viaConnector = Boolean(env.SPRITES_FIRECRAWL_URL);
  const key = viaConnector ? "sprites-gateway" : env.FIRECRAWL_API_KEY;
  if (!key) return null;

  const base = (viaConnector ? env.SPRITES_FIRECRAWL_URL : "https://api.firecrawl.dev").replace(
    /\/+$/,
    "",
  );
  const res = await fetch(`${base}/v2/search`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, limit }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`firecrawl search → http ${res.status}`);

  const body = (await res.json()) as {
    data?: { web?: { url?: string; title?: string; description?: string }[] };
  };
  return (body.data?.web ?? [])
    .filter((r): r is Required<typeof r> => Boolean(r.url) && /^https?:/i.test(r.url!))
    .filter((r) => isReadingHost(r.url))
    .map((r) => ({ url: r.url, title: r.title ?? "", description: r.description ?? "" }));
}

/**
 * Find and import. Each result goes through the full pipeline — fetch, read,
 * understand, embed — so it returns as a citable document, not a bare link.
 * Sequential on purpose: a scout.run is a handful of pages, and gentle beats
 * clever against other people's servers and the model's rate limit.
 */
export async function scoutFor(
  scope: Scope,
  query: string,
  opts: { limit?: number } = {},
): Promise<ScoutOutcome | null> {
  const limit = Math.max(1, Math.min(opts.limit ?? 3, 5));
  const results = await searchWeb(query, limit);
  if (results === null) return null;

  const added: ScoutOutcome["added"] = [];
  for (const result of results) {
    const link = await addLink(scope.libraryId, result.url, { kind: "article", origin: "scout" });
    added.push({
      documentId: link.id,
      url: result.url,
      created: link.created,
      read: link.read,
      passages: link.passages,
    });
  }

  return { query, found: results.length, added };
}
