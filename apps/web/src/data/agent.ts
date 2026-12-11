import { api } from "./api";

/**
 * Ask the agent. The endpoint streams a UIMessage response; this reads the text
 * deltas out of it, and the citations out of the tool results.
 *
 * Citations come from tool output, never from the model's prose. A document or
 * line the retrieval did not return cannot appear as a source — the same
 * structural guarantee the agent loop makes on the server.
 */
export interface AgentSource {
  documentId: number;
  title: string;
  url: string;
  startLine: number;
  endLine: number;
  /** The first words of the actual span, so the source is recognisable. */
  snippet: string;
}

/**
 * A write the agent made while answering. The transcript shows these as actions
 * under the answer, and a reading-state change carries the state it replaced so
 * the UI can offer an undo.
 */
export interface AgentAction {
  /** The tool call id, unique within the turn. Keys the undone set. */
  id: string;
  kind: "read_state" | "annotation" | "connection" | "saved";
  /** The sentence shown on the action strip. */
  label: string;
  /** Present on a read-state change: the document it moved. */
  documentId?: number;
  /** The state to restore on undo. Null when the document could not be read. */
  previousState?: string | null;
  /** The state the agent wrote. */
  readState?: string;
}

export interface AskHandlers {
  onDelta?: (text: string) => void;
  onSources?: (sources: AgentSource[]) => void;
  /** Writes the agent made, as they happen. */
  onActions?: (actions: AgentAction[]) => void;
  /** The tool calls the agent made, so the UI can show its work. */
  onSteps?: (steps: AgentStep[]) => void;
  /** What the agent is doing right now, or null once the answer starts. */
  onPhase?: (phase: string | null) => void;
  /** Abort the stream — the composer's stop button. */
  signal?: AbortSignal;
}

/**
 * One tool call in the agent's work, as the transcript shows it. Reads only:
 * a write also becomes an `AgentAction` with an undo, so it is not listed twice.
 */
export interface AgentStep {
  id: string;
  tool: string;
  label: string;
  /** What the call returned, in one phrase: "4 results", "lines 120–133". */
  detail?: string;
  status: "running" | "done" | "error";
}

/** The tools that write. They are shown as actions, not as steps. */
const WRITE_TOOLS = new Set([
  "set_read_state",
  "save_annotation",
  "connect",
  "save_document",
  "save_note",
  "save_persona",
]);

/**
 * A sentence for a failed turn. A dropped stream is the common case — a proxy
 * closed a long, quiet request — and the raw "network error" is not the
 * reader's to decode. Never blame the model key unless that is what failed.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong. Try again.";
  if (/network error|failed to fetch|load failed|networkerror/i.test(error.message)) {
    return "The connection dropped before the answer finished. Try again.";
  }
  return error.message || "Something went wrong. Try again.";
}

/** A plain-language label for the wait a tool call creates. */
function phaseForTool(tool: string | undefined, input: unknown): string {
  const query =
    input && typeof input === "object" && typeof (input as { query?: unknown }).query === "string"
      ? (input as { query: string }).query
      : null;
  const host = (() => {
    const url =
      input && typeof input === "object" && typeof (input as { url?: unknown }).url === "string"
        ? (input as { url: string }).url
        : null;
    if (!url) return null;
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  })();

  switch (tool) {
    case "search_library":
      return query ? `Searching for “${query}”…` : "Searching the library…";
    case "read_passage":
      return "Reading…";
    case "search_annotations":
      return query ? `Reading your marks on “${query}”…` : "Reading your marks…";
    case "list_library":
      return "Looking through your library…";
    case "get_document":
      return "Opening the document…";
    case "list_topics":
      return "Reading the shape of your library…";
    case "review_queue":
      return "Finding what is due…";
    case "scout_web":
      return query ? `Scouting the web for “${query}”…` : "Scouting the web…";
    case "plan_reading":
      return "Writing today's plan…";
    case "save_document":
      return host ? `Saving ${host}…` : "Saving that link…";
    case "save_note":
      return "Writing that into your library…";
    case "save_annotation":
      return "Saving your note…";
    case "connect":
      return "Drawing a connection…";
    case "set_read_state":
      return "Updating your library…";
    case "use_skill":
      return "Picking a playbook…";
    default:
      return "Working…";
  }
}

/** A tool output, normalised into the action the transcript shows. */
function actionFrom(tool: string | undefined, output: unknown, id: string): AgentAction | null {
  if (!output || typeof output !== "object") return null;
  const o = output as Record<string, unknown>;

  if (tool === "set_read_state") {
    const documentId = typeof o.documentId === "number" ? o.documentId : undefined;
    const readState = typeof o.readState === "string" ? o.readState : undefined;
    if (documentId === undefined || !readState) return null;
    const title = typeof o.title === "string" && o.title ? o.title : `Document ${documentId}`;
    return {
      id,
      kind: "read_state",
      documentId,
      readState,
      previousState: typeof o.previousState === "string" ? o.previousState : null,
      label: labelReadState(readState, title),
    };
  }

  if (tool === "save_annotation") {
    const saved = o.saved as { documentId?: number; kind?: string } | undefined;
    if (!saved || typeof saved.documentId !== "number") return null;
    return {
      id,
      kind: "annotation",
      documentId: saved.documentId,
      label: saved.kind === "note" ? "Saved a note" : "Saved a highlight",
    };
  }

  if (tool === "connect") {
    return { id, kind: "connection", label: "Drew a connection" };
  }

  if (tool === "save_document") {
    return { id, kind: "saved", label: "Saved a link" };
  }

  if (tool === "save_note") {
    return { id, kind: "saved", label: "Wrote a note into the library" };
  }

  return null;
}

/** The action strip's sentence for one reading-state change. */
function labelReadState(state: string, title: string): string {
  switch (state) {
    case "archived":
      return `Archived ${title}`;
    case "reading":
      return `Marked ${title} as reading`;
    case "read":
      return `Marked ${title} as read`;
    default:
      return `Moved ${title} back to unread`;
  }
}

/** A tool output, normalised into the one-phrase detail the activity list shows. */
function stepDetail(tool: string, output: unknown): string | undefined {
  if (!output || typeof output !== "object") return undefined;
  const o = output as Record<string, unknown>;
  const count = (value: unknown, one: string, many: string): string | undefined => {
    if (!Array.isArray(value)) return undefined;
    return `${value.length} ${value.length === 1 ? one : many}`;
  };
  switch (tool) {
    case "search_library":
      return count(o.matches, "result", "results") ?? undefined;
    case "search_annotations":
      return count(o.annotations, "mark", "marks") ?? undefined;
    case "list_library":
      return count(o.documents, "document", "documents") ?? undefined;
    case "list_topics":
      return Array.isArray(o) ? `${o.length} topics` : undefined;
    case "read_passage":
      return typeof o.startLine === "number"
        ? `lines ${o.startLine}–${typeof o.endLine === "number" ? o.endLine : o.startLine}`
        : undefined;
    case "scout_web":
      return count(o.added, "page added", "pages added") ?? undefined;
    case "plan_reading":
      return o.plan ? "written" : "nothing to plan";
    case "review_queue":
      return count(o.cards, "mark due", "marks due") ?? undefined;
    default:
      return undefined;
  }
}

/** Keep a source preview to one readable line; the text itself is a click away. */
function snippetOf(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, 160);
}

/** One persisted tool call, as the assistant message carries it. */
export interface AgentTraceEntry {
  toolCallId: string;
  toolName: string;
  input: unknown;
  output: unknown;
}

/** The trace a stored assistant message carries, or empty when it has none. */
export function traceFromParts(parts: unknown[]): AgentTraceEntry[] {
  const part = (parts as { type?: string }[]).find(
    (candidate) => candidate.type === "data-curio-trace",
  ) as { data?: { trace?: unknown } } | undefined;
  const trace = part?.data?.trace;
  return Array.isArray(trace) ? (trace as AgentTraceEntry[]) : [];
}

/** The text of a stored UIMessage part list. */
export function textOfParts(parts: unknown[]): string {
  return (parts as { type?: string; text?: string }[])
    .filter((part) => part.type === "text" && part.text)
    .map((part) => part.text)
    .join("");
}

/**
 * A stored thread's messages as transcript turns.
 *
 * Citations, the work list and the undoable writes are rebuilt from each
 * message's trace, so a turn read back from the server is the turn the reader
 * saw live. One function, used by both the co-reader and the library agent, so
 * the two cannot drift in how a reloaded conversation reads.
 */
export function turnsFromMessages(
  messages: { role: string; parts: unknown[] }[],
): { role: "user" | "assistant"; text: string; sources?: AgentSource[]; actions?: AgentAction[]; steps?: AgentStep[] }[] {
  return messages
    .map((message) => {
      const trace = traceFromParts(message.parts);
      return {
        role: message.role === "assistant" ? ("assistant" as const) : ("user" as const),
        text: textOfParts(message.parts),
        sources: trace.length ? sourcesFromTrace(trace) : undefined,
        actions: trace.length ? actionsFromTrace(trace) : undefined,
        steps: trace.length ? stepsFromTrace(trace) : undefined,
      };
    })
    .filter((turn) => turn.text);
}

/**
 * Rebuild the turn's citations, activity and writes from a persisted trace.
 * Same helpers the live stream uses, so a reloaded turn reads the same as it did
 * when it arrived.
 */
export function actionsFromTrace(trace: AgentTraceEntry[]): AgentAction[] {
  return trace
    .map((entry) => actionFrom(entry.toolName, entry.output, entry.toolCallId))
    .filter((action): action is AgentAction => action !== null);
}

export function stepsFromTrace(trace: AgentTraceEntry[]): AgentStep[] {
  return trace
    .filter((entry) => !WRITE_TOOLS.has(entry.toolName))
    .map((entry) => ({
      id: entry.toolCallId,
      tool: entry.toolName,
      label: phaseForTool(entry.toolName, entry.input).replace(/…$/, ""),
      detail: stepDetail(entry.toolName, entry.output),
      status: "done" as const,
    }));
}

export function sourcesFromTrace(trace: AgentTraceEntry[]): AgentSource[] {
  const sources = new Map<string, AgentSource>();
  for (const entry of trace) {
    for (const source of citationsFrom(entry.toolName, entry.output)) {
      sources.set(`${source.documentId}:${source.startLine}:${source.endLine}`, source);
    }
  }
  return [...sources.values()];
}

/** The citations a tool's output carries, normalized to line spans. */
function citationsFrom(tool: string | undefined, output: unknown): AgentSource[] {
  if (!output || typeof output !== "object") return [];
  const o = output as Record<string, unknown>;

  if (tool === "search_library") {
    const matches = Array.isArray(o.matches) ? o.matches : [];
    return matches.flatMap((raw) => {
      const doc = raw as {
        documentId?: number;
        title?: string;
        url?: string | null;
        passages?: { startLine?: number; endLine?: number; text?: string }[];
      };
      if (typeof doc.documentId !== "number") return [];
      return (doc.passages ?? [])
        .filter((p) => typeof p.startLine === "number" && p.startLine > 0)
        .map((p) => ({
          documentId: doc.documentId!,
          title: doc.title ?? "",
          url: doc.url ?? "",
          startLine: p.startLine!,
          endLine: p.endLine ?? p.startLine!,
          snippet: snippetOf(p.text),
        }));
    });
  }

  if (tool === "read_passage") {
    if (typeof o.documentId !== "number" || typeof o.startLine !== "number") return [];
    return [
      {
        documentId: o.documentId,
        title: typeof o.title === "string" ? o.title : "",
        url: typeof o.url === "string" ? o.url : "",
        startLine: o.startLine,
        endLine: typeof o.endLine === "number" ? o.endLine : o.startLine,
        snippet: snippetOf(o.text),
      },
    ];
  }

  if (tool === "search_annotations") {
    const annotations = Array.isArray(o.annotations) ? o.annotations : [];
    return annotations.flatMap((raw) => {
      const ann = raw as {
        documentId?: number;
        title?: string;
        url?: string | null;
        quote?: string;
        startLine?: number | null;
        endLine?: number | null;
      };
      if (typeof ann.documentId !== "number" || typeof ann.startLine !== "number") return [];
      return [
        {
          documentId: ann.documentId,
          title: ann.title ?? "",
          url: ann.url ?? "",
          startLine: ann.startLine,
          endLine: ann.endLine ?? ann.startLine,
          snippet: snippetOf(ann.quote),
        },
      ];
    });
  }

  return [];
}

export async function ask(
  target: { threadId?: number; documentId?: number },
  question: string,
  handlers: AskHandlers = {},
): Promise<number | null> {
  const res = await api.ask.stream(
    {
      ...target,
      message: {
        id: crypto.randomUUID(),
        role: "user",
        parts: [{ type: "text", text: question }],
      },
    },
    { signal: handlers.signal },
  );

  // The server names the thread on a header, so a brand-new conversation can be
  // continued without a round trip before the first answer.
  const threadId = Number(res.headers.get("x-curio-thread")) || null;

  const reader = res.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder();
  let buffer = "";
  // A tool's name rides on its input chunk; the output chunk carries only the
  // call id. Track the pair so a result can be read as the tool that made it.
  const toolNames = new Map<string, string>();
  const sources = new Map<string, AgentSource>();
  const actions = new Map<string, AgentAction>();
  const steps = new Map<string, AgentStep>();
  const emit = () => handlers.onSources?.([...sources.values()]);
  const emitActions = () => handlers.onActions?.([...actions.values()]);
  const emitSteps = () => handlers.onSteps?.([...steps.values()]);

  // The answer only starts after the model decides to search, the tool runs and
  // the model writes its first token — ten seconds of nothing, without this.
  handlers.onPhase?.("Thinking…");

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let part: {
        type?: string;
        delta?: string;
        toolCallId?: string;
        toolName?: string;
        input?: unknown;
        output?: unknown;
        errorText?: string;
      };
      try {
        part = JSON.parse(payload);
      } catch {
        continue; // keep-alives and non-JSON frames
      }
      if (part.type === "text-delta" && part.delta) {
        handlers.onPhase?.(null);
        handlers.onDelta?.(part.delta);
      } else if (part.type === "tool-input-available" && part.toolCallId && part.toolName) {
        toolNames.set(part.toolCallId, part.toolName);
        handlers.onPhase?.(phaseForTool(part.toolName, part.input));
        if (!WRITE_TOOLS.has(part.toolName)) {
          steps.set(part.toolCallId, {
            id: part.toolCallId,
            tool: part.toolName,
            label: phaseForTool(part.toolName, part.input).replace(/…$/, ""),
            status: "running",
          });
          emitSteps();
        }
      } else if (part.type === "tool-output-error" && part.toolCallId) {
        const step = steps.get(part.toolCallId);
        if (step) {
          steps.set(part.toolCallId, {
            ...step,
            status: "error",
            detail: part.errorText?.slice(0, 80),
          });
          emitSteps();
        }
      } else if (part.type === "tool-output-available" && part.toolCallId) {
        const tool = toolNames.get(part.toolCallId);
        const step = steps.get(part.toolCallId);
        if (step && tool) {
          steps.set(part.toolCallId, {
            ...step,
            status: "done",
            detail: stepDetail(tool, part.output),
          });
          emitSteps();
        }
        for (const source of citationsFrom(tool, part.output)) {
          sources.set(`${source.documentId}:${source.startLine}:${source.endLine}`, source);
        }
        emit();
        const action = actionFrom(tool, part.output, part.toolCallId);
        if (action) {
          actions.set(part.toolCallId, action);
          emitActions();
        }
        handlers.onPhase?.("Writing…");
      }
    }
  }

  return threadId;
}
