import { indexedDB, IDBKeyRange } from "fake-indexeddb";
import Dexie from "dexie";
import { afterEach, expect, test } from "bun:test";
import type { AnnotationChange, DocumentChange, SyncMutation } from "@curio/api-client";
import { CurioDb, type LocalAnnotation, type LocalItem } from "./db";
import { SyncEngine, type SyncApi } from "./sync";

// Dexie reads its IndexedDB implementation from its dependencies, so hand it the
// in-memory one. `fake-indexeddb/auto` is not enough under `bun test`.
Dexie.dependencies.indexedDB = indexedDB;
Dexie.dependencies.IDBKeyRange = IDBKeyRange;

/**
 * The sync loop's contract, pinned without a network or a browser.
 *
 * Each test names one invariant that a regression would break. The archive bug
 * that prompted this file was a violation of the first two: a document patch
 * carried fields the reader did not change, and a pending patch blocked the
 * server's whole row.
 */

type ShownDoc = Extract<DocumentChange, { hidden: false }>;

/** A server stand-in: records what was pushed, replays what it is told to. */
class StubApi implements SyncApi {
  pushed: SyncMutation[][] = [];
  fail = false;
  onPullAnnotations = (): {
    cursor: string | null;
    hasMore: boolean;
    annotations: AnnotationChange[];
  } => ({ cursor: null, hasMore: false, annotations: [] });
  onPullDocuments = (): {
    cursor: string | null;
    hasMore: boolean;
    documents: DocumentChange[];
  } => ({ cursor: null, hasMore: false, documents: [] });

  async push(mutations: SyncMutation[]) {
    this.pushed.push(mutations);
    if (this.fail) {
      return {
        applied: [],
        failed: mutations.map((m) => ({ seq: m.seq, code: "bad", message: "rejected" })),
      };
    }
    return { applied: mutations.map((m) => m.seq), failed: [] };
  }

  async pullAnnotations() {
    return this.onPullAnnotations();
  }

  async pullDocuments() {
    return this.onPullDocuments();
  }
}

const open: CurioDb[] = [];
function freshDb(): CurioDb {
  const db = new CurioDb(`test-${crypto.randomUUID()}`);
  open.push(db);
  return db;
}

afterEach(async () => {
  await Promise.all(
    open.map((db) => {
      db.close();
      return db.delete();
    }),
  );
  open.length = 0;
});

function item(id: number, over: Partial<LocalItem> = {}): LocalItem {
  return {
    id,
    externalId: `ext-${id}`,
    title: `Doc ${id}`,
    url: null,
    site: "site",
    author: "author",
    publisher: null,
    publishedYear: null,
    language: null,
    hasCover: false,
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
    addedAt: 0,
    updatedAt: 0,
    ...over,
  };
}

function doc(id: number, over: Partial<ShownDoc> = {}): ShownDoc {
  return {
    id,
    hidden: false,
    externalId: `ext-${id}`,
    title: `Doc ${id}`,
    url: null,
    site: "site",
    author: "author",
    publisher: null,
    publishedYear: null,
    language: null,
    hasCover: false,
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
    addedAt: 0,
    updatedAt: 0,
    ...over,
  };
}

function localMark(clientId: string, over: Partial<LocalAnnotation> = {}): LocalAnnotation {
  return {
    clientId,
    documentId: 1,
    kind: "highlight",
    quote: "q",
    prefix: "",
    suffix: "",
    occurrence: 0,
    hue: 3,
    body: "",
    startLine: null,
    endLine: null,
    deleted: false,
    updatedAt: 0,
    ...over,
  };
}

function mark(clientId: string, over: Partial<AnnotationChange> = {}): AnnotationChange {
  return {
    clientId,
    documentId: 1,
    kind: "highlight",
    quote: "q",
    prefix: "",
    suffix: "",
    occurrence: 0,
    hue: 3,
    body: "",
    startLine: null,
    endLine: null,
    stale: false,
    deleted: false,
    updatedAt: 0,
    ...over,
  };
}

test("push sends the fields the reader changed, then clears the outbox", async () => {
  const db = freshDb();
  const api = new StubApi();
  const sync = new SyncEngine(db, api);
  await db.outbox.add({
    entity: "document",
    op: "patch",
    id: "1",
    payload: { readProgress: 50 },
    createdAt: 0,
    attempts: 0,
  });

  await sync.push();

  expect(api.pushed).toHaveLength(1);
  expect(api.pushed[0]?.[0]).toMatchObject({
    entity: "document",
    op: "patch",
    id: "1",
    payload: { readProgress: 50 },
  });
  expect(await db.outbox.count()).toBe(0);

  // Nothing left to send, so a second pass opens no request.
  await sync.push();
  expect(api.pushed).toHaveLength(1);
});

test("a pulled archive lands while a queued progress tick keeps its value", async () => {
  const db = freshDb();
  const sync = new SyncEngine(db, new StubApi());
  await db.items.put(item(1, { readState: "reading", readProgress: 50 }));
  await db.outbox.add({
    entity: "document",
    op: "patch",
    id: "1",
    payload: { readProgress: 50 },
    createdAt: 0,
    attempts: 0,
  });

  await sync.applyItems([doc(1, { readState: "archived", readProgress: 0 })]);

  const row = await db.items.get(1);
  expect(row?.readState).toBe("archived");
  expect(row?.readProgress).toBe(50);
});

test("a full walk prunes rows the server dropped; a cursor pull leaves them", async () => {
  const db = freshDb();
  const api = new StubApi();
  const sync = new SyncEngine(db, api);
  await db.items.bulkPut([item(1), item(2)]);
  api.onPullDocuments = () => ({ cursor: "c", hasMore: false, documents: [doc(1)] });

  await sync.pullDocuments(true);
  expect(await db.items.get(2)).toBeUndefined();

  await db.items.bulkPut([item(1), item(2)]);
  await sync.pullDocuments(false);
  expect(await db.items.get(2)).toBeDefined();
});

test("a walk that never reaches the end prunes nothing", async () => {
  const db = freshDb();
  const api = new StubApi();
  const sync = new SyncEngine(db, api);
  await db.items.bulkPut([item(1), item(2)]);
  api.onPullDocuments = () => ({ cursor: "c", hasMore: true, documents: [doc(1)] });

  await sync.pullDocuments(true);

  expect(await db.items.get(2)).toBeDefined();
});

test("a mark not yet sent is not pruned by a reconcile", async () => {
  const db = freshDb();
  const api = new StubApi();
  const sync = new SyncEngine(db, api);
  await db.annotations.bulkPut([localMark("sent"), localMark("queued")]);
  await db.outbox.add({
    entity: "annotation",
    op: "upsert",
    id: "queued",
    createdAt: 0,
    attempts: 0,
  });
  api.onPullAnnotations = () => ({ cursor: "c", hasMore: false, annotations: [] });

  await sync.pullAnnotations(true);

  expect(await db.annotations.get("queued")).toBeDefined();
  expect(await db.annotations.get("sent")).toBeUndefined();
});

test("a mark created and deleted before a flush queues one delete", async () => {
  const db = freshDb();
  const api = new StubApi();
  const sync = new SyncEngine(db, api);
  await db.annotations.put(localMark("a1", { deleted: true }));
  await db.outbox.bulkAdd([
    { entity: "annotation", op: "upsert", id: "a1", createdAt: 0, attempts: 0 },
    { entity: "annotation", op: "delete", id: "a1", createdAt: 1, attempts: 0 },
  ]);

  await sync.push();

  expect(api.pushed[0]).toHaveLength(1);
  expect(api.pushed[0]?.[0]).toMatchObject({ entity: "annotation", op: "delete", id: "a1" });
  expect(await db.annotations.get("a1")).toBeUndefined();
});

test("a server delete does not remove a mark with an unsent local change", async () => {
  const db = freshDb();
  const sync = new SyncEngine(db, new StubApi());
  await db.annotations.put(localMark("a1"));
  await db.outbox.add({
    entity: "annotation",
    op: "upsert",
    id: "a1",
    createdAt: 0,
    attempts: 0,
  });

  await sync.apply([mark("a1", { deleted: true })]);

  expect(await db.annotations.get("a1")).toBeDefined();
});

test("a mutation the server keeps rejecting is dropped", async () => {
  const db = freshDb();
  const api = new StubApi();
  api.fail = true;
  const sync = new SyncEngine(db, api);
  await db.outbox.add({
    entity: "document",
    op: "patch",
    id: "1",
    payload: { favorite: true },
    createdAt: 0,
    attempts: 0,
  });

  // Sequential on purpose: each pass reads the attempts the last one wrote.
  // eslint-disable-next-line eslint/no-await-in-loop
  for (let i = 0; i < 5; i++) await sync.push();

  expect(await db.outbox.count()).toBe(0);
});
