"use client";

import { useEffect, useRef } from "react";
import { BookOpen, CaretLeft, X } from "@phosphor-icons/react";
import { DialogClose } from "@curio/ui/components/ui/dialog";
import { cn } from "@curio/ui/lib/utils";
import { useFileDrop, useFinePointer } from "./use-file-drop";

/**
 * The way in for a book, as a surface of its own.
 *
 * A book is a file, so the surface is a place to put one: the whole panel takes
 * a drop, and the same panel is the button when there is nothing to drag. The
 * import itself runs behind the window's overlay, so this surface does not
 * repeat the progress. Reached from the palette it is a drill-down: the back
 * row and Escape go up to the palette, and the close dismisses the surface.
 */
export function ImportBookView({
  active,
  onBack,
  onFiles,
  onPickBook,
}: {
  /** Whether this view is the open surface; a view on its way out takes no drops. */
  active: boolean;
  onBack?: () => void;
  onFiles: (files: File[]) => void;
  onPickBook: () => void;
}) {
  const fine = useFinePointer();
  const over = useFileDrop(active && fine, onFiles);
  const zone = useRef<HTMLButtonElement>(null);

  // The surface has one action, so it takes the focus: a keyboard reader lands
  // on it and Enter opens the picker.
  useEffect(() => {
    if (active) zone.current?.focus();
  }, [active]);

  return (
    <div className="flex h-full flex-col">
      {/* The hairlines here are the same alphas of ink the keymap sheet uses:
          on --popover the border token is too close to the fill to read. */}
      <header className="relative shrink-0 border-b border-[color:var(--field-line)] px-5 py-4 pr-14 text-left">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="type-caption -ml-1 mb-1.5 flex w-fit cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-1 py-0.5 transition-colors duration-100 text-faint-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
          >
            <CaretLeft aria-hidden="true" weight="bold" className="h-3 w-3" />
            Commands
          </button>
        ) : null}
        <h2 className="type-heading">Add a book</h2>

        {/* Two exits, and they are different: the back row goes up a level, the
            close dismisses the whole surface. Escape is the back row's key. */}
        <DialogClose
          className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </DialogClose>
      </header>

      <div className="min-h-0 flex-1 p-5">
        <button
          ref={zone}
          type="button"
          onClick={onPickBook}
          className={cn(
            "flex h-full w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed px-4 text-center transition-colors",
            over
              ? "border-green-600/60 bg-green-600/[0.06] dark:border-green-500/60"
              : "border-foreground/20 hover:bg-foreground/[0.03]",
          )}
        >
          <span className="grid h-12 w-12 place-items-center rounded-full bg-foreground/[0.04] text-green-600 dark:text-green-500">
            <BookOpen className="h-5 w-5" />
          </span>
          <span className="type-heading mt-1.5">
            {over ? "Drop it" : "Drop an EPUB anywhere in the window"}
          </span>
          <span className="type-caption">or choose a file</span>
        </button>
      </div>
    </div>
  );
}
