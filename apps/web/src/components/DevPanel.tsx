"use client";

import { useRef, useState } from "react";
import { toast } from "@curio/ui/components/toast";
import { cn } from "@curio/ui/lib/utils";
import { useMe, useSignOut } from "@/lib/queries";
import { GUEST_ID } from "@/lib/local/guest";
import { openDb } from "@/lib/local/db";
import { contentCache, openContentDb } from "@/lib/local/content";
import { dropGuestStores, useLocal } from "@/lib/local/provider";
import { MIGRATION_KEY, MIGRATION_PROGRESS_TOAST, type MigrationState } from "@/lib/local/migrate";

/**
 * Dev only. A floating panel to exercise the guest-to-account flow without
 * waiting on the server pipeline, and to preview the migration toast states.
 *
 * Rendered by `Providers` only when `NODE_ENV !== "production"`. Nothing here
 * ships: the production build dead-codes the import.
 */

const TOAST_ID = "guest-migration";

interface SeedPiece {
  id: number;
  title: string;
  url: string;
  site: string;
  author: string;
  kind: string;
  readState: string;
  favorite: boolean;
  readProgress: number;
  markdown: string;
  highlight?: string;
}

const SEED: SeedPiece[] = [
  {
    id: -101,
    title: "The Timeless Way of Building",
    url: "https://example.com/timeless-way",
    site: "example.com",
    author: "Christopher Alexander",
    kind: "book",
    readState: "reading",
    favorite: true,
    readProgress: 42,
    markdown:
      "# The Timeless Way of Building\n\nThere is one timeless way of building. It is thousands of years old, and the same today as it has always been. The great traditional buildings of the past, the villages and tents and temples in which man feels at home, have always been made by people who were very close to the center of this way.\n\nAs you will see, this way will lead anyone who looks for it to buildings which are themselves as ancient in their form as the trees and the hills, and as our faces are.",
    highlight: "There is one timeless way of building.",
  },
  {
    id: -102,
    title: "A Pattern Language",
    url: "https://example.com/pattern-language",
    site: "example.com",
    author: "Christopher Alexander",
    kind: "book",
    readState: "read",
    favorite: false,
    readProgress: 100,
    markdown:
      "# A Pattern Language\n\nThe patterns are the atoms of a language. Each pattern describes a problem which occurs over and over again in our environment, and then describes the core of the solution to that problem, in such a way that you can use this solution a million times over, without ever doing it the same way twice.\n\nA pattern language gives each person who uses it the power to create an infinite variety of new and unique buildings, just as his ordinary language gives him the power to create an infinite variety of sentences.",
    highlight: "The patterns are the atoms of a language.",
  },
  {
    id: -103,
    title: "How to Take Smart Notes",
    url: "https://example.com/smart-notes",
    site: "example.com",
    author: "Sönke Ahrens",
    kind: "article",
    readState: "unread",
    favorite: false,
    readProgress: 0,
    markdown:
      "# How to Take Smart Notes\n\nWriting is not what follows research, learning or studying, it is the medium of all this work. If we write while we read, we do not just remember better, we also produce something that can be used later.\n\nThe quality of a note depends on the quality of the connections we make, not on the amount of text we copy.",
    highlight:
      "Writing is not what follows research, learning or studying, it is the medium of all this work.",
  },
  {
    id: -104,
    title: "The Craftsman",
    url: "https://example.com/the-craftsman",
    site: "example.com",
    author: "Richard Sennett",
    kind: "book",
    readState: "unread",
    favorite: false,
    readProgress: 0,
    markdown:
      "# The Craftsman\n\nCraftsmanship names an enduring, basic human impulse, the desire to do a job well for its own sake. The craftsman is curious about the things he makes, and this curiosity is a form of care.\n\nEvery good craftsman conducts a dialogue between concrete practices and thinking; this dialogue evolves into sustaining habits, and these habits establish a rhythm between problem solving and problem finding.",
    highlight:
      "Craftsmanship names an enduring, basic human impulse, the desire to do a job well for its own sake.",
  },
  {
    id: -105,
    title: "Thinking in Systems",
    url: "https://example.com/thinking-in-systems",
    site: "example.com",
    author: "Donella Meadows",
    kind: "article",
    readState: "read",
    favorite: true,
    readProgress: 100,
    markdown:
      "# Thinking in Systems\n\nA system is a set of things, people, cells, molecules, or whatever, interconnected in such a way that they produce their own pattern of behavior over time. The system may be buffeted, constricted, triggered, or driven by outside forces, but the system's response to its environment is a characteristic of the system itself.\n\nLeverage points are places to intervene in a system. The higher the leverage, the more the system changes for a given effort.",
    highlight:
      "A system is a set of things, people, cells, molecules, or whatever, interconnected in such a way that they produce their own pattern of behavior over time.",
  },
];

/** Write the fake pieces and their marks straight into the guest stores. */
async function seedGuest(): Promise<number> {
  const db = openDb(GUEST_ID);
  const content = contentCache(openContentDb(GUEST_ID));

  await db.transaction("rw", db.items, db.annotations, async () => {
    await db.items.clear();
    await db.annotations.clear();
  });

  const now = Date.now();
  for (let i = 0; i < SEED.length; i++) {
    const piece = SEED[i]!;
    await db.items.put({
      id: piece.id,
      externalId: piece.url,
      title: piece.title,
      url: piece.url,
      site: piece.site,
      author: piece.author,
      kind: piece.kind,
      readState: piece.readState,
      favorite: piece.favorite,
      readProgress: piece.readProgress,
      lastReadAt: piece.readState === "unread" ? null : now - i * 3_600_000,
      summary: `${piece.title} in one line.`,
      topics: null,
      questions: null,
      wordCount: piece.markdown.split(/\s+/).length,
      sourceHandle: null,
      addedAt: now - i * 86_400_000,
      updatedAt: now - i * 86_400_000,
    });
    await content.save(piece.id, piece.markdown);

    if (piece.highlight) {
      const start = piece.markdown.indexOf(piece.highlight);
      const before = start >= 0 ? piece.markdown.slice(0, start) : "";
      await db.annotations.put({
        clientId: crypto.randomUUID(),
        documentId: piece.id,
        kind: "highlight",
        quote: piece.highlight,
        prefix: before.slice(-40),
        suffix: piece.markdown.slice(
          start + piece.highlight.length,
          start + piece.highlight.length + 40,
        ),
        occurrence: 0,
        hue: i % 8,
        body: "",
        startLine: null,
        endLine: null,
        deleted: false,
        updatedAt: now,
      });
    }
  }

  return SEED.length;
}

export function DevPanel() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const account = useMe();
  const signedIn = account.data != null;
  const signOut = useSignOut();
  const { db } = useLocal();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }

  /**
   * Drive the real progress card by writing the same `meta` record the engine
   * writes, then hand off to the same success or retry toast. No server, no
   * account: this is the UI path, not the pipeline.
   */
  async function play(outcome: "card" | "success" | "partial") {
    if (!db) return;
    stop();
    const total = 12;
    let done = 0;
    const base: MigrationState = {
      status: "running",
      phase: "pieces",
      total,
      done: 0,
      pieces: 0,
      marks: 0,
      skipped: 0,
      skippedMarks: 0,
      startedAt: Date.now(),
      finishedAt: null,
    };
    const write = (patch: Partial<MigrationState>) =>
      db.meta.put({ key: MIGRATION_KEY, value: { ...base, ...patch } });

    await write({ done: 0 });
    timer.current = setInterval(() => {
      done += 1;
      if (done < total) {
        void write({ done, pieces: done });
        return;
      }
      stop();
      void db.meta.delete(MIGRATION_KEY);
      toast.dismiss(MIGRATION_PROGRESS_TOAST);
      if (outcome === "card") return;
      if (outcome === "partial") {
        toast.error("2 pieces could not be moved. They are still on this device.", {
          id: TOAST_ID,
          description: undefined,
          duration: Infinity,
          action: { label: "Try again", onClick: () => void play("partial") },
        });
      } else {
        toast.success("Brought your 6 pieces and 2 highlights into your account.", {
          id: TOAST_ID,
          description: undefined,
        });
      }
    }, 350);
  }

  async function stopCard() {
    stop();
    if (db) await db.meta.delete(MIGRATION_KEY);
  }

  async function seed() {
    setBusy(true);
    try {
      const count = await seedGuest();
      toast.success(`Seeded ${count} guest pieces.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Seed failed.");
    } finally {
      setBusy(false);
    }
  }

  async function clearGuest() {
    setBusy(true);
    try {
      await dropGuestStores();
      toast("Guest stores cleared.");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setBusy(true);
    try {
      await signOut.mutateAsync();
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-20 left-4 z-[999999] rounded-full bg-foreground px-3 py-1.5 text-[11px] font-medium text-background shadow-float"
      >
        dev
      </button>
    );
  }

  return (
    <div className="fixed bottom-20 left-4 z-[999999] w-72 rounded-[var(--radius-card)] border border-border bg-popover p-3 text-foreground shadow-float">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-semibold">Curio dev</p>
        <button
          type="button"
          onClick={() => {
            stop();
            setOpen(false);
          }}
          className="text-[11px] text-faint-foreground hover:text-foreground"
        >
          close
        </button>
      </div>

      <p className="mt-2 text-[10px] uppercase tracking-wide text-faint-foreground">Migration UI</p>
      <div className="mt-1 flex gap-1.5">
        <DevButton onClick={() => void play("card")}>Play card</DevButton>
        <DevButton onClick={() => void stopCard()}>Stop</DevButton>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <DevButton onClick={() => void play("success")}>Card → success</DevButton>
        <DevButton onClick={() => void play("partial")}>Card → retry</DevButton>
      </div>

      <p className="mt-3 text-[10px] uppercase tracking-wide text-faint-foreground">
        Guest library
      </p>
      <div className="mt-1 flex gap-1.5">
        <DevButton disabled={busy} onClick={() => void seed()}>
          Seed 5 pieces
        </DevButton>
        <DevButton disabled={busy} onClick={() => void clearGuest()}>
          Clear
        </DevButton>
      </div>

      <p className="mt-3 text-[10px] uppercase tracking-wide text-faint-foreground">Identity</p>
      <div className="mt-1 flex items-center gap-1.5">
        <span className="text-[11px] text-muted-foreground">
          {signedIn ? "signed in" : "guest"}
        </span>
        {signedIn ? (
          <DevButton disabled={busy} onClick={() => void leave()}>
            Sign out to guest
          </DevButton>
        ) : null}
      </div>
      <p className="mt-2 text-[10px] leading-snug text-faint-foreground">
        Seed, then sign out, then open the Library to see the fake pieces. Sign up to run the real
        move. The Play buttons show the toast without a server.
      </p>
    </div>
  );
}

function DevButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-[var(--radius-control)] border border-border px-2 py-1 text-[11px] text-foreground transition-colors hover:bg-[var(--hover)]",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      {children}
    </button>
  );
}
