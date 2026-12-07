import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "@curio/ui/components/toast";
import { importLinks, saveList } from "@/data/api";
import { clearNudge } from "@/shell/nudges";
import { track } from "@/shell/track";
import { type CurioDb, openDb } from "./db";
import { GUEST_ID, guestHasData, guestListSlugs } from "./guest";
import { patchItem } from "./items";
import { dropGuestStores, type SyncLike } from "./provider";

/**
 * Bringing a guest's reading into a new account.
 *
 * The note promises that what a visitor kept survives sign-up, so this has to
 * be durable, not a best-effort loop with a spinner. The design:
 *
 * - **One record in the account's `meta` store** carries the run's state. It is
 *   written as work lands, so a reload, a crash or a closed tab resumes instead
 *   of restarting blind.
 * - **Idempotent by construction.** Lists are re-read by slug, pieces by URL,
 *   marks by client id. A resumed run redoes the cheap parts and finds the rest
 *   already in place; nothing is ever duplicated.
 * - **Batched and concurrent.** A saved list already runs its pieces through
 *   the pipeline three at a time; pasted links go through `/library/import`,
 *   which runs them server-side. The whole move is a handful of round trips,
 *   not one per article.
 * - **The guest stores are dropped only on a clean finish.** If anything could
 *   not be moved the stores stay, the record says `partial`, and the reader is
 *   offered a retry. That is the difference between "kept on this device" being
 *   true and being a sentence in a toast.
 */

export const MIGRATION_KEY = "guest.migration";
/** The running progress toast, driven from the persisted record. */
export const MIGRATION_PROGRESS_TOAST = "guest-migration-progress";
/** The final success or retry toast. */
const MIGRATION_TOAST = "guest-migration";

/** Links per import request. Small enough to report progress, large enough to matter. */
const IMPORT_BATCH = 25;
/** Marks per local write. The transaction is cheap; this just paces the UI. */
const MARK_BATCH = 25;

export interface MigrationState {
  status: "running" | "done" | "partial";
  phase: "lists" | "pieces" | "marks" | "done";
  /** Guest pieces plus marks, the two things the reader counts. */
  total: number;
  done: number;
  pieces: number;
  marks: number;
  skipped: number;
  /** The subset of `skipped` that are marks, for an honest retry sentence. */
  skippedMarks: number;
  startedAt: number;
  finishedAt: number | null;
}

/** One run per database, so a re-render or a second trigger cannot double it. */
const inFlight = new Map<string, Promise<MigrationState>>();

function chunked<T>(rows: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

async function writeState(db: CurioDb, state: MigrationState): Promise<void> {
  await db.meta.put({ key: MIGRATION_KEY, value: state });
}

export async function readMigrationState(db: CurioDb): Promise<MigrationState | null> {
  const row = await db.meta.get(MIGRATION_KEY);
  const value = row?.value as MigrationState | undefined;
  return value && typeof value.status === "string" ? value : null;
}

export async function clearMigrationState(db: CurioDb): Promise<void> {
  await db.meta.delete(MIGRATION_KEY);
}

/**
 * Move the guest store into the account. Safe to call more than once: an
 * in-flight run is returned rather than started twice.
 */
export function runGuestMigration(accountDb: CurioDb, sync: SyncLike): Promise<MigrationState> {
  const existing = inFlight.get(accountDb.name);
  if (existing) return existing;
  const run = migrate(accountDb, sync).finally(() => inFlight.delete(accountDb.name));
  inFlight.set(accountDb.name, run);
  return run;
}

async function migrate(accountDb: CurioDb, sync: SyncLike): Promise<MigrationState> {
  const guest = openDb(GUEST_ID);
  const items = await guest.items.toArray();
  const marks = (await guest.annotations.toArray()).filter((row) => !row.deleted);
  const slugs = await guestListSlugs(guest);
  // A piece with no URL cannot be re-read on the server. It is left behind, and
  // its marks are counted as skipped below.
  const linkable = items.filter((item) => item.url);

  const state: MigrationState = {
    status: "running",
    phase: "lists",
    total: linkable.length + marks.length,
    done: 0,
    pieces: 0,
    marks: 0,
    skipped: 0,
    skippedMarks: 0,
    startedAt: Date.now(),
    finishedAt: null,
  };
  await writeState(accountDb, state);

  // 1. Saved lists, re-read through the server pipeline so provenance and
  //    embeddings are what a signed-in save would have produced. A list that
  //    cannot be re-read is not fatal: its pieces still fall through to the
  //    per-link import below, just without the source handle.
  for (const slug of slugs) {
    try {
      await saveList(slug);
    } catch {
      /* the per-link import below is the fallback */
    }
  }
  await sync.run();

  // 2. Everything the lists did not cover: a pasted link, a piece opened from a
  //    list without saving it. Batched, so a library of thirty is two requests.
  const known = new Set(
    (await accountDb.items.toArray()).map((row) => row.url).filter((url): url is string => !!url),
  );
  const pending = linkable.filter((item) => !known.has(item.url as string));
  // Pieces the lists already brought in are moved too; count them as such.
  const fromLists = linkable.length - pending.length;
  state.pieces += fromLists;
  state.done += fromLists;

  state.phase = "pieces";
  await writeState(accountDb, state);
  for (const chunk of chunked(pending, IMPORT_BATCH)) {
    try {
      const result = await importLinks(
        chunk.map((item) => ({ url: item.url as string, kind: item.kind })),
      );
      for (const row of result.results) {
        if (row.ok) {
          known.add(row.url);
          state.pieces += 1;
        } else {
          state.skipped += 1;
        }
        state.done += 1;
      }
    } catch {
      // The whole request failed (offline, server down). Leave the rest for a
      // retry rather than counting them as moved.
      state.skipped += chunk.length;
      state.done += chunk.length;
    }
    await writeState(accountDb, state);
  }

  // 3. Pull so every piece has its account document id, then remap the marks.
  await sync.run();
  const accountItems = await accountDb.items.toArray();
  const byUrl = new Map(
    accountItems.filter((row) => row.url).map((row) => [row.url as string, row.id]),
  );
  const accountById = new Map(accountItems.map((row) => [row.id, row]));

  // The reader's own fields are state too: a piece they finished or starred must
  // not arrive unread. Defaults are skipped so an existing account is never
  // reset to unread by a stale guest row.
  for (const item of items) {
    if (!item.url) continue;
    const id = byUrl.get(item.url);
    const row = id == null ? undefined : accountById.get(id);
    if (id == null || !row) continue;
    const patch: { readState?: string; favorite?: boolean; readProgress?: number } = {};
    if (item.readState !== "unread" && item.readState !== row.readState) {
      patch.readState = item.readState;
    }
    if (item.favorite && !row.favorite) patch.favorite = true;
    if (item.readProgress > row.readProgress) patch.readProgress = item.readProgress;
    if (Object.keys(patch).length) await patchItem(accountDb, sync, id, patch);
  }

  const already = new Set((await accountDb.annotations.toArray()).map((row) => row.clientId));

  state.phase = "marks";
  await writeState(accountDb, state);
  for (const chunk of chunked(marks, MARK_BATCH)) {
    await accountDb.transaction("rw", accountDb.annotations, accountDb.outbox, async () => {
      for (const mark of chunk) {
        const guestItem = items.find((row) => row.id === mark.documentId);
        const documentId = guestItem?.url ? byUrl.get(guestItem.url) : undefined;
        if (documentId == null) {
          // The piece never made it, so the mark has nowhere to land.
          state.skipped += 1;
          state.skippedMarks += 1;
          state.done += 1;
          continue;
        }
        if (!already.has(mark.clientId)) {
          await accountDb.annotations.put({ ...mark, documentId });
          already.add(mark.clientId);
        }
        // A resumed run must not queue the same mark twice, and a run that
        // wrote the mark but died before the outbox row must still queue it.
        const queued = await accountDb.outbox.where("id").equals(mark.clientId).count();
        if (!queued) {
          await accountDb.outbox.add({
            entity: "annotation",
            op: "upsert",
            id: mark.clientId,
            createdAt: Date.now(),
            attempts: 0,
          });
        }
        state.marks += 1;
        state.done += 1;
      }
    });
    await writeState(accountDb, state);
  }
  // Push the read-state patches and the remapped marks.
  await sync.run();

  state.status = state.skipped > 0 ? "partial" : "done";
  state.phase = "done";
  state.finishedAt = Date.now();
  await writeState(accountDb, state);
  return state;
}

/** A clean finish: the guest stores have served their purpose and go. */
async function finish(accountDb: CurioDb, state: MigrationState): Promise<void> {
  await dropGuestStores();
  clearNudge();
  await clearMigrationState(accountDb);
  if (state.pieces > 0 || state.marks > 0 || state.skipped > 0) {
    track("guest_migrated", {
      pieces: state.pieces,
      marks: state.marks,
      skipped: state.skipped,
    });
  }
  // The bar's job is done; hand the slot to the result.
  toast.dismiss(MIGRATION_PROGRESS_TOAST);
  toast.success(summaryOf(state), { id: MIGRATION_TOAST, description: undefined });
}

function summaryOf(state: MigrationState): string {
  const parts = [
    state.pieces > 0 ? `${state.pieces} piece${state.pieces === 1 ? "" : "s"}` : null,
    state.marks > 0 ? `${state.marks} highlight${state.marks === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  if (parts.length === 0) return "Your account is ready.";
  return `Brought your ${parts.join(" and ")} into your account.`;
}

/** Hand the slot from the progress bar to a retryable error. */
function showRetry(message: string, retry: () => void): void {
  toast.dismiss(MIGRATION_PROGRESS_TOAST);
  toast.error(message, {
    id: MIGRATION_TOAST,
    description: undefined,
    duration: Infinity,
    action: { label: "Try again", onClick: retry },
  });
}

function partialOf(state: MigrationState): string {
  const pieces = state.skipped - state.skippedMarks;
  const parts = [
    pieces > 0 ? `${pieces} ${pieces === 1 ? "piece" : "pieces"}` : null,
    state.skippedMarks > 0
      ? `${state.skippedMarks} ${state.skippedMarks === 1 ? "highlight" : "highlights"}`
      : null,
  ].filter(Boolean);
  return `${parts.join(" and ")} could not be moved. They are still on this device.`;
}

/**
 * Runs the migration once the identity is an account, and reports it.
 *
 * On boot an interrupted run resumes from its record. A `partial` run is left
 * alone: retrying a permanently broken link on every load would hammer the
 * server and never finish. The reader gets a retry instead.
 */
export function useGuestMigration(
  accountDb: CurioDb | null,
  sync: SyncLike | null,
  active: boolean,
): void {
  const state =
    useLiveQuery(
      () => (accountDb ? readMigrationState(accountDb) : Promise.resolve(null)),
      [accountDb?.name],
    ) ?? null;

  // The running progress is a custom toast driven by `MigrationProgress` from
  // the same record. Here we only own the run and its final result.
  const retryRef = useRef<() => void>(() => {});

  // A partial run survives a reload, so the retry has to be rebuilt from the
  // record rather than from the run that produced it.
  useEffect(() => {
    if (!state || state.status !== "partial") return;
    showRetry(partialOf(state), () => retryRef.current());
  }, [state]);

  const run = useCallback(async () => {
    if (!accountDb || !sync) return;
    try {
      const result = await runGuestMigration(accountDb, sync);
      if (result.status === "done") {
        await finish(accountDb, result);
        return;
      }
      showRetry(partialOf(result), () => retryRef.current());
    } catch {
      showRetry("Could not bring your reading over. Your pieces are still on this device.", () =>
        retryRef.current(),
      );
    }
  }, [accountDb, sync]);

  useEffect(() => {
    retryRef.current = () => void run();
  }, [run]);

  useEffect(() => {
    if (!active || !accountDb || !sync) return;
    let cancelled = false;
    void (async () => {
      const existing = await readMigrationState(accountDb);
      if (existing?.status === "partial") return;
      const hasGuest = await guestHasData();
      if (!hasGuest) {
        if (existing) await clearMigrationState(accountDb);
        return;
      }
      if (cancelled) return;
      await run();
    })();
    return () => {
      cancelled = true;
    };
  }, [active, accountDb, sync, run]);
}
