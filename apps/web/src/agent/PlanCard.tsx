"use client";

import {
  ArrowsClockwise,
  BookOpen,
  Clock,
  Highlighter,
  TextAlignLeft,
} from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { Curio } from "@curio/ui/components/curio/mascot";
import type { ReadingPlan, ReadingPlanRead, ReadingPlanRemember } from "@curio/api-client";
import type { AgentSource } from "@/data/agent";

/**
 * The plan: the agent's note, then what it is asking of you.
 *
 * The note is the voice, so it stands on its own above the entries, in the
 * reading serif, at a measure narrow enough to read.
 *
 * Each entry is a rail and a body. The rail carries an icon and the word, so the
 * two kinds of thing are told apart before the words are read, and every entry
 * starts on the same vertical line. The body is the title, the reason, and a
 * footer of facts.
 *
 * The facts are icons, not a dot-joined string. `83% in · 9 min · line 62` is
 * four things wearing one sentence's clothes: it cannot be scanned, and the
 * separators carry the same weight as the content. A clock, a progress bar and
 * the line number say the same in a glance.
 *
 * The restraint is the point: a reader facing forty unread items closes the app,
 * a reader facing one closes the item.
 */
export function PlanCard({
  plan,
  at,
  onOpen,
  onRefresh,
  refreshing,
}: {
  plan: ReadingPlan;
  at: string | null;
  onOpen: (source: AgentSource) => void;
  onRefresh: () => void;
  refreshing?: boolean;
}) {
  return (
    <section className="flex flex-col">
      <header className="flex items-center gap-2.5">
        <span className="flex-none text-green-600 dark:text-green-500">
          <Curio size={26} />
        </span>
        <h2 className="type-heading min-w-0 flex-1">Today</h2>
        {at ? <span className="type-meta flex-none text-muted-foreground">{date(at)}</span> : null}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Write a new plan"
          disabled={refreshing}
          onClick={onRefresh}
          className="flex-none text-muted-foreground hover:text-foreground"
        >
          <ArrowsClockwise className={refreshing ? "animate-spin" : undefined} />
        </Button>
      </header>

      <p className="type-note mt-7 max-w-[33rem]">{plan.message}</p>

      <div className="mt-10 flex flex-col">
        {plan.read ? <ReadEntry read={plan.read} onOpen={onOpen} /> : null}
        {plan.remember ? <RememberEntry remember={plan.remember} onOpen={onOpen} /> : null}
      </div>
    </section>
  );
}

/** The one to read, and the line the tap lands on. */
function ReadEntry({
  read,
  onOpen,
}: {
  read: ReadingPlanRead;
  onOpen: (source: AgentSource) => void;
}) {
  return (
    <Entry
      icon={<BookOpen className="h-3.5 w-3.5" />}
      label="Read"
      onOpen={() =>
        onOpen({
          documentId: read.documentId,
          title: read.title,
          url: read.url ?? "",
          startLine: read.startLine ?? 1,
          endLine: read.startLine ?? 1,
          snippet: "",
        })
      }
    >
      <span className="type-heading">{read.title}</span>
      <span className="type-caption mt-1.5">{read.why}</span>
      <Meta>
        {read.minutes ? (
          <Fact icon={<Clock className="h-3 w-3" />}>{read.minutes} min</Fact>
        ) : (
          <Fact icon={<BookOpen className="h-3 w-3" />}>{read.kind}</Fact>
        )}
        {read.startLine ? (
          <Fact icon={<TextAlignLeft className="h-3 w-3" />}>{read.startLine}</Fact>
        ) : null}
        {read.progress ? <Progress value={read.progress} /> : null}
      </Meta>
    </Entry>
  );
}

/**
 * The one to remember. The reader's own line, so it is set in the reading voice
 * behind a rule, the same way a quote is set everywhere else in the app.
 */
function RememberEntry({
  remember,
  onOpen,
}: {
  remember: ReadingPlanRemember;
  onOpen: (source: AgentSource) => void;
}) {
  return (
    <Entry
      icon={<Highlighter className="h-3.5 w-3.5" />}
      label="Remember"
      onOpen={() =>
        onOpen({
          documentId: remember.documentId,
          title: remember.title,
          url: "",
          startLine: remember.startLine ?? 1,
          endLine: remember.endLine ?? remember.startLine ?? 1,
          snippet: remember.quote,
        })
      }
    >
      <span className="type-note block border-l-2 border-border pl-3.5">{remember.quote}</span>
      <span className="type-caption mt-2 block">{remember.why}</span>
      <Meta>
        {remember.startLine ? (
          <Fact icon={<TextAlignLeft className="h-3 w-3" />}>{remember.startLine}</Fact>
        ) : null}
        <Fact icon={<BookOpen className="h-3 w-3" />}>{remember.title}</Fact>
      </Meta>
    </Entry>
  );
}

/**
 * One entry: a rail and a body, the whole row the target. A title you have to
 * aim at is a title you miss on a phone.
 *
 * Everything here is `muted-foreground` or stronger. `faint-foreground` reads at
 * 2.7:1 on these surfaces, which is not text, it is a rumour.
 */
function Entry({
  icon,
  label,
  onOpen,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group grid gap-y-3 border-t border-border py-6 text-left hover:bg-foreground/[0.03] md:grid-cols-[92px_minmax(0,1fr)] md:gap-x-8 md:gap-y-0"
    >
      <span className="flex items-center gap-1.5 self-start text-muted-foreground md:pt-0.5">
        <span className="flex-none">{icon}</span>
        <span className="type-label">{label}</span>
      </span>
      <span className="flex min-w-0 max-w-[38rem] flex-col">{children}</span>
    </button>
  );
}

/** The facts, as icons. Wraps rather than truncates: none of them is optional. */
function Meta({ children }: { children: React.ReactNode }) {
  return <span className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">{children}</span>;
}

/** One fact: a glyph and its value, at the same weight as the other facts. */
function Fact({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 type-meta text-muted-foreground">
      <span className="flex-none">{icon}</span>
      <span className="min-w-0 truncate tabular-nums">{children}</span>
    </span>
  );
}

/**
 * How far in. The same 2px bar the library rows use, so "nearly finished" reads
 * the same here as it does in the list.
 */
function Progress({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="h-[2px] w-14 flex-none overflow-hidden rounded-full bg-foreground/[0.12]"
      >
        <span
          className="block h-full rounded-full bg-green-600/70 dark:bg-green-500/70"
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      </span>
      <span className="type-meta tabular-nums text-muted-foreground">{value}% in</span>
    </span>
  );
}

/** The day, spelled out: "29 November". A briefing is a date, not a timestamp. */
function date(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}
