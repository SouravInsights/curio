"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, CircleNotch } from "@phosphor-icons/react";
import { useReducedMotion } from "@curio/ui/hooks/use-reduced-motion";
import { useFileDrop, useFinePointer } from "@/library/use-file-drop";
import type { ImportRun } from "@/library/use-book-import";

/**
 * The window's answer to a book being dropped on it.
 *
 * The whole window is the target, so the overlay is a frame around the whole
 * window: there is no box to aim at, and nowhere a file can land that is the
 * wrong place. It is the desktop's way in when no surface is already asking for
 * a file; the import surface is the other, and both end in the same import.
 *
 * A drag that carries files says so in its type list; a drag of text or a link
 * does not, and the overlay ignores it. A finger cannot drag out of a file
 * manager, so the listener attaches only where the pointer is fine.
 */

/** The app's strong ease-out: an entrance, so it leaves and arrives on the same curve. */
const EASE = [0.23, 1, 0.32, 1] as const;

/** The disc the gated surfaces wear, so a centred message looks the same everywhere. */
const DISC =
  "grid h-12 w-12 place-items-center rounded-full bg-foreground/[0.04] text-green-600 dark:text-green-500";

export function ImportBookOverlay({
  guest,
  run,
  start,
  enabled,
}: {
  /** A guest has no library to add to, so the drop asks them to sign in. */
  guest: boolean;
  /** The import in flight, or null. */
  run: ImportRun | null;
  start: (files: File[]) => Promise<boolean>;
  /** False while a command surface owns the screen and takes the file itself. */
  enabled: boolean;
}) {
  const fine = useFinePointer();
  const over = useFileDrop(enabled && fine && !run, (files) => void start(files));
  const reduce = useReducedMotion();

  // The import that just finished, kept so the fade-out shows the work rather
  // than falling back to the invitation while the book is already in. Forgot
  // the moment a new drag begins.
  const [last, setLast] = useState<ImportRun | null>(null);
  useEffect(() => {
    if (run) setLast(run);
    else if (over) setLast(null);
  }, [run, over]);
  const progress = run ?? last;
  const visible = over || run !== null;

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="book-drop"
          className="pointer-events-none fixed inset-0 z-[var(--z-file-drop)] bg-background/75 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE }}
        >
          {/* The frame is the target: the whole window takes the file. */}
          <div
            aria-hidden="true"
            className="absolute inset-3 rounded-[var(--radius-panel)] border border-dashed border-foreground/20"
          />
          <motion.div
            className="absolute inset-0 flex items-center justify-center px-6"
            initial={reduce ? false : { y: 6 }}
            animate={{ y: 0 }}
            exit={reduce ? undefined : { y: 4 }}
            transition={{ duration: 0.18, ease: EASE }}
          >
            <div
              className="flex max-w-[22rem] flex-col items-center text-center"
              role="status"
              aria-live="polite"
            >
              {progress ? (
                <>
                  <span className={DISC}>
                    <CircleNotch className="h-5 w-5 animate-spin" weight="bold" />
                  </span>
                  <p className="type-heading mt-4 tabular-nums">
                    {progress.total > 1
                      ? `Adding ${progress.done + 1} of ${progress.total}`
                      : "Adding your book"}
                  </p>
                  <p className="type-caption mt-1.5 w-full truncate">{progress.name}</p>
                </>
              ) : guest ? (
                <>
                  <span className={DISC}>
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <p className="type-heading mt-4">Sign in to add a book</p>
                </>
              ) : (
                <>
                  <span className={DISC}>
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <p className="type-heading mt-4">Drop to add a book</p>
                  <p className="type-caption mt-1.5">EPUB files.</p>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
