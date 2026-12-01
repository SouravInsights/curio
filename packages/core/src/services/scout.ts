import { env } from "@curio/core/config";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@curio/core/db/index";
import { documents } from "@curio/core/db/schema";
import { addLink } from "@curio/core/imports/ingest";
import { webExternalId } from "@curio/core/lib/identity";
import { getProfile } from "./profile";
import { listTopics } from "./library";
import type { Scope } from "./scope";

/**
 * The scout — the agent fetches new reading for the reader.
 *
 * Every other tool works on what the reader saved. This one reaches past the
 * library, but not blindly: it reads the reader's taste first. What they read
 * about (topics), the sites they already trust (their URLs' hosts), the authors
 * they keep, and the profile the rest of the agent uses. From that it asks three
 * sources:
 *
 *   1. **Hacker News** (Algolia search). The community's upvotes are a quality
 *      signal no keyword search gives you, and it is free and keyless.
 *   2. **The reader's own sources.** `site:` searches over the hosts they have
 *      already added, so a piece from Paul Graham's blog leads to more of his
 *      essays, and a newsletter's site leads to its other posts.
 *   3. **The open web** (Firecrawl), for the topic itself.
 *
 * The result is imported through the same read/understand/embed pipeline a
 * hand-saved link takes, so the reader gets a citable document, not a link. A
 * web search with no taste behind it is how a scout run becomes a shelf of
 * whatever the web is loudest about; the taste is the filter.
 *
 * Two homes for the web search, chosen by env, not code — the same rule as
 * email.ts:
 *
 *   connector : SPRITES_FIRECRAWL_URL is the Firecrawl gateway base. No key.
 *   direct    : FIRECRAWL_API_KEY, posted to Firecrawl itself.
 *
 * Hacker News needs neither: its API is public.
 */

export interface WebResult {
  url: string;
  title: string;
  description: string;
}

/** A candidate before it is imported, with where it was found and how it ranks. */
export interface ScoutCandidate extends WebResult {
  via: "hackernews" | "web" | "source";
  /** Higher is better. HN points and comments, or a fixed weight per source. */
  score: number;
}

export interface ScoutOutcome {
  /** What was looked for: the topic, or "your reading" for a taste run. */
  query: string;
  /** How the search was aimed: topic | taste, with the sources that fed it. */
  via: string;
  /** Candidates seen before dedupe and filtering. */
  found: number;
  /** New or existing documents, each through the pipeline. */
  added: {
    documentId: number;
    url: string;
    title: string;
    created: boolean;
    read: string;
    passages: number;
    via: string;
  }[];
}

/**
 * Hosts that are not reading.
 *
 * A web search returns the loudest page on a topic, and on many topics that is
 * a social post. Facebook, X, LinkedIn and the rest are not pieces to read.
 * Content platforms — Medium, Substack, a personal blog — are deliberately not
 * here: the taste is the filter, not a taste in brands.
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
];

/** True when a URL is a page worth filing, not a social post. */
export function isReadingHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return !NOT_READING_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

/** Whether the web search is reachable — a way out to Firecrawl. */
export function scoutConfigured(): boolean {
  return Boolean(env.SPRITES_FIRECRAWL_URL || env.FIRECRAWL_API_KEY);
}

/** Search the open web through Firecrawl. Empty when there is no way out. */
export async function searchWeb(query: string, limit: number): Promise<WebResult[]> {
  const viaConnector = Boolean(env.SPRITES_FIRECRAWL_URL);
  const key = viaConnector ? "sprites-gateway" : env.FIRECRAWL_API_KEY;
  if (!key) return [];

  const base = (viaConnector ? env.SPRITES_FIRECRAWL_URL : "https://api.firecrawl.dev").replace(
    /\/+$/,
    "",
  );
  const res = await fetch(`${base}/v2/search`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, limit }),
    signal: AbortSignal.timeout(20_000),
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

interface HnHit {
  objectID?: string;
  title?: string;
  url?: string;
  points?: number;
  num_comments?: number;
  story_text?: string;
}

/**
 * Hacker News search, through Algolia's public API.
 *
 * No key, no connector: the one source that works even when Firecrawl is not
 * configured. Ranked by points and comments, so the community's judgement is
 * part of the ranking rather than the search order.
 */
export async function searchHackerNews(query: string, limit = 20): Promise<ScoutCandidate[]> {
  const url =
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}` +
    `&tags=story&hitsPerPage=${Math.min(Math.max(limit, 1), 50)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];
  const body = (await res.json()) as { hits?: HnHit[] };
  return (body.hits ?? [])
    .filter((hit) => Boolean(hit.url) && /^https?:/i.test(hit.url!) && isReadingHost(hit.url!))
    .map((hit) => ({
      url: hit.url!,
      title: hit.title ?? hit.url!,
      description: (hit.story_text ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240),
      via: "hackernews" as const,
      // Points dominate; comments are a weaker signal of a good conversation.
      score: (hit.points ?? 0) + (hit.num_comments ?? 0) / 4,
    }));
}

export interface ReaderTaste {
  /** The subjects they read about, most-read first. */
  topics: string[];
  /** The sites they trust, most-saved first. */
  hosts: string[];
  /** The authors they keep coming back to. */
  authors: string[];
  /** The portrait the rest of the agent uses, when one is written. */
  profile: string | null;
}

/** The reader's taste, read from their library — the scout's seed. */
export async function readerTaste(scope: Scope): Promise<ReaderTaste> {
  const [topics, rows, profile] = await Promise.all([
    listTopics(scope),
    db
      .select({ url: documents.url, author: documents.author })
      .from(documents)
      .where(
        and(
          eq(documents.libraryId, scope.libraryId),
          isNull(documents.hiddenAt),
          eq(documents.visibility, "library"),
          ne(documents.readState, "archived"),
        ),
      )
      .orderBy(desc(documents.addedAt))
      .limit(250),
    getProfile(scope),
  ]);

  const hosts = new Map<string, number>();
  const authors = new Map<string, number>();
  for (const row of rows) {
    if (row.url && isReadingHost(row.url)) {
      try {
        const host = new URL(row.url).hostname.replace(/^www\./, "").toLowerCase();
        hosts.set(host, (hosts.get(host) ?? 0) + 1);
      } catch {
        // A malformed URL is not a source.
      }
    }
    const author = row.author?.trim();
    if (author && author.length > 2) authors.set(author, (authors.get(author) ?? 0) + 1);
  }

  return {
    topics: topics.slice(0, 6).map((topic) => topic.name),
    hosts: topKeys(hosts, 5),
    authors: topKeys(authors, 4),
    profile,
  };
}

/** The most-frequent keys, highest first. */
function topKeys(counts: Map<string, number>, limit: number): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key]) => key);
}

/** Import candidates through the pipeline, in rank order, concurrently. */
async function importCandidates(
  scope: Scope,
  query: string,
  via: string,
  found: number,
  picked: ScoutCandidate[],
): Promise<ScoutOutcome> {
  // Each import is a fetch plus a model call, so a sequential loop turned three
  // pieces into a minute of silence. They are independent; run them together.
  const settled = await Promise.allSettled(
    picked.map(async (candidate) => ({
      candidate,
      link: await addLink(scope.libraryId, candidate.url, { kind: "article", origin: "scout" }),
    })),
  );
  const added: ScoutOutcome["added"] = [];
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    const { candidate, link } = result.value;
    added.push({
      documentId: link.id,
      url: candidate.url,
      title: candidate.title,
      created: link.created,
      read: link.read,
      passages: link.passages,
      via: candidate.via,
    });
  }
  return { query, via, found, added };
}

/**
 * Rank, drop what the library already holds, and keep the best `want`.
 *
 * Dedupe is by normalized URL, which is the same identity the library uses, so
 * a piece already saved is never imported twice. Existing rows are excluded
 * rather than re-read: a scout run should not re-run the pipeline for something
 * the reader already has.
 */
async function rankAndDedupe(
  scope: Scope,
  candidates: ScoutCandidate[],
  want: number,
): Promise<ScoutCandidate[]> {
  const byId = new Map<string, ScoutCandidate>();
  for (const candidate of candidates) {
    if (!candidate.url || !isReadingHost(candidate.url)) continue;
    const id = webExternalId(candidate.url);
    const existing = byId.get(id);
    if (!existing || existing.score < candidate.score) byId.set(id, candidate);
  }
  if (!byId.size) return [];

  const ids = [...byId.keys()];
  const held = await db
    .select({ externalId: documents.externalId })
    .from(documents)
    .where(and(eq(documents.libraryId, scope.libraryId), inArray(documents.externalId, ids)));
  const seen = new Set(held.map((row) => row.externalId));

  return [...byId.entries()]
    .filter(([id]) => !seen.has(id))
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, want)
    .map(([, candidate]) => candidate);
}

/**
 * Scout from the reader's taste: their topics, their sources, their authors.
 *
 * This is the mode a bare "find me something to read" gets. It never looks up
 * nothing; with no library to read taste from it says so instead of guessing.
 */
export async function scoutForTaste(
  scope: Scope,
  opts: { limit?: number } = {},
): Promise<ScoutOutcome | null> {
  const want = Math.max(1, Math.min(opts.limit ?? 3, 5));
  const taste = await readerTaste(scope);
  const hasTaste = taste.topics.length > 0 || taste.hosts.length > 0 || taste.authors.length > 0;
  if (!hasTaste) return null;

  const candidates: ScoutCandidate[] = [];

  // Hacker News, per topic. Always available.
  const hn = await Promise.all(
    taste.topics.slice(0, 2).map((topic) => searchHackerNews(topic, 15).catch(() => [])),
  );
  for (const list of hn) candidates.push(...list);

  if (scoutConfigured()) {
    // The reader's own sources: other posts from sites they already read, and
    // other work by authors they keep.
    const sourceQueries = [
      ...taste.hosts.slice(0, 2).map((host) => `site:${host}`),
      ...taste.authors.slice(0, 1).map((author) => `"${author}"`),
    ];
    const bySource = await Promise.all(
      sourceQueries.map((query) => searchWeb(query, 6).catch(() => [])),
    );
    for (const list of bySource) {
      for (const result of list) candidates.push({ ...result, via: "source", score: 600 });
    }

    // The topic itself, across the open web.
    const byTopic = await Promise.all(
      taste.topics.slice(0, 1).map((topic) => searchWeb(topic, 6).catch(() => [])),
    );
    for (const list of byTopic) {
      for (const result of list) candidates.push({ ...result, via: "web", score: 400 });
    }
  }

  const picked = await rankAndDedupe(scope, candidates, want);
  return importCandidates(
    scope,
    "your reading",
    `taste (${[taste.topics.length ? `${taste.topics.length} topics` : null, taste.hosts.length ? `${taste.hosts.length} sources` : null, taste.authors.length ? `${taste.authors.length} authors` : null, "hacker news"].filter(Boolean).join(", ")})`,
    candidates.length,
    picked,
  );
}

/**
 * Scout for a named topic, aimed by the reader's sources.
 *
 * The topic is the query; the reader's trusted sites get a `site:` pass, so a
 * question about a subject they have read around leads with the sources they
 * already keep, not with the loudest page on the web.
 */
export async function scoutFor(
  scope: Scope,
  query: string,
  opts: { limit?: number } = {},
): Promise<ScoutOutcome> {
  const want = Math.max(1, Math.min(opts.limit ?? 3, 5));
  const taste = await readerTaste(scope).catch(
    (): ReaderTaste => ({ topics: [], hosts: [], authors: [], profile: null }),
  );
  const candidates: ScoutCandidate[] = [];

  candidates.push(...(await searchHackerNews(query, 20).catch(() => [])));

  if (scoutConfigured()) {
    const web = await searchWeb(query, 8).catch(() => []);
    for (const result of web) candidates.push({ ...result, via: "web", score: 500 });

    const bySource = await Promise.all(
      taste.hosts.slice(0, 2).map((host) => searchWeb(`${query} site:${host}`, 5).catch(() => [])),
    );
    for (const list of bySource) {
      for (const result of list) candidates.push({ ...result, via: "source", score: 700 });
    }
  }

  const picked = await rankAndDedupe(scope, candidates, want);
  const via = taste.hosts.length ? "topic + your sources + hacker news" : "topic + hacker news";
  return importCandidates(scope, query, via, candidates.length, picked);
}
