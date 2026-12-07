"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "@curio/ui/components/toast";
import type { CurioDb, UndoRow } from "@/lib/local/db";
import { patchItem } from "@/lib/local/items";
import type { SyncLike } from "@/lib/local/provider";

/**
 * The undo ledger.
 *
 * Every reversible write — a read state, a star — is logged as the patch that
 * puts it back, newest first. It lives in the same per-identity IndexedDB as
 * the library, so it survives a reload and is deleted on sign-out with
 * everything else. `⌘Z` and the History popover read from it; the toast after a
 * write is the discoverable path to it, and the inline strip under an agent
 * answer is the in-context one.
 *
 * Applying an entry is the same local-first patch the reader would make by hand,
 * so the outbox stays the single write path and a mark set offline is not lost.
 */

/** How many entries the ledger keeps. Enough to cover a triage session. */
const CAP = 50;

export interface NewUndo {
  label: string;
  documentId: number;
  readState?: string;
  favorite?: boolean;
}

/** Log a reversible write, trimming the oldest past the cap. */
export async function recordUndo(db: CurioDb, entry: NewUndo): Promise<UndoRow> {
  const row: UndoRow = { id: crypto.randomUUID(), at: Date.now(), ...entry };
  await db.undo.add(row);

  const count = await db.undo.count();
  if (count > CAP) {
    const oldest = await db.undo.orderBy("at").limit(count - CAP).toArray();
    await db.undo.bulkDelete(oldest.map((item) => item.id));
  }
  return row;
}

/** The patch a row reverses to; only the fields it recorded. */
function patchOf(row: UndoRow): { readState?: string; favorite?: boolean } {
  const patch: { readState?: string; favorite?: boolean } = {};
  if (row.readState !== undefined) patch.readState = row.readState;
  if (row.favorite !== undefined) patch.favorite = row.favorite;
  return patch;
}

/** Put one logged write back, and drop it from the ledger. */
export async function undoRow(db: CurioDb, sync: SyncLike, row: UndoRow): Promise<void> {
  await db.undo.delete(row.id);
  await patchItem(db, sync, row.documentId, patchOf(row));
}

/** Undo the newest write. Returns it, or null when there is nothing to undo. */
export async function undoLatest(db: CurioDb, sync: SyncLike): Promise<UndoRow | null> {
  const row = await db.undo.orderBy("at").reverse().first();
  if (!row) return null;
  await undoRow(db, sync, row);
  return row;
}

/**
 * Drop the ledger entry a manual or inline undo just reversed, so History does
 * not list a write that is already back. The newest entry for the document with
 * the state the write set is the one.
 */
export async function dismissUndo(
  db: CurioDb,
  match: { documentId: number; readState?: string; favorite?: boolean },
): Promise<void> {
  const rows = await db.undo.where("documentId").equals(match.documentId).toArray();
  const target = rows
    .filter(
      (row) =>
        (match.readState === undefined || row.readState === match.readState) &&
        (match.favorite === undefined || row.favorite === match.favorite),
    )
    .sort((a, b) => b.at - a.at)[0];
  if (target) await db.undo.delete(target.id);
}

/** The ledger, newest first. Empty until the first write. */
export function useUndoHistory(db: CurioDb | null): UndoRow[] {
  return (
    useLiveQuery(
      async () => (db ? db.undo.orderBy("at").reverse().toArray() : []),
      [db?.name],
      [] as UndoRow[],
    ) ?? []
  );
}

/**
 * Record a write and offer the undo where it happened.
 *
 * A toast is the discoverable half: the reader sees the sentence and one button
 * without knowing a shortcut exists. The History popover is the other half, for
 * the write they did not catch in time.
 */
export function announceUndo(db: CurioDb, sync: SyncLike, entry: NewUndo, message: string): void {
  void recordUndo(db, entry).then((row) => {
    toast.success(message, {
      action: { label: "Undo", onClick: () => void undoRow(db, sync, row) },
    });
  });
}
