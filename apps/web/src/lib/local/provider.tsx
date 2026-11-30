"use client";

import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { useMe } from "@/lib/queries";
import { dropDb, openDb, type CurioDb } from "./db";
import {
  clearBodyLoader,
  dropContentDb,
  openContentDb,
  setBodyLoader,
  type ContentDb,
} from "./content";
import { SyncEngine } from "./sync";
import { GUEST_ID, loadGuestBody } from "./guest";
import { clearNudge } from "@/lib/nudges";
import { clearSnapshots } from "@/lib/snapshot";

/**
 * Owns the local database for the current identity, and the sync loop that
 * keeps it in step with the server.
 *
 * The database is per identity (`curio-<userId>`), so a rendered row can never
 * belong to someone else. On sign-out (the identity becoming null) the
 * database is deleted, not just closed: a shared device must not keep the last
 * reader's library on disk.
 *
 * A visitor with no account is an identity too: `guest`. It gets the same
 * stores, which is what lets the whole app run before anyone signs up. It has
 * no sync engine (nothing to push to), so a guest's marks and picks live only
 * on the device. On sign-in the guest stores are migrated, then dropped.
 */

/**
 * What the shell needs from a sync engine. A guest gets a no-op: the write
 * paths call `kick()` the same way, but there is nowhere to flush to.
 */
export interface SyncLike {
  kick(): void;
  run(): Promise<void>;
  start(): void;
  stop(): void;
  subscribe(listener: () => void): () => void;
  /** False when there is nowhere to push. The write paths skip the outbox then. */
  durable?: boolean;
}

const guestSync: SyncLike = {
  kick() {},
  async run() {},
  start() {},
  stop() {},
  subscribe: () => () => {},
  durable: false,
};

interface LocalContextValue {
  /** The library: marks, items, outbox. Local truth, never evicted. */
  db: CurioDb | null;
  sync: SyncLike | null;
  /** The content cache: document bodies, disposable, evicted by budget. */
  content: ContentDb | null;
}

const LocalContext = createContext<LocalContextValue>({ db: null, sync: null, content: null });

export function LocalProvider({ children }: { children: React.ReactNode }) {
  const account = useMe();
  // Signed out and settled: `isSuccess` is true and there is no identity.
  // A seeded offline session keeps its id; only a real "no session" is guest.
  const signedOut = account.isSuccess && account.data == null;
  const identity =
    account.data?.id != null && account.data.id !== ""
      ? String(account.data.id)
      : signedOut
        ? GUEST_ID
        : null;

  const value = useMemo<LocalContextValue>(() => {
    if (!identity) return { db: null, sync: null, content: null };
    const db = openDb(identity);
    const content = openContentDb(identity);
    if (identity === GUEST_ID) {
      // A guest body has no library row; it is read from the source on open.
      setBodyLoader(GUEST_ID, loadGuestBody);
      return { db, sync: guestSync, content };
    }
    return { db, sync: new SyncEngine(db), content };
  }, [identity]);

  // Ask the browser to keep this origin's storage. Best effort: if it says no,
  // the content cache is simply re-fetched when the browser reclaims space.
  useEffect(() => {
    void navigator.storage?.persist?.().catch(() => {});
  }, []);

  useEffect(() => {
    const sync = value.sync;
    if (!sync || identity === GUEST_ID) return;
    sync.start();
    return () => sync.stop();
  }, [value.sync, identity]);

  // Delete the previous identity's databases when the identity changes. A guest
  // store is held back: the shell migrates it into the new account, then drops
  // it. Everything else goes the moment the identity changes.
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const prev = previous.current;
    if (prev && prev !== identity) {
      if (prev !== GUEST_ID) {
        void dropDb(prev);
        void dropContentDb(prev);
      }
      // The server-answer snapshots belonged to the old reader too.
      clearSnapshots();
    }
    previous.current = identity;
  }, [identity]);

  return <LocalContext.Provider value={value}>{children}</LocalContext.Provider>;
}

/** Forget a guest's stores once they have been migrated into an account. */
export async function dropGuestStores(): Promise<void> {
  clearBodyLoader(GUEST_ID);
  await dropDb(GUEST_ID);
  await dropContentDb(GUEST_ID);
}

/**
 * Forget this device's guest library.
 *
 * The guest store is one key per browser profile, so two people sharing a
 * profile share a library. There is no way to tell them apart automatically, so
 * this is the way out: drop the stores, forget the note, and reload onto a
 * fresh guest. It is the guest's equivalent of signing out.
 */
export async function resetGuest(): Promise<void> {
  await dropGuestStores();
  clearNudge();
  if (typeof window !== "undefined") window.location.reload();
}

export function useLocal(): LocalContextValue {
  return useContext(LocalContext);
}
