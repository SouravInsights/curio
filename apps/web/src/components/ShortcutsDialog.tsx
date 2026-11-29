"use client";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@curio/ui/components/ui/dialog";
import { Kbd } from "@curio/ui/components/ui/kbd";
import { SHORTCUTS } from "@/lib/shortcuts";

const GROUPS = ["General", "Document", "View"] as const;

/**
 * The whole keymap, on `?`. The tooltips show a key next to the action it
 * belongs to; this is where you find them before you know the action exists.
 * Both read from `lib/shortcuts`, so neither can invent a key.
 *
 * Craft rules for this surface, because it is the one surface a reader will
 * screenshot: one cap per physical key, spacing tells chords from sequences
 * from alternatives, and a dotted leader carries the eye from the action to
 * its key — a keymap is a table, not a stack of sentences.
 */
export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 overflow-hidden p-0 [&>button]:hidden">
        <DialogHeader className="relative border-b border-border px-5 py-4 pr-16 text-left">
          <DialogTitle className="type-heading">Keyboard shortcuts</DialogTitle>
          <DialogDescription className="type-caption">
            One key, nothing focused. Press{" "}
            <Kbd className="mx-0.5 h-4 min-w-4 px-1 align-middle text-[10px] leading-none">
              ?
            </Kbd>{" "}
            any time to bring this back.
          </DialogDescription>

          {/* The close affordance is the key that closes it. A keyboard sheet
              with an ✕ is a form; one with an esc cap is a keymap. */}
          <DialogClose
            aria-label="Close shortcuts"
            className="group/esc absolute right-5 top-1/2 -translate-y-1/2 cursor-pointer rounded-[var(--radius-sm)] transition-transform duration-150 active:scale-[var(--press-scale)]"
          >
            <Kbd className="h-6 min-w-10 px-2 text-[11px] lowercase transition-colors group-hover/esc:border-foreground/30 group-hover/esc:text-foreground">
              esc
            </Kbd>
          </DialogClose>
        </DialogHeader>

        {/* The mask's 12px fade zones are exactly the padding, so a resting
            list is never faded — only rows arriving from under the header or
            breathing off the bottom edge are. */}
        <div className="scroll-contain max-h-[70svh] overflow-y-auto px-5 py-3 [mask-image:linear-gradient(to_bottom,transparent,black_12px,black_calc(100%-12px),transparent)]">
          {GROUPS.map((group) => {
            const items = SHORTCUTS.filter((shortcut) => shortcut.group === group);
            if (!items.length) return null;
            return (
              <section key={group} className="py-2.5 first:pt-1 last:pb-1">
                <h3 className="type-label pb-1">{group}</h3>
                <ul className="flex flex-col">
                  {items.map((shortcut) => (
                    <li
                      key={shortcut.id}
                      className="flex min-h-8 items-center justify-between gap-2"
                    >
                      <span className="type-body leading-5 text-muted-foreground">
                        {shortcut.label}
                      </span>
                      {/* The dotted leader: an empty flex item whose bottom edge
                          is nudged onto the label's baseline, so the rule runs
                          under the words, not through the row's middle. */}
                      <span
                        aria-hidden="true"
                        className="mx-1 h-px flex-1 translate-y-[3px] border-b border-dotted border-border/50"
                      />
                      <KeyCaps keys={shortcut.keys} alt={shortcut.alt} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One cap per physical key. Spacing is the grammar: a chord's caps sit 3px
 * apart — one beat; a sequence (`G L`) sits 6px — two beats; alternative
 * bindings (`⌘K` or `/`) sit 10px — a breath. "⌘K" is two caps because the
 * reader's hand presses two keys.
 */
function KeyCaps({ keys, alt }: { keys: string; alt?: string[] }) {
  return (
    <span className="flex flex-none items-center gap-2.5">
      {[keys, ...(alt ?? [])].map((binding) => (
        <span key={binding} className="flex items-center gap-1.5">
          {binding.split(" ").map((chord, i) => (
            <span key={i} className="flex items-center gap-[3px]">
              {[...chord].map((cap, j) => (
                <Kbd key={j} className="h-6 min-w-6 px-1.5 text-[12px]">
                  {cap}
                </Kbd>
              ))}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
