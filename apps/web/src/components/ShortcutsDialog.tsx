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
 * screenshot: the action owns the ink and the cap is the annotation (never
 * the other way around); one cap per physical key, with spacing as the
 * grammar — 3px is a chord, 6px a sequence, 10px an alternative; and a round-
 * dotted leader — border-dotted draws browser squares — carries the eye from
 * the action to its key. A keymap is a table, not a stack of sentences.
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
            <Kbd className="mx-0.5 h-[15px] min-w-[15px] px-1 align-middle text-[10px] leading-none">
              ?
            </Kbd>{" "}
            any time to bring this back.
          </DialogDescription>

          {/* The close affordance is the key that closes it, built like one:
              hover lifts it a hair, active sinks it a pixel and takes the lift
              — a key that physically depresses. An ✕ would make it a form. */}
          <DialogClose
            aria-label="Close shortcuts"
            className="group/esc absolute right-5 top-1/2 -translate-y-1/2 cursor-pointer rounded-[var(--radius-sm)] transition-transform duration-150 focus-visible:outline-none active:scale-[var(--press-scale)]"
          >
            <Kbd className="h-6 min-w-10 px-2 text-[11px] lowercase transition-[color,box-shadow,transform] duration-100 group-hover/esc:text-foreground group-hover/esc:shadow-tip group-focus-visible/esc:ring-2 group-focus-visible/esc:ring-foreground/25 group-focus-visible/esc:ring-offset-1 group-focus-visible/esc:ring-offset-popover group-active/esc:translate-y-px group-active/esc:shadow-[inset_0_-1px_0_rgba(16,16,24,0.07),0_0_0_0.5px_rgba(16,16,24,0.1)] dark:group-active/esc:shadow-[inset_0_-1px_0_rgba(0,0,0,0.4),0_0_0_0.5px_rgba(255,255,255,0.1)]">
              esc
            </Kbd>
          </DialogClose>
        </DialogHeader>

        {/* The mask's 12px fade zones are exactly the padding, so a resting
            list is never faded — only rows arriving from under the header or
            breathing off the bottom edge are. */}
        <div className="scroll-contain max-h-[70svh] overflow-y-auto px-5 py-3 [mask-image:linear-gradient(to_bottom,transparent,black_12px,black_calc(100%-12px),transparent)]">
          {GROUPS.map((group, gi) => {
            const items = SHORTCUTS.filter((shortcut) => shortcut.group === group);
            if (!items.length) return null;
            return (
              <section
                key={group}
                style={{ animationDelay: `${30 + gi * 80}ms` }}
                className="animate-[sheet-section-in_280ms_var(--ease-enter)_both] border-t border-border/40 py-2.5 first:border-t-0 first:pt-1 last:pb-1"
              >
                <h3 className="type-label pb-1.5">{group}</h3>
                <ul className="flex flex-col">
                  {items.map((shortcut) => (
                    <li
                      key={shortcut.id}
                      className="flex min-h-8 items-center justify-between gap-2"
                    >
                      <span className="type-body leading-5 text-foreground">
                        {shortcut.label}
                      </span>
                      {/* The leader: round dots at a 5px period — border-dotted
                          draws browser squares — sat just under the label's
                          baseline, like a rule the words were written on. */}
                      <span
                        aria-hidden="true"
                        className="mx-1.5 h-[2px] flex-1 self-end mb-[9px] bg-[image:radial-gradient(circle,hsl(var(--foreground)/0.22)_0.8px,transparent_0.8px)] bg-[length:5px_2px] bg-repeat-x bg-[position:left_center]"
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
