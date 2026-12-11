import type { AnnotationChange, DocumentChange, SyncMutation } from "@/data/api";
import {
  META_CURSOR,
  META_ITEMS_CURSOR,
  type CurioDb,
  type LocalAnnotation,
  type LocalItem,
} from "./db";

/**
 * The server calls the loop makes. Injected so the loop can be tested without a
 * network, and so the engine does not depend on the app's data layer.
 */
export interface SyncApi {
  push(mutations: SyncMutation[]): Promise<{
    applied: number[];
    failed: { seq: number; code: string; message: string }[];
  }>;
  pullAnnotations(cursor: string | null): Promise<{
    cursor: string | null;
    hasMore: boolean;
    annotations: AnnotationChange[];
  }>;
  pullDocuments(cursor: string | null): Promise<{
    cursor: string | null;
    hasMore: boolean;
    documents: DocumentChange[];
  }>;
}

/**
 * The sync loop.
 *
 * Two directions, and they are not symmetric. **Push** drains the outbox: the
 * local store is already the truth, so the server is only being asked to agree.
 * **Pull** feeds server changes back in — a mark made on another device — but
 * never overwrites a local write that has not synced yet.
 *
 * There is no socket. This is a single reader's library, so a flush on write, a
 * pull on focus, and an interval are enough; a realtime channel would be
 * machinery without a requirement.
 */

const PULL_PAGE_LIMIT = 50;
/** A mutation the server keeps rejecting is dropped and logged, not retried forever. */
const MAX_ATTEMPTS = 5;

export class SyncEngine {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private again = false;
  /** When the last background pass started, so focus + visibility cannot stack. */
  private lastBackgroundAt = 0;
  /** When the last full reconcile started, so a foreground return does not repeat one. */
  private lastReconcileAt = 0;
  private reconcileTimer: ReturnType<typeof setInterval> | null = null;
  /** Documents the server removed in this pass, whose marks are now orphaned. */
  private readonly removedDocuments = new Set<number>();
  /** True while the next document pull should also delete rows it does not return. */
  private reconcile = false;

  /**
   * Focus and `visibilitychange` fire together when a tab is returned to, and a
   * slow network can make one pass outlive the next tick. Neither should open a
   * second set of requests for work that just ran.
   */
  private static readonly BACKGROUND_GAP_MS = 15_000;
  /**
   * A foreground return reconciles at most this often. A cursor pull cannot
   * report a row the server deleted; only a full walk can. The cold open and the
   * hourly timer already cover that, so a return to the app is left to the cheap
   * cursor pull.
   */
  private static readonly FOREGROUND_RECONCILE_GAP_MS = 60 * 60 * 1000;

  constructor(
    private readonly db: CurioDb,
    private readonly api: SyncApi,
  ) {}

  /** A write happened — flush soon. Cheap to call on every keystroke. */
  kick(): void {
    void this.run();
  }

  start(): void {
    if (this.timer) return;
    // Opening the app is the one moment a device has to check itself against
    // the server completely, and it is cheap: a full pull is a page of
    // metadata, not a page of text. It is also the only thing that can repair a
    // row the server no longer has, because a cursor feed cannot report a row
    // that is gone. So the reconcile belongs to every open, not to a timer.
    void this.resync();
    this.timer = setInterval(() => this.backgroundRun(), 30_000);
    // A long-lived window (an installed app left open) never remounts, so the
    // reconcile needs its own clock too.
    this.reconcileTimer = setInterval(() => void this.resync(), 60 * 60 * 1000);
    window.addEventListener("online", this.onNetwork);
    window.addEventListener("focus", this.onFocus);
    document.addEventListener("visibilitychange", this.onVisible);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    this.timer = null;
    this.reconcileTimer = null;
    window.removeEventListener("online", this.onNetwork);
    window.removeEventListener("focus", this.onFocus);
    document.removeEventListener("visibilitychange", this.onVisible);
  }

  /**
   * Throw the cursors away and pull from the beginning, deleting local rows the
   * server no longer has. The recovery move for a device that fell behind, and
   * the repair for a row the cursor could not report. The outbox is untouched,
   * so unsent writes survive.
   */
  async resync(): Promise<void> {
    // The flag is what makes a pull start from the beginning. The cursors are
    // deliberately left alone: clearing them here would race a pass already in
    // flight, and a pull that reads a cursor mid-reconcile prunes against a
    // partial view, which deletes rows that are perfectly good.
    this.reconcile = true;
    this.lastReconcileAt = Date.now();
    await this.run();
  }

  private backgroundRun(): void {
    const now = Date.now();
    if (now - this.lastBackgroundAt < SyncEngine.BACKGROUND_GAP_MS) return;
    this.lastBackgroundAt = now;
    void this.run();
  }

  /**
   * The app came back to the front. Reconcile when it has been a while, so a
   * row removed on another device disappears here; otherwise a cursor pull,
   * which is cheaper and covers edits.
   */
  private foregroundRun(): void {
    if (Date.now() - this.lastReconcileAt < SyncEngine.FOREGROUND_RECONCILE_GAP_MS) {
      this.backgroundRun();
      return;
    }
    void this.resync();
  }

  private readonly onNetwork = () => this.foregroundRun();
  private readonly onFocus = () => this.foregroundRun();
  private readonly onVisible = () => {
    if (document.visibilityState === "visible") this.foregroundRun();
  };

  /**
   * One pass: push, then pull. Re-entrant calls collapse into one trailing pass,
   * so a burst of writes does not open a burst of requests.
   */
  async run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    // Each step is independent: a failed push must not stop the pull, and a
    // failed pull must not stop the other entity. Offline, all of them fail
    // fast and the outbox keeps the writes for the next trigger. A failure is
    // logged, never swallowed: a sync that dies quietly is how one device keeps
    // stale data and the reader has no way to know.
    // A resync reconciles both entities: a full pull that also deletes local
    // rows the server did not return.
    const reconcile = this.reconcile;
    this.reconcile = false;
    await this.step("push", () => this.push());
    await this.step("pull-annotations", () => this.pullAnnotations(reconcile));
    await this.step("pull-documents", () => this.pullDocuments(reconcile));
    // A mark whose document left the library has nothing to render against.
    await this.step("prune", () => this.pruneOrphanMarks());
    this.running = false;
    if (this.again) {
      this.again = false;
      void this.run();
    }
  }

  /** Run one step, logging a failure instead of hiding it. */
  private async step(name: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (error) {
      console.error(`[sync] ${name} failed:`, error);
    }
  }

  /** Drain the outbox in order. Idempotent on each mutation's id. */
  async push(): Promise<void> {
    const rows = await this.db.outbox.orderBy("seq").limit(200).toArray();
    if (!rows.length) return;

    const mutations: SyncMutation[] = [];
    const seqOf = new Map<number, (typeof rows)[number]>();
    const skipped: number[] = [];

    for (const row of rows) {
      if (row.seq === undefined) continue;
      seqOf.set(row.seq, row);

      if (row.entity === "document") {
        // The row holds the change the reader made. Send exactly that: a
        // snapshot of the whole row would make a progress tick carry
        // `readState` and overwrite an archive made on another device.
        const payload = row.payload;
        if (!payload || Object.keys(payload).length === 0) {
          skipped.push(row.seq);
          continue;
        }
        mutations.push({
          seq: row.seq,
          entity: "document",
          op: "patch",
          id: row.id,
          payload: payload as Record<string, unknown>,
        });
        continue;
      }

      if (row.op === "upsert") {
        const annotation = await this.db.annotations.get(row.id);
        // A row that was created and then removed locally has nothing to send;
        // its delete is already queued behind this one.
        if (!annotation || annotation.deleted) {
          skipped.push(row.seq);
          continue;
        }
        mutations.push({
          seq: row.seq,
          entity: "annotation",
          op: "upsert",
          id: row.id,
          payload: payloadOf(annotation),
        });
      } else {
        mutations.push({ seq: row.seq, entity: "annotation", op: "delete", id: row.id });
      }
    }

    if (skipped.length) await this.db.outbox.bulkDelete(skipped);
    if (!mutations.length) return;

    const result = await this.api.push(mutations);

    // An applied row is done. A write that landed while the request was in
    // flight is a mutation of its own, queued behind this one, so nothing is
    // lost by dropping it here.
    for (const seq of result.applied) {
      await this.db.outbox.delete(seq);
      const row = seqOf.get(seq);
      // A delete that landed can drop its local row: there is nothing left to
      // render and the server is the one that will report the removal onward.
      if (row?.entity === "annotation" && row.op === "delete") {
        await this.db.annotations.delete(row.id);
      }
    }

    for (const failure of result.failed) {
      const row = seqOf.get(failure.seq);
      if (!row?.seq) continue;
      const attempts = row.attempts + 1;
      // A semantic rejection (a conflict, a payload the server will never
      // accept) is permanent. Retrying it forever would leave the outbox
      // permanently dirty and the reader none the wiser, so it is dropped with
      // a loud log. Transient failures never reach here: the request throws and
      // the whole step is retried on the next pass.
      if (attempts >= MAX_ATTEMPTS) {
        console.error("[sync] dropping a mutation the server keeps rejecting:", {
          entity: row.entity,
          op: row.op,
          id: row.id,
          code: failure.code,
          message: failure.message,
        });
        await this.db.outbox.delete(row.seq);
        continue;
      }
      await this.db.outbox.update(row.seq, { attempts });
    }
  }

  /**
   * Drop marks for documents the server removed in this pass.
   *
   * A document can leave the library (it becomes the agent's own row) while the
   * mark made on it stays behind. The mark has nothing to render against, and
   * leaving it is how a row the reader deleted keeps a ghost in the store.
   *
   * It prunes only the documents this pass actually removed — never "every mark
   * whose document is not local". A mark can arrive a pass before its document
   * does, and pruning on absence would delete it for good, since the server
   * never re-sends an unchanged row.
   */
  async pruneOrphanMarks(): Promise<void> {
    if (!this.removedDocuments.size) return;
    const ids = [...this.removedDocuments];
    this.removedDocuments.clear();
    await this.db.transaction("rw", this.db.annotations, this.db.outbox, async () => {
      const pending = new Set((await this.db.outbox.toArray()).map((row) => row.id));
      const orphans = (await this.db.annotations.where("documentId").anyOf(ids).toArray()).filter(
        (row) => !pending.has(row.clientId),
      );
      if (!orphans.length) return;
      await this.db.annotations.bulkDelete(orphans.map((row) => row.clientId));
    });
  }

  /** Walk the annotation cursor forward until the server has nothing newer. */
  async pullAnnotations(reconcile = false): Promise<void> {
    const seen = reconcile ? new Set<string>() : null;
    let cursor = reconcile ? null : await this.meta(META_CURSOR);
    let complete = false;
    for (let page = 0; page < PULL_PAGE_LIMIT; page++) {
      const result = await this.api.pullAnnotations(cursor);
      await this.apply(result.annotations, seen);
      cursor = result.cursor;
      await this.setMeta(META_CURSOR, cursor);
      if (!result.hasMore) {
        complete = true;
        break;
      }
    }
    // Only a walk that reached the end knows what is absent. A walk cut short
    // has seen a prefix, and pruning against a prefix deletes live rows.
    if (seen && complete) await this.deleteMissingMarks(seen);
  }

  /** Walk the document cursor. The library list is what lands. */
  async pullDocuments(reconcile = false): Promise<void> {
    const seen = reconcile ? new Set<number>() : null;
    // A reconcile must walk from the beginning: its whole purpose is to find
    // the rows a cursor cannot show it, and starting from the cursor would hide
    // exactly the ones it is looking for.
    let cursor = reconcile ? null : await this.meta(META_ITEMS_CURSOR);
    let complete = false;
    for (let page = 0; page < PULL_PAGE_LIMIT; page++) {
      const result = await this.api.pullDocuments(cursor);
      await this.applyItems(result.documents, seen);
      cursor = result.cursor;
      await this.setMeta(META_ITEMS_CURSOR, cursor);
      if (!result.hasMore) {
        complete = true;
        break;
      }
    }
    // A prune is only sound at the end of a full walk. Stopping partway through
    // means everything past the stopping point looks missing, and would be.
    if (seen && complete) await this.deleteMissing(seen);
  }

  /**
   * Apply a page of server changes.
   *
   * A row with a pending outbox entry is left alone: the local write has not
   * reached the server yet, and letting the server's older copy win would make
   * a fresh highlight flicker off the screen.
   */
  async apply(changes: AnnotationChange[], seen?: Set<string> | null): Promise<void> {
    if (!changes.length) return;
    // The outbox is read in the same transaction as the write, so a local write
    // that lands while this runs is seen, not overwritten by the pulled row.
    await this.db.transaction("rw", this.db.annotations, this.db.outbox, async () => {
      const pending = new Set((await this.db.outbox.toArray()).map((row) => row.id));
      for (const change of changes) {
        if (change.deleted) {
          // A local change not yet sent wins over the server's delete, the same
          // as everywhere else. Its pending row also protects it from the prune.
          if (!pending.has(change.clientId)) await this.db.annotations.delete(change.clientId);
          continue;
        }
        seen?.add(change.clientId);
        if (pending.has(change.clientId)) continue;
        await this.db.annotations.put(toLocal(change));
      }
    });
  }

  /**
   * Apply a page of document changes.
   *
   * A server row replaces the local one in full, except for the fields this
   * device has an unsent change for. That is what lets an archive from another
   * device land here even while a progress tick is still queued: the tick names
   * only `readProgress`, so `readState` comes through.
   */
  async applyItems(
    changes: DocumentChange[],
    seen?: Set<number> | null,
  ): Promise<void> {
    if (!changes.length) return;
    // The outbox is read in the same transaction as the write, so a local write
    // that lands while this runs is seen, not overwritten by the pulled row.
    await this.db.transaction("rw", this.db.items, this.db.outbox, async () => {
      const pending = new Map<number, Set<string>>();
      for (const row of await this.db.outbox.where("entity").equals("document").toArray()) {
        const fields = pending.get(Number(row.id)) ?? new Set<string>();
        for (const field of Object.keys(row.payload ?? {})) fields.add(field);
        pending.set(Number(row.id), fields);
      }
      for (const change of changes) {
        if (change.hidden) {
          this.removedDocuments.add(change.id);
          await this.db.items.delete(change.id);
          continue;
        }
        seen?.add(change.id);
        const server = toItem(change);
        const fields = pending.get(change.id);
        const local = fields ? await this.db.items.get(change.id) : undefined;
        if (!fields || !local) {
          await this.db.items.put(server);
          continue;
        }
        await this.db.items.put({
          ...server,
          ...(fields.has("readState") ? { readState: local.readState } : {}),
          ...(fields.has("favorite") ? { favorite: local.favorite } : {}),
          ...(fields.has("readProgress")
            ? { readProgress: local.readProgress, lastReadAt: local.lastReadAt }
            : {}),
        });
      }
    });
  }

  /** Delete the local rows a full pull did not return. */
  private async deleteMissing(seen: Set<number>): Promise<void> {
    const local = (await this.db.items.toCollection().primaryKeys()) as number[];
    const orphans = local.filter((id) => !seen.has(id));
    if (!orphans.length) return;
    await this.db.items.bulkDelete(orphans);
    for (const id of orphans) this.removedDocuments.add(id);
  }

  /**
   * Delete local marks a full pull did not return, except ones not yet sent.
   *
   * A mark made offline lives only in the outbox until it pushes, so it is not
   * in the pull and must not be deleted for it. Everything else is a mark the
   * server no longer has.
   */
  private async deleteMissingMarks(seen: Set<string>): Promise<void> {
    await this.db.transaction("rw", this.db.annotations, this.db.outbox, async () => {
      const pending = new Set((await this.db.outbox.toArray()).map((row) => row.id));
      const local = (await this.db.annotations.toCollection().primaryKeys()) as string[];
      const orphans = local.filter((id) => !seen.has(id) && !pending.has(id));
      if (!orphans.length) return;
      await this.db.annotations.bulkDelete(orphans);
    });
  }

  private async meta(key: string): Promise<string | null> {
    const row = await this.db.meta.get(key);
    return typeof row?.value === "string" ? row.value : null;
  }

  private async setMeta(key: string, value: string | null): Promise<void> {
    await this.db.meta.put({ key, value });
  }
}

function payloadOf(annotation: LocalAnnotation): Record<string, unknown> {
  return {
    documentId: annotation.documentId,
    kind: annotation.kind,
    quote: annotation.quote,
    prefix: annotation.prefix,
    suffix: annotation.suffix,
    occurrence: annotation.occurrence,
    hue: annotation.hue,
    body: annotation.body,
    startLine: annotation.startLine,
    endLine: annotation.endLine,
  };
}

function toItem(change: Extract<DocumentChange, { hidden: false }>): LocalItem {
  return {
    id: change.id,
    externalId: change.externalId,
    title: change.title,
    url: change.url,
    site: change.site,
    author: change.author,
    publisher: change.publisher ?? null,
    publishedYear: change.publishedYear ?? null,
    language: change.language ?? null,
    hasCover: change.hasCover ?? false,
    kind: change.kind,
    readState: change.readState,
    favorite: change.favorite,
    readProgress: change.readProgress,
    lastReadAt: change.lastReadAt,
    summary: change.summary,
    topics: change.topics,
    questions: change.questions,
    wordCount: change.wordCount,
    sourceHandle: change.sourceHandle,
    addedAt: change.addedAt,
    updatedAt: change.updatedAt,
  };
}

function toLocal(change: AnnotationChange): LocalAnnotation {
  return {
    clientId: change.clientId,
    documentId: change.documentId,
    kind: change.kind,
    quote: change.quote,
    prefix: change.prefix,
    suffix: change.suffix,
    occurrence: change.occurrence,
    hue: change.hue,
    body: change.body,
    startLine: change.startLine,
    endLine: change.endLine,
    deleted: change.deleted,
    updatedAt: change.updatedAt,
  };
}
