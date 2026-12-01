"use client";

import {
  ArrowRight,
  ArrowCounterClockwise,
  Archive,
  BookOpen,
  Books,
  CaretRight,
  CheckCircle,
  CircleNotch,
  Compass,
  Copy,
  Highlighter,
  MagnifyingGlass,
  NotePencil,
  ShareNetwork,
  Sparkle,
  SunHorizon,
  Warning,
} from "@phosphor-icons/react";
import { Curio } from "@curio/ui/components/curio/mascot";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@curio/ui/components/ui/collapsible";
import { cn } from "@curio/ui/lib/utils";
import { Markdown } from "../Markdown";
import type { AgentAction, AgentSource, AgentStep } from "@/lib/api";

export interface CurioTurn {
  role: "user" | "assistant";
  text: string;
  sources?: AgentSource[];
  actions?: AgentAction[];
  steps?: AgentStep[];
}

/**
 * Sources grouped by document. A citation is a span in something the reader
 * owns — an article, a book, a note — so the unit is the document and the way
 * back in is the reader, not the open web.
 */
function groupSources(sources: AgentSource[]) {
  const groups = new Map<number, { documentId: number; title: string; spans: AgentSource[] }>();
  for (const source of sources) {
    let group = groups.get(source.documentId);
    if (!group) {
      group = { documentId: source.documentId, title: source.title, spans: [] };
      groups.set(source.documentId, group);
    }
    group.spans.push(source);
  }
  return [...groups.values()];
}

/**
 * The transcript. Citations are read from tool output, never from the model's
 * prose, so a document or line retrieval did not return has nowhere to appear.
 */
export function CurioTranscript({
  turns,
  streaming,
  liveSources,
  liveActions,
  liveSteps,
  undone,
  onUndo,
  phase,
  error,
  busy,
  onRetry,
  onOpenSource,
}: {
  turns: CurioTurn[];
  /** The answer being streamed right now, not yet a turn. */
  streaming: string;
  liveSources: AgentSource[];
  liveActions: AgentAction[];
  liveSteps: AgentStep[];
  /** Tool call ids whose action has already been undone. */
  undone: Set<string>;
  onUndo: (action: AgentAction) => void;
  phase: string | null;
  error: string;
  busy: boolean;
  onRetry?: () => void;
  onOpenSource: (source: AgentSource) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      {turns.map((turn, index) =>
        turn.role === "user" ? (
          <p
            key={index}
            className="ml-auto max-w-[85%] rounded-[var(--radius-card)] bg-foreground/[0.05] px-3.5 py-2 type-body text-foreground"
          >
            {turn.text}
          </p>
        ) : (
          <AssistantTurn
            key={index}
            text={turn.text}
            sources={turn.sources ?? []}
            actions={turn.actions ?? []}
            steps={turn.steps ?? []}
            undone={undone}
            onUndo={onUndo}
            onOpenSource={onOpenSource}
          />
        ),
      )}

      {streaming || liveSteps.length ? (
        <AssistantTurn
          text={streaming}
          sources={liveSources}
          actions={liveActions}
          steps={liveSteps}
          undone={undone}
          onUndo={onUndo}
          onOpenSource={onOpenSource}
          live
        />
      ) : null}

      {busy && !streaming ? (
        <div className="flex items-center gap-2 text-faint-foreground">
          <Curio size={20} busy />
          <span className="type-caption">{phase ?? "Thinking…"}</span>
        </div>
      ) : null}

      {error ? (
        <p className="flex flex-wrap items-center gap-2 type-caption text-destructive">
          {error}
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-[var(--radius-control)] border border-destructive/40 px-2 py-0.5 font-medium transition-colors hover:bg-destructive/10"
            >
              Try again
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

function AssistantTurn({
  text,
  sources,
  actions,
  steps,
  undone,
  onUndo,
  onOpenSource,
  live = false,
}: {
  text: string;
  sources: AgentSource[];
  actions: AgentAction[];
  steps: AgentStep[];
  undone: Set<string>;
  onUndo: (action: AgentAction) => void;
  onOpenSource: (source: AgentSource) => void;
  live?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {steps.length ? <AgentActivity steps={steps} live={live} /> : null}

      {text ? (
        <div className="answer-prose prose prose-neutral max-w-none dark:prose-invert">
          <Markdown anchors={false}>{text}</Markdown>
        </div>
      ) : null}

      {actions.length ? (
        <AgentActionStrip actions={actions} undone={undone} onUndo={onUndo} />
      ) : null}

      {text && sources.length ? (
        <div>
          <h3 className="type-label mb-2.5">Sources</h3>
          <ul className="flex flex-col gap-3">
            {groupSources(sources).map((group) => (
              <li key={group.documentId} className="flex flex-col gap-1.5">
                <span className="type-caption truncate text-foreground">
                  {group.title || `Document ${group.documentId}`}
                </span>
                <div className="flex flex-col gap-1.5">
                  {group.spans.map((span) => (
                    <button
                      key={`${span.documentId}:${span.startLine}:${span.endLine}`}
                      type="button"
                      onClick={() => onOpenSource(span)}
                      className="group flex items-start gap-3 rounded-[var(--radius-card)] border border-border px-3 py-2.5 text-left transition-colors hover:bg-foreground/[0.03]"
                    >
                      <span className="mt-0.5 flex-none text-[11px] tabular-nums text-faint-foreground">
                        {span.startLine > 0 ? `${span.startLine}–${span.endLine}` : "all"}
                      </span>
                      <span className="min-w-0 flex-1">
                        {span.snippet ? (
                          <span className="type-caption line-clamp-2 text-muted-foreground transition-colors group-hover:text-foreground">
                            {span.snippet}
                          </span>
                        ) : (
                          <span className="type-caption text-muted-foreground">
                            Open this passage
                          </span>
                        )}
                      </span>
                      <ArrowRight className="mt-0.5 h-3.5 w-3.5 flex-none text-faint-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {text && !live ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(text).catch(() => undefined)}
            className="flex items-center gap-1.5 rounded-[var(--radius-control)] px-2 py-1 type-caption text-faint-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * What the agent did, as a list.
 *
 * Open while the agent works, so a search or a read is visible the moment it
 * happens; collapsed to one line once the answer is done, so a finished turn
 * does not push the answer down. The reader opens it when they want to check
 * the work, not by default.
 */
export function AgentActivity({ steps, live }: { steps: AgentStep[]; live?: boolean }) {
  const running = steps.some((step) => step.status === "running");
  return (
    <Collapsible defaultOpen={Boolean(live) && running} className="flex flex-col">
      <CollapsibleTrigger className="group flex w-fit items-center gap-1.5 rounded-[var(--radius-row)] py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30">
        <CaretRight className="h-3 w-3 flex-none text-faint-foreground transition-transform group-data-[state=open]:rotate-90" />
        <span className="type-caption text-muted-foreground">
          {running
            ? "Working…"
            : `Worked through ${steps.length} step${steps.length === 1 ? "" : "s"}`}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="mt-2 flex flex-col gap-2 border-l border-border pl-3">
          {steps.map((step) => (
            <li key={step.id} className="flex items-center gap-2">
              <span className="flex-none text-faint-foreground">{stepIcon(step.tool)}</span>
              <span className="min-w-0 flex-1 truncate type-caption text-muted-foreground">
                {step.label}
              </span>
              {step.detail ? (
                <span className="flex-none type-meta tabular-nums text-faint-foreground">
                  {step.detail}
                </span>
              ) : null}
              {step.status === "running" ? (
                <CircleNotch className="h-3 w-3 flex-none animate-spin text-faint-foreground" />
              ) : step.status === "error" ? (
                <Warning className="h-3 w-3 flex-none text-destructive" />
              ) : (
                <CheckCircle className="h-3 w-3 flex-none text-green-600/70 dark:text-green-500/70" />
              )}
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** The glyph for one kind of work, so the list scans by shape. */
function stepIcon(tool: string) {
  const className = "h-3.5 w-3.5";
  switch (tool) {
    case "search_library":
    case "search_annotations":
      return <MagnifyingGlass className={className} />;
    case "read_passage":
      return <BookOpen className={className} />;
    case "list_library":
    case "list_topics":
    case "get_document":
      return <Books className={className} />;
    case "scout_web":
      return <Compass className={className} />;
    case "plan_reading":
      return <SunHorizon className={className} />;
    case "review_queue":
      return <Highlighter className={className} />;
    case "set_read_state":
      return <Archive className={className} />;
    case "connect":
      return <ShareNetwork className={className} />;
    case "save_note":
    case "save_annotation":
      return <NotePencil className={className} />;
    default:
      return <Sparkle className={className} />;
  }
}

/**
 * What the agent changed, under the answer. A reading-state change is the one
 * action with a way back: the row carries the state it replaced, so Undo puts
 * the library back the way it was. Every other write is shown, not reversed.
 */
export function AgentActionStrip({
  actions,
  undone,
  onUndo,
}: {
  actions: AgentAction[];
  undone: Set<string>;
  onUndo: (action: AgentAction) => void;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-border/70 bg-foreground/[0.02] px-3 py-2">
      {actions.map((action) => {
        const isUndone = undone.has(action.id);
        const reversible = action.kind === "read_state" && action.documentId !== undefined;
        return (
          <div key={action.id} className="flex items-center gap-2">
            <span
              className={cn(
                "min-w-0 flex-1 truncate type-caption",
                isUndone ? "text-faint-foreground line-through" : "text-muted-foreground",
              )}
            >
              {action.label}
            </span>
            {reversible && !isUndone ? (
              <button
                type="button"
                onClick={() => onUndo(action)}
                className="flex flex-none items-center gap-1 rounded-[var(--radius-control)] px-1.5 py-0.5 type-caption text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <ArrowCounterClockwise className="h-3 w-3" />
                Undo
              </button>
            ) : null}
            {isUndone ? (
              <span className="flex-none type-caption text-faint-foreground">Undone</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The whole conversation as markdown, for pasting into a note. */
export function transcriptAsMarkdown(turns: CurioTurn[]): string {
  return turns
    .map((turn) => {
      const heading = turn.role === "user" ? "**You**" : "**Curio**";
      const sources = turn.sources?.length
        ? `\n\nSources:\n${turn.sources
            .map((s) => `- ${s.title || `Document ${s.documentId}`} (lines ${s.startLine}–${s.endLine})`)
            .join("\n")}`
        : "";
      const actions = turn.actions?.length
        ? `\n\nActions:\n${turn.actions.map((a) => `- ${a.label}`).join("\n")}`
        : "";
      return `${heading}\n\n${turn.text}${sources}${actions}`;
    })
    .join("\n\n---\n\n");
}
