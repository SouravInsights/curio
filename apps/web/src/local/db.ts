import Dexie, { type Table } from "dexie";

/**
 * The local library: IndexedDB as the app's database, not a cache of the
 * server's.
 *
 * One database per identity (`curio-<userId>`), so the data physically cannot
 * belong to the wrong person. Everything the user authors lives here first; the
 * server is brought into agreement afterwards.
 *
 * Stores:
 * - `annotations` — highlights and notes, keyed by the client-minted id. This
 *   is what the reader renders and what a write mutates.
 * - `outbox` — the durable write log. A mutation appends a row; the sync loop
 *   flushes it and deletes the rows the server acknowledged. It survives a
 *   reload, which is the whole point: a highlight made offline is not lost.
 * - `meta` — the pull cursor and anything else that must persist across boots.
 */

export interface LocalAnnotation {
  /** The mark's identity. Client-minted, never the server's row id. */
  clientId: string;
  documentId: number;
  kind: "highlight" | "note";
  quote: string;
  prefix: string;
  suffix: string;
  occurrence: number;
  hue: number;
  body: string;
  startLine: number | null;
  endLine: number | null;
  /** A deleted mark stays in the store until it has synced, then it is dropped. */
  deleted: boolean;
  /** Epoch millis. Local clock for local writes; server time once pulled. */
  updatedAt: number;
}

/**
 * A document as the list needs it: the server's fields plus the reader's own
 * (read state, star). One row per document; every filter is an index scan.
 */
export interface LocalItem {
  id: number;
  externalId: string;
  title: string;
  url: string | null;
  site: string;
  author: string;
  /** The bibliographic fields a book carries; null on everything else. */
  publisher: string | null;
  publishedYear: number | null;
  language: string | null;
  /** Whether a cover image is stored, served from the document's cover route. */
  hasCover: boolean;
  kind: string;
  readState: string;
  favorite: boolean;
  readProgress: number;
  lastReadAt: number | null;
  summary: string | null;
  topics: string[] | null;
  questions: string[] | null;
  wordCount: number | null;
  /** The handle a saved list came from, shown as provenance on the row. */
  sourceHandle: string | null;
  addedAt: number;
  updatedAt: number;
}

export type OutboxEntity = "annotation" | "document";
export type OutboxOp = "upsert" | "delete" | "patch";

/** A document patch, as the reader made it — only the fields that changed. */
export interface DocumentPatch {
  readState?: string;
  favorite?: boolean;
  readProgress?: number;
}

export interface OutboxRow {
  /** Local ordering. Auto-incremented, so it is always increasing per write. */
  seq?: number;
  entity: OutboxEntity;
  op: OutboxOp;
  /** The entity's client id. */
  id: string;
  /**
   * A document patch's fields, kept as the reader wrote them. The flush sends
   * this, not a snapshot of the row, so a progress tick can never carry
   * `readState` and overwrite an archive made on another device. Absent on
   * annotations, which carry their state on the row itself.
   */
  payload?: DocumentPatch;
  createdAt: number;
  attempts: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

/**
 * One pending undo, as the ledger stores it.
 *
 * The entry is the *inverse* of a write: the read state or star to put back.
 * `label` is the sentence the History popover and the toast show. The ledger is
 * capped and lives beside the library, so a reload keeps the history and a
 * sign-out drops it with everything else.
 */
export interface UndoRow {
  id: string;
  label: string;
  at: number;
  documentId: number;
  readState?: string;
  favorite?: boolean;
}

export class CurioDb extends Dexie {
  annotations!: Table<LocalAnnotation, string>;
  items!: Table<LocalItem, number>;
  outbox!: Table<OutboxRow, number>;
  meta!: Table<MetaRow, string>;
  undo!: Table<UndoRow, string>;

  constructor(userId: string) {
    super(`curio-${userId}`);
    this.version(1).stores({
      annotations: "clientId, documentId, updatedAt, deleted",
      outbox: "++seq, entity, id",
      meta: "key",
    });
    // v2: the library list moves in, so a filter is a local index scan.
    this.version(2).stores({
      items: "id, readState, favorite, kind, category, addedAt, updatedAt",
    });
    // v3: the link-category taxonomy is retired; topics are the only browse axis.
    this.version(3).stores({
      items: "id, readState, favorite, kind, addedAt, updatedAt",
    });
    // v4: the undo ledger — the reversible writes, newest first, per identity.
    this.version(4).stores({
      undo: "id, at, documentId",
    });
  }
}

/** One open database per identity, reused across renders. */
const open = new Map<string, CurioDb>();

export function openDb(userId: string): CurioDb {
  let db = open.get(userId);
  if (!db) {
    db = new CurioDb(userId);
    open.set(userId, db);
  }
  return db;
}

/** Forget an identity's database — sign-out must not leave it behind. */
export async function dropDb(userId: string): Promise<void> {
  const db = open.get(userId);
  open.delete(userId);
  await db?.delete();
}

/** Whether an identity's database exists, without opening (and creating) it. */
export async function dbExists(userId: string): Promise<boolean> {
  return Dexie.exists(`curio-${userId}`);
}

export const META_CURSOR = "sync.cursor";
export const META_ITEMS_CURSOR = "sync.items.cursor";
