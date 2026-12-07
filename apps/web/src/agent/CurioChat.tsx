"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, DotsThree, Plus } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Curio } from "@curio/ui/components/curio/mascot";
import { Popover, PopoverContent, PopoverTrigger } from "@curio/ui/components/ui/popover";
import {
  actionsFromTrace,
  ask,
  describeError,
  sourcesFromTrace,
  stepsFromTrace,
  traceFromParts,
  type AgentAction,
  type AgentSource,
  type AgentStep,
} from "@/lib/api";
import { patchItem } from "@/lib/local/items";
import { dismissUndo, recordUndo } from "@/reader/undo";
import { useLocal } from "@/lib/local/provider";
import { useSuggestions, useThreadById } from "@/lib/queries";
import { CurioComposer } from "./CurioComposer";
import { CurioActions } from "./CurioActions";
import { ConversationScroll } from "./ConversationScroll";
import { CurioTranscript, transcriptAsMarkdown, type CurioTurn } from "./CurioConversation";
import { SuggestionRows } from "./SuggestionRows";

/**
 * The library-wide agent, as a panel inside the app.
 *
 * The rail's co-reader is the same agent beside one document; this is the agent
 * over everything. It fills the column it is given — the shell owns the frame,
 * the header and the destination, so this owns only the conversation.
 *
 * Empty, the composer sits centred and last, under the ways in; once there is an
 * answer to read, the transcript takes every remaining pixel and the composer
 * docks. Conversations are persisted per reader, so closing the app does not
 * lose the thread.
 */
export function CurioChat({
  threadId,
  onNew,
  onThreadCreated,
  onOpenSource,
  pendingPrompt,
  onPendingConsumed,
}: {
  threadId: number | null;
  /** Start over: clear the conversation. */
  onNew: () => void;
  /** The first turn named the thread — remember it. */
  onThreadCreated: (id: number) => void;
  /** Open a cited span in the reader. */
  onOpenSource: (source: AgentSource) => void;
  /** A capability picked elsewhere (the palette): run it once, then clear. */
  pendingPrompt?: string | null;
  onPendingConsumed?: () => void;
}) {
  const suggestions = useSuggestions();
  const { db, sync } = useLocal();
  const client = useQueryClient();

  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<CurioTurn[]>([]);
  const [streaming, setStreaming] = useState("");
  const [sources, setSources] = useState<AgentSource[]>([]);
  const [liveActions, setLiveActions] = useState<AgentAction[]>([]);
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [undone, setUndone] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const seededFor = useRef<number | null>(null);
  /** The last pending prompt this instance consumed, so a re-render cannot repeat it. */
  const consumedPrompt = useRef<string | null>(null);

  const thread = useThreadById(threadId);

  // A new conversation starts blank. An existing one is seeded from its stored
  // turns once — live turns are appended locally, so the fetch cannot duplicate
  // them.
  useEffect(() => {
    if (threadId == null) {
      seededFor.current = null;
      setTurns([]);
      return;
    }
    if (thread.data === undefined || seededFor.current === threadId) return;
    seededFor.current = threadId;
    setTurns(
      thread.data.messages
        .map((message) => {
          const parts = message.parts as { type?: string; text?: string }[];
          const text = parts
            .filter((part) => part.type === "text" && part.text)
            .map((part) => part.text)
            .join("");
          const trace = traceFromParts(message.parts);
          return {
            role: message.role,
            text,
            sources: trace.length ? sourcesFromTrace(trace) : undefined,
            actions: trace.length ? actionsFromTrace(trace) : undefined,
            steps: trace.length ? stepsFromTrace(trace) : undefined,
          };
        })
        .filter((turn) => turn.text),
    );
  }, [threadId, thread.data]);

  async function send(text?: string) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setBusy(true);
    setError("");
    setStreaming("");
    setSources([]);
    setLiveActions([]);
    setLiveSteps([]);
    setInput("");
    setTurns((prev) => [...prev, { role: "user", text: q }]);

    const abort = new AbortController();
    controller.current = abort;
    let answer = "";
    let found: AgentSource[] = [];
    let wrote: AgentAction[] = [];
    let worked: AgentStep[] = [];

    try {
      const id = await ask(threadId ? { threadId } : {}, q, {
        signal: abort.signal,
        onDelta: (delta) => {
          answer += delta;
          setStreaming(answer);
        },
        onSources: (next) => {
          found = next;
          setSources(next);
        },
        onActions: (next) => {
          wrote = next;
          setLiveActions(next);
          // A reading-state change landed on the server; pull it into the local
          // library so the list and the reader agree without a manual refresh.
          if (next.some((action) => action.kind === "read_state")) void sync?.run();
        },
        onSteps: (next) => {
          worked = next;
          setLiveSteps(next);
        },
        onPhase: setPhase,
      });
      if (id && id !== threadId) {
        seededFor.current = id;
        onThreadCreated(id);
      }
      setTurns((prev) => [
        ...prev,
        { role: "assistant", text: answer, sources: found, actions: wrote, steps: worked },
      ]);
      // Log every reversible write the agent made, once the turn is done, so the
      // header's History popover and ⌘Z cover it beside the inline strip.
      if (db) {
        for (const action of wrote) {
          if (
            action.kind === "read_state" &&
            action.documentId !== undefined &&
            typeof action.previousState === "string"
          ) {
            void recordUndo(db, {
              label: action.label,
              documentId: action.documentId,
              readState: action.previousState,
            });
          }
        }
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(describeError(e));
      }
    } finally {
      setStreaming("");
      setSources([]);
      setLiveActions([]);
      setLiveSteps([]);
      setPhase(null);
      setBusy(false);
      controller.current = null;
    }
  }

  /**
   * Put a reading-state change back. The action carries the state the agent
   * replaced, so undo is the same local write the reader would make by hand:
   * the local row updates first and the patch queues behind it.
   */
  function undoAction(action: AgentAction) {
    if (action.kind !== "read_state" || action.documentId === undefined) return;
    if (!db || !sync) return;
    void patchItem(db, sync, action.documentId, { readState: action.previousState ?? "unread" });
    // The global ledger logged this write; drop its entry so History does not
    // offer to undo it twice.
    if (action.previousState) {
      void dismissUndo(db, { documentId: action.documentId, readState: action.previousState });
    }
    setUndone((prev) => new Set(prev).add(action.id));
    // The plan and its suggestions were written from the old state.
    void client.invalidateQueries({ queryKey: ["plan"] });
  }

  function stop() {
    controller.current?.abort();
  }

  // A capability chosen in the palette arrives here after the Ask view opens.
  // Run it once and tell the shell it has been spent, so a re-render or a
  // remount cannot ask the same question twice.
  useEffect(() => {
    if (!pendingPrompt || consumedPrompt.current === pendingPrompt) return;
    consumedPrompt.current = pendingPrompt;
    void send(pendingPrompt);
    onPendingConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const started = turns.length > 0 || busy;
  const chips = suggestions.data ?? [];

  const actions = (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Conversation actions"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <DotsThree className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" sideOffset={8} collisionPadding={12} className="w-56 p-1">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center gap-2 rounded-[var(--radius-row)] px-3 py-2 text-left type-caption text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" />
          New conversation
        </button>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(transcriptAsMarkdown(turns)).catch(() => undefined)
          }
          className="flex w-full items-center gap-2 rounded-[var(--radius-row)] px-3 py-2 text-left type-caption text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
        >
          <Copy className="h-3.5 w-3.5" />
          Copy transcript
        </button>
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="flex h-full w-full flex-col">
      {started ? (
        <>
          <ConversationScroll contentClassName="mx-auto w-full max-w-3xl px-4 py-6">
            <CurioTranscript
              turns={turns}
              streaming={streaming}
              liveSources={sources}
              liveActions={liveActions}
              liveSteps={liveSteps}
              undone={undone}
              onUndo={undoAction}
              phase={phase}
              error={error}
              busy={busy}
              onOpenSource={onOpenSource}
              onRetry={() => {
                const last = [...turns].reverse().find((turn) => turn.role === "user");
                if (last) void send(last.text);
              }}
            />
          </ConversationScroll>
          <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-3 pt-2">
            {/* The same capabilities as the empty page, as a compact row, so a
                job stays one click away once the conversation has started. */}
            <CurioActions variant="row" onPick={send} disabled={busy} />
            <CurioComposer
              leading={!busy ? actions : undefined}
              value={input}
              onChange={setInput}
              onSubmit={send}
              onStop={stop}
              busy={busy}
            />
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto">
          {/* The centring lives on this inner box, not the scroller. On a short
              pane the empty state is taller than the space it has; `justify-center`
              on the scroller would push the mascot off the top edge, out of
              reach. `min-h-full` lets this box grow to its content, so it stays
              centred when it fits and scrolls from the top when it does not.
              The scroller spans the whole pane and this box is the one capped at
              `max-w-3xl`, so the scrollbar rides the pane's edge instead of
              standing next to the content. */}
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-7 px-4 py-6">
            <div className="flex flex-col items-center gap-3 py-3 text-center">
              <Curio size={96} />
              <div className="flex flex-col gap-1">
                <p className="type-heading">Ask Curio</p>
                <p className="type-caption text-faint-foreground">
                  Answers come from what you have read, with the lines they came from.
                </p>
              </div>
            </div>

            {/* The fixed doors first, so every capability is discoverable; the
                library's own questions below are the fast path once you know what
                to ask. */}
            <CurioActions onPick={send} disabled={busy} />

            <div className="flex flex-col gap-3">
              {chips.length ? (
                <>
                  <h2 className="type-label text-center text-faint-foreground">Or ask about your library</h2>
                  <SuggestionRows suggestions={chips} onPick={send} disabled={busy} />
                </>
              ) : null}
              <p className="text-center text-xs leading-relaxed text-muted-foreground">
                Your other agents can read the same library. Point an MCP client at it, or call the API.
              </p>
            </div>

            <div className="mt-2">
              <CurioComposer
                leading={!busy ? actions : undefined}
                value={input}
                onChange={setInput}
                onSubmit={send}
                onStop={stop}
                busy={busy}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
