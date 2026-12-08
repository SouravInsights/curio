import {
  convertToModelMessages,
  createAITelemetry,
  generateText,
  stepCountIs,
  streamText,
  flushTraces,
  type UIMessage,
} from "@curio/core/platform/observability";
import { chatModel, chatProviderOptions } from "@curio/core/adapters/model";
import { curioTools, MAX_STEPS } from "./tools";
import { SYSTEM_PROMPT, withProfile } from "./prompt";
import { getProfile } from "@curio/core/account/persona";
import type { Scope } from "@curio/core/account/scope";

/**
 * The agent loop. `streamText` runs it: it calls a tool, feeds the result back,
 * and repeats until the model stops calling tools or the cap hits.
 *
 * The tool output is the citation list. The UI renders citations from that
 * output — never by scanning the model's prose for links — so the model cannot
 * surface a document or span that retrieval did not return.
 */

export interface AgentHooks {
  /** The finished answer and its token cost, so a caller can persist the turn. */
  onFinish?: (text: string, totalTokens: number, trace: AgentTraceStep[]) => void | Promise<void>;
}

/**
 * One tool call, in the order the model made it, with its input and output.
 *
 * The assistant message is stored with this trace beside its text. It is not
 * sent back to the model — `convertToModelMessages` ignores data parts — it is
 * what lets the transcript rebuild the citations, the activity list and the
 * undo buttons after a reload.
 */
export interface AgentTraceStep {
  toolCallId: string;
  toolName: string;
  input: unknown;
  output: unknown;
}

/** Map every tool call to its result, across all steps, in call order. */
function traceOf(event: unknown): AgentTraceStep[] {
  const steps = (event as { steps?: unknown[] }).steps;
  if (!Array.isArray(steps)) return [];
  const outputs = new Map<string, unknown>();
  for (const raw of steps) {
    const results = (raw as { toolResults?: unknown[] }).toolResults;
    if (!Array.isArray(results)) continue;
    for (const result of results) {
      const r = result as { toolCallId?: string; output?: unknown };
      if (r.toolCallId) outputs.set(r.toolCallId, r.output);
    }
  }
  const trace: AgentTraceStep[] = [];
  for (const raw of steps) {
    const calls = (raw as { toolCalls?: unknown[] }).toolCalls;
    if (!Array.isArray(calls)) continue;
    for (const call of calls) {
      const c = call as { toolCallId?: string; toolName?: string; input?: unknown };
      if (!c.toolCallId || !c.toolName) continue;
      trace.push({
        toolCallId: c.toolCallId,
        toolName: c.toolName,
        input: c.input,
        output: outputs.get(c.toolCallId),
      });
    }
  }
  return trace;
}

/**
 * One question, one answer, no streaming — the CLI and tests. Same model, same
 * tools, same prompt as the app, so what a script sees is what a reader sees.
 */
export async function askOnce(query: string, scope: Scope): Promise<string> {
  const { text } = await generateText({
    model: chatModel(),
    telemetry: createAITelemetry({ functionId: "curio.agent.once" }),
    providerOptions: chatProviderOptions,
    instructions: withProfile(SYSTEM_PROMPT, await getProfile(scope)),
    prompt: query,
    tools: curioTools(scope),
    stopWhen: stepCountIs(MAX_STEPS),
  });
  return text;
}

export async function runAgent(
  messages: UIMessage[],
  scope: Scope,
  hooks: AgentHooks = {},
  context?: string,
) {
  const instructions = [withProfile(SYSTEM_PROMPT, await getProfile(scope)), context]
    .filter(Boolean)
    .join("\n\n");
  return streamText({
    model: chatModel(),
    telemetry: createAITelemetry({ functionId: "curio.agent.ask" }),
    providerOptions: chatProviderOptions,
    // The AI SDK's tracing drops a prompt passed as `system`. As `instructions`
    // it appears in the trace.
    instructions,
    messages: await convertToModelMessages(messages),
    tools: curioTools(scope),
    stopWhen: stepCountIs(MAX_STEPS),
    onFinish: async (event) => {
      const finished = event as {
        text?: string;
        totalUsage?: { totalTokens?: number };
        usage?: { totalTokens?: number };
      };
      const total = finished.totalUsage?.totalTokens ?? finished.usage?.totalTokens ?? 0;
      await hooks.onFinish?.(finished.text ?? "", total, traceOf(event));
      // Never hold the answer open for the exporter. The SDK batches on its own
      // timer and the process drains on shutdown; this only starts the send.
      void flushTraces();
    },
  });
}
