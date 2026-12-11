"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent } from "@curio/ui/components/ui/dialog";
import { cn } from "@curio/ui/lib/utils";

export type SurfaceMode = "palette" | "shortcuts" | "import";

/** What a view reached from the palette is handed, so it can go back. */
export interface SurfaceView {
  /** Back to the palette, when there is one beneath. */
  onBack?: () => void;
  /** Whether this view is the one open; a view on its way out takes nothing. */
  active: boolean;
}

/**
 * One panel, two jobs: the command palette and the keymap sheet.
 *
 * Opening the keymap from the palette is a morph, not a close-plus-open.
 * Two dialogs would blink the scrim (two overlays crossfading at different
 * durations) and teleport the box; instead the overlay stays put, the panel
 * itself trades shapes, and only the contents swap. The panel owns the long
 * beat — width and height on the panel's own transition token and the swap
 * curve — while the contents crossfade a hair behind it: the leaving view
 * exits in 110ms, the arriving one lands 60ms late, so the trade reads
 * inside the reshape, not after it.
 *
 * The box is designed, not measured: each mode declares fixed dimensions
 * (the palette's 412px is its own natural maximum; the sheet's are computed
 * from the keymap's rows so a desktop window ends exactly at the bottom
 * padding). Designed sizes are why width/height can animate here without a
 * measurement pass, and why the transform-only rule bends safely — the
 * panel is fixed-position and both views are absolutely positioned, so the
 * resize reflows nothing but the panel's own background.
 *
 * Both views stay mounted once visited so the swap can crossfade; the
 * swapped-out view is hidden and inert, and unmounts with the session so
 * the palette's query and the keymap's section stagger start fresh next
 * time. `⌘K` from the sheet morphs back and returns the caret to the
 * field (`Shell` owns that focus, `blur` here keeps a key from landing in
 * an input the reader can no longer see).
 *
 * A sheet reached FROM the palette is a drill-down, and drill-downs have a
 * way back: a `← Commands` row appears in its header and Escape pops to the
 * palette instead of closing (the stack, not one key). A sheet opened cold
 * on `?` has nothing to go back to and shows no back row.
 */
const SIZE: Record<SurfaceMode, string> = {
  // 48px context header + 44px field + the list's own 320px cap.
  palette: "w-[min(92vw,40rem)] h-[min(80svh,25.75rem)]",
  // Two columns of eleven end at ~528px; smaller windows scroll. Stacked for
  // the phone, where the sheet needs the room.
  shortcuts:
    "w-[min(92vw,28rem)] h-[min(85svh,38rem)] sm:w-[min(94vw,42rem)] sm:h-[min(85svh,33.5rem)]",
  // A focused sheet: a header with its back row, and one zone that is both the
  // drop target and the button. Narrower than the keymap because it has one
  // thing in it.
  import: "w-[min(92vw,26rem)] h-[min(85svh,20rem)]",
};

// The back row grows the header by ~28px; the panel grows with it, riding
// the same size transition rather than making the list scroll for a crumb.
const SHORTCUTS_WITH_BACK = "sm:h-[min(85svh,35.25rem)]";

export function CommandSurface({
  mode,
  onModeChange,
  palette,
  shortcuts,
  importBook,
}: {
  mode: SurfaceMode | null;
  onModeChange: (mode: SurfaceMode | null) => void;
  palette: ReactNode;
  /** Render props: the surface alone knows whether there is a palette
      underneath to hand a drilled-down view a way back to. */
  shortcuts: (view: SurfaceView) => ReactNode;
  importBook: (view: SurfaceView) => ReactNode;
}) {
  // The panel keeps its last shape and contents while the exit animation
  // runs — a mode of null must make it leave, not flinch.
  const lastMode = useRef<SurfaceMode>("palette");
  if (mode) lastMode.current = mode;
  const shown = mode ?? lastMode.current;

  const [mounted, setMounted] = useState<SurfaceMode[]>(mode ? [mode] : []);
  // Adjusted during render, not in an effect: the arriving view must be in
  // the tree on the first paint of its frame — an effect would open an
  // empty panel and patch it a frame later. The arriving view goes last so
  // it crossfades over the leaver.
  if (mode && !mounted.includes(mode)) {
    setMounted([mode, ...mounted]);
  }
  useEffect(() => {
    if (mode !== null) return undefined;
    // Outlive the dialog's exit, then unmount both; the timer catching a
    // reopen just keeps the panel honest.
    const timer = setTimeout(() => setMounted([]), 200);
    return () => clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    // cmdk focused the field when the palette mounted; the keymap sheet covers
    // it and has no field of its own, so keys must not land in it. The import
    // surface takes the focus for its own button instead.
    if (mode === "shortcuts" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [mode]);

  // `shown` keeps this honest through the exit animation: a closing sheet
  // keeps its back row and its taller box until the panel has left.
  const hasPaletteBeneath = shown === "shortcuts" && mounted.includes("palette");
  const onBack =
    mode !== null && mode !== "palette" && mounted.includes("palette")
      ? () => onModeChange("palette")
      : undefined;

  return (
    <Dialog
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open) onModeChange(null);
      }}
    >
      <DialogContent
        aria-label={
          shown === "palette"
            ? "Command palette"
            : shown === "shortcuts"
              ? "Keyboard shortcuts"
              : "Add a book"
        }
        aria-describedby={undefined}
        onEscapeKeyDown={(event) => {
          // Escape walks the stack out one layer at a time: a drill-down
          // pops back to the palette, only the root closes.
          if (onBack) {
            event.preventDefault();
            onBack();
          }
        }}
        className={cn(
          "max-w-none gap-0 overflow-hidden p-0 [&>button]:hidden",
          "transition-[width,height] duration-[var(--duration-panel)] ease-[var(--ease-swap)]",
          SIZE[shown],
          hasPaletteBeneath && SHORTCUTS_WITH_BACK,
        )}
      >
        {mounted.map((m) => (
          <div
            key={m}
            inert={m !== shown}
            className={cn(
              "absolute inset-0",
              m === shown
                ? "animate-[surface-view-in_190ms_var(--ease-enter)_60ms_both]"
                : "pointer-events-none animate-[surface-view-out_110ms_var(--ease-out)_both]",
            )}
          >
            {m === "palette"
              ? palette
              : m === "shortcuts"
                ? shortcuts({ onBack: m === shown ? onBack : undefined, active: mode === m })
                : importBook({ onBack: m === shown ? onBack : undefined, active: mode === m })}
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}
