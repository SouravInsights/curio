import { useLiveQuery } from "dexie-react-hooks";
import {
  addLink,
  getPublicList,
  guestRead,
  saveList as addListToLibrary,
  type PublicListItem,
} from "@/lib/api";
import { type CurioDb, type LocalItem, openDb } from "./db";
import { contentCache, openContentDb } from "./content";

/**
 * The guest library.
 *
 * A visitor with no account still gets a real library, because the app is
 * local-first, "no account" only means "no sync target". The pieces they pick
 * up live in the same IndexedDB shape a signed-in reader uses, keyed
 * `curio-guest`, so the reader, the list and the marks all work unchanged.
 *
 * The differences from a signed-in library, and why they are what they are:
 * - **Ids are negative.** A guest row must never collide with a real document
 *   id, and it never has to: the server minted none of them.
 * - **Bodies are read on open, not stored on save.** Saving a list of ten must
 *   not mean ten fetches; the reader reads the one piece you actually open.
 * - **There is no outbox.** Nothing to push, so nothing is queued. Marks are
 *   written straight to the store and stay there.
 */

export const GUEST_ID = "guest";
const NEXT_ID = "guest.nextId";
const LISTS = "guest.lists";

/** Mint the next guest document id. Negative, and never reused. */
async function mintId(db: CurioDb): Promise<number> {
  return db.transaction("rw", db.meta, async () => {
    const row = await db.meta.get(NEXT_ID);
    const next = typeof row?.value === "number" ? row.value : -1;
    await db.meta.put({ key: NEXT_ID, value: next - 1 });
    return next;
  });
}

function pieceToItem(
  id: number,
  piece: Pick<PublicListItem, "title" | "url" | "site" | "author" | "kind" | "note">,
  sourceHandle: string,
): LocalItem {
  const now = Date.now();
  return {
    id,
    externalId: piece.url ?? `guest:${id}`,
    title: piece.title,
    url: piece.url,
    site: piece.site,
    author: piece.author,
    kind: piece.kind || "article",
    readState: "unread",
    favorite: false,
    readProgress: 0,
    lastReadAt: null,
    summary: piece.note || null,
    topics: null,
    questions: null,
    wordCount: null,
    sourceHandle,
    addedAt: now,
    updatedAt: now,
  };
}

/**
 * Add a published list to the guest library, with no account and no round trip
 * beyond reading the list itself. Returns how many were new.
 */
export async function guestSaveList(
  db: CurioDb,
  slug: string,
): Promise<{ added: number; skipped: number }> {
  const list = await getPublicList(slug);
  const existingUrls = new Set((await db.items.toArray()).map((row) => row.url).filter(Boolean));
  let added = 0;
  let skipped = 0;

  for (const piece of list.items) {
    if (piece.url && existingUrls.has(piece.url)) {
      skipped += 1;
      continue;
    }
    const id = await mintId(db);
    await db.items.put(pieceToItem(id, piece, list.author.handle));
    if (piece.url) existingUrls.add(piece.url);
    added += 1;
  }

  // Remember the source list so signing in can bring the same pieces into the
  // real library through the normal server pipeline.
  const row = await db.meta.get(LISTS);
  const slugs = Array.isArray(row?.value) ? (row.value as string[]) : [];
  if (!slugs.includes(slug)) await db.meta.put({ key: LISTS, value: [...slugs, slug] });

  return { added, skipped };
}

/** Paste a link as a guest: read it now, keep it in the guest library. */
export async function guestAddLink(db: CurioDb, url: string): Promise<{ id: number }> {
  const page = await guestRead(url);
  const id = await mintId(db);
  await db.items.put({
    ...pieceToItem(
      id,
      {
        title: page.title || page.url,
        url: page.url,
        site: page.site,
        author: page.author,
        kind: "article",
        note: page.description,
      },
      "",
    ),
    wordCount: page.wordCount || null,
  });
  await contentCache(openContentDb(GUEST_ID)).save(id, page.markdown);
  return { id };
}

/**
 * Open a piece straight from a list, without saving the whole list first.
 *
 * The row is created with the URL as a placeholder title; the body loader fills
 * in the real title, site and author the moment it reads the page, and the
 * live query repaints the header. A piece already in the guest library is
 * reused, so opening it twice is one row.
 */
export async function guestOpenPiece(db: CurioDb, url: string): Promise<number> {
  const existing = (await db.items.toArray()).find((row) => row.url === url);
  if (existing) return existing.id;
  const id = await mintId(db);
  const now = Date.now();
  await db.items.put({
    id,
    externalId: url,
    title: url,
    url,
    site: "",
    author: "",
    kind: "article",
    readState: "unread",
    favorite: false,
    readProgress: 0,
    lastReadAt: null,
    summary: null,
    topics: null,
    questions: null,
    wordCount: null,
    sourceHandle: null,
    addedAt: now,
    updatedAt: now,
  });
  return id;
}

/** Whether the guest store holds anything worth moving, for a busy indicator. */
export async function guestHasData(): Promise<boolean> {
  const guest = openDb(GUEST_ID);
  return (await guest.items.count()) > 0 || (await guest.annotations.count()) > 0;
}

/**
 * Move a guest's reading into an account, once.
 *
 * This is the promise the note makes: what a guest kept should survive sign-up.
 * Lists they saved are re-read through the normal pipeline, so provenance and
 * embeddings are what a signed-in save would produce. Every other piece they
 * opened or pasted is added by URL. Only then are their highlights remapped
 * from the guest document ids onto the account's, and queued for sync. The
 * caller drops the guest stores only after this returns.
 */
export async function migrateGuest(
  accountDb: CurioDb,
  runSync: () => Promise<void>,
): Promise<{ pieces: number; marks: number; skipped: number }> {
  const guest = openDb(GUEST_ID);
  const items = await guest.items.toArray();
  const marks = (await guest.annotations.toArray()).filter((row) => !row.deleted);
  const slugs = await guestListSlugs(guest);
  let skipped = 0;

  // 1. The lists they picked up, through the normal pipeline.
  for (const slug of slugs) {
    try {
      await addListToLibrary(slug);
    } catch {
      // The link may be gone. Count it rather than lose the rest in silence.
      skipped += 1;
    }
  }
  await runSync();

  // 2. Anything else they opened or pasted, by URL. The list items above are
  //    already in the account now, so they are skipped.
  const known = new Set(
    (await accountDb.items.toArray()).map((row) => row.url).filter((url): url is string => !!url),
  );
  for (const item of items) {
    if (!item.url || known.has(item.url)) continue;
    try {
      await addLink(item.url);
      known.add(item.url);
    } catch {
      skipped += 1;
    }
  }
  await runSync();

  // 3. Their highlights, remapped onto the account's document ids.
  const byUrl = new Map(
    (await accountDb.items.toArray())
      .filter((row) => row.url)
      .map((row) => [row.url as string, row.id]),
  );
  let moved = 0;
  for (const mark of marks) {
    const guestItem = items.find((row) => row.id === mark.documentId);
    const documentId = guestItem?.url ? byUrl.get(guestItem.url) : undefined;
    if (documentId == null) continue;
    await accountDb.annotations.put({ ...mark, documentId });
    await accountDb.outbox.add({
      entity: "annotation",
      op: "upsert",
      id: mark.clientId,
      createdAt: Date.now(),
      attempts: 0,
    });
    moved += 1;
  }
  if (moved) await runSync();

  return { pieces: items.length, marks: moved, skipped };
}

/**
 * The guest body loader, installed on the content cache by the provider. On a
 * miss it reads the item's URL through the public read endpoint and caches the
 * result, so a second open is instant. It also fills in the metadata a piece
 * opened from a list did not have: the title, the source, the author.
 */
export async function loadGuestBody(id: number): Promise<string> {
  const db = openDb(GUEST_ID);
  const item = await db.items.get(id);
  if (!item?.url) return "";
  const page = await guestRead(item.url);
  await db.items.update(id, {
    ...(item.title === item.url && page.title ? { title: page.title } : {}),
    ...(page.wordCount ? { wordCount: page.wordCount } : {}),
    ...(page.site ? { site: page.site } : {}),
    ...(page.author ? { author: page.author } : {}),
  });
  return page.markdown;
}

/** The list slugs a guest picked up, for migration on sign-up. */
export async function guestListSlugs(db: CurioDb): Promise<string[]> {
  const row = await db.meta.get(LISTS);
  return Array.isArray(row?.value) ? (row.value as string[]) : [];
}

/**
 * What the guest has actually done, the signal the nudges read. Live, so a
 * save or a highlight updates the count the moment it lands, with no event
 * plumbing. `null` db (a signed-in reader) is always empty.
 */
export function useGuestSignal(db: CurioDb | null): { items: number; marks: number; read: number } {
  return (
    useLiveQuery(
      async () => {
        if (!db) return { items: 0, marks: 0, read: 0 };
        const [items, marks] = await Promise.all([
          db.items.toArray(),
          db.annotations.toArray().then((rows) => rows.filter((row) => !row.deleted).length),
        ]);
        return {
          items: items.length,
          marks,
          read: items.filter((row) => row.readState === "read").length,
        };
      },
      [db?.name],
      { items: 0, marks: 0, read: 0 },
    ) ?? { items: 0, marks: 0, read: 0 }
  );
}
