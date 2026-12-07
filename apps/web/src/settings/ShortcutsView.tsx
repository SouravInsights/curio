"use client";

import { DialogClose } from "@curio/ui/components/ui/dialog";
import { Kbd } from "@curio/ui/components/ui/kbd";
import { CaretLeft } from "@phosphor-icons/react";
import { SHORTCUTS } from "@/shell/shortcuts";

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
 *
 * On a desktop the table gets the width it is owed: two columns split by
 * intent, not by the browser's balancer — "act on this piece" (General +
 * Document) on the left, "get around" (View) on the right, one hairline
 * between. Twenty-three rows were a scroll; two columns of eleven are a
 * glance. Below `sm` the columns stack in the same order and scroll as
 * before; the panel sizes itself in `CommandSurface`, where the palette's
 * morph into this sheet is choreographed. Reached from the palette, the
 * sheet is a drill-down: it grows a `← Commands` row (the phone's only way
 * back) and Escape pops instead of closing — `CommandSurface` owns both.
 */

/** Column-major on purpose: the grid must not re-flow the groups. */
const COLUMNS = [
  ["General", "Document"],
  ["View"],
] as const;

export function ShortcutsView({ onBack }: { onBack?: () => void }) {
  let beat = 0;

  return (
    <div className="flex h-full flex-col">
      {/* The hairlines on this panel are alphas of the ink, never --border:
          on dark --popover the border token is 1% of lightness away from the
          fill and the rule would vanish. --field-line is the structural
          rule; the section separators take the same ink a stop quieter. */}
      <header className="relative shrink-0 border-b border-[color:var(--field-line)] px-5 py-4 pr-16 text-left">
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
        <h2 className="type-heading">Keyboard shortcuts</h2>
        <p className="type-caption mt-1.5">
          One key, nothing focused. Press{" "}
          <Kbd className="mx-0.5 h-[15px] min-w-[15px] px-1 align-middle text-[10px] leading-none">
            ?
          </Kbd>{" "}
          any time to bring this back.
        </p>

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
      </header>

      {/* The mask's 12px fade zones are exactly the padding, so a resting
          list is never faded — only rows arriving from under the header or
          breathing off the bottom edge are. */}
      <div className="scroll-contain min-h-0 flex-1 overflow-y-auto px-5 py-3 [mask-image:linear-gradient(to_bottom,transparent,black_12px,black_calc(100%-12px),transparent)]">
        <div className="sm:grid sm:grid-cols-2">
          {COLUMNS.map((groups, column) => (
            <div
              key={column}
              className={
                column === 0
                  ? "sm:pr-6"
                  : // Stacked, the second column re-earns the separator the
                    // flat list had; side by side, the hairline is the gutter.
                    "max-sm:mt-2.5 max-sm:border-t max-sm:border-foreground/7 max-sm:pt-2.5 sm:border-l sm:border-foreground/7 sm:pl-6"
              }
            >
              {groups.map((group) => (
                <Section key={group} group={group} beat={beat++} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Section({ group, beat }: { group: (typeof COLUMNS)[number][number]; beat: number }) {
  const items = SHORTCUTS.filter((shortcut) => shortcut.group === group);
  if (!items.length) return null;
  return (
    <section
      style={{ animationDelay: `${30 + beat * 80}ms` }}
      className="animate-[sheet-section-in_280ms_var(--ease-enter)_both] border-t border-foreground/7 py-2.5 first:border-t-0 first:pt-1 last:pb-1"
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
            {/* The leader: round dots at a 5px period — border-dotted draws
                browser squares — sat just under the label's baseline, like a
                rule the words were written on. */}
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
