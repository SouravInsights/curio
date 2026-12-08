/**
 * The model + tracing seam.
 *
 * Every file that talks to a model imports from here, not from `"ai"`. The AI
 * SDK calls are wrapped once, at module load, by Neatlogs. The wrapper returns
 * the same functions with the same arguments and results, so no caller changes
 * shape; each call also records a WORKFLOW span (CHAIN for embeddings) with the
 * model, messages, tool calls and usage beneath it.
 *
 * One owner per operation: the wrapper owns the AI SDK spans. Do not put a
 * `span()` around a call it already covers. Add a `span({ kind: "WORKFLOW" })`
 * only when an entry point does meaningful work around several model calls.
 *
 * `init()` is called once by each process entry point (the API bootstrap, the
 * CLI/MCP bootstrap), never per request. `flush()` is cheap and is used after a
 * response on Cloud Run, where the CPU is throttled between requests; `shutdown`
 * runs from the process's graceful-termination hook.
 *
 * Docs: https://docs.neatlogs.com/integrations/vercel-ai
 */
import * as ai from "ai";
import { createAITelemetry, wrapAISDK } from "neatlogs/ai";

const wrapped = wrapAISDK(ai);

export const { generateText, generateObject, streamText, streamObject, embed, embedMany } =
  wrapped;

export { createAITelemetry };

export {
  stepCountIs,
  tool,
  convertToModelMessages,
  Output,
  type UIMessage,
  type LanguageModel,
} from "ai";

/** Per-invocation identity. Session ids group turns; end users attribute runs. */
export interface TraceIdentity {
  /** A conversation. Omit on a standalone job, which becomes its own session. */
  sessionId?: string;
  endUserId?: string;
  endUserMetadata?: Record<string, unknown>;
  /** The product feature that started this run, e.g. "ask". */
  sessionFeatureName?: string;
  /** The route or command, e.g. "POST /api/v1/ask". */
  sessionEntryPoint?: string;
}

/** Only true after a successful `init`, so a process without a key pays nothing. */
let tracing = false;
let initialization: Promise<void> | null = null;

/**
 * Start Neatlogs once for this process.
 *
 * The key is read here, not from `@curio/core/platform/config`: the API loads
 * `.env` files in its bootstrap, and this function is called after that. A
 * module-level read would capture an empty value before the file is loaded.
 */
export function initTraces(workflowName: string): Promise<void> {
  if (initialization) return initialization;
  const apiKey = (process.env.NEATLOGS_API_KEY ?? "").trim();
  if (!apiKey) {
    initialization = Promise.resolve();
    return initialization;
  }
  initialization = (async () => {
    try {
      // The SDK's own info lines ("shutdown complete") would land in a CLI's
      // stdout, where a script may be reading JSON. Keep warnings and errors.
      process.env.NEATLOGS_LOG_LEVEL ||= "warn";
      const { init } = await import("neatlogs");
      const endpoint = (process.env.NEATLOGS_ENDPOINT ?? "").trim();
      await init({
        apiKey,
        workflowName,
        // Cloud Run names each revision; local runs say so. This is what makes a
        // trace attributable to a release in the dashboard.
        metadata: {
          app: "curio",
          environment: process.env.NODE_ENV ?? "development",
          release: process.env.K_REVISION ?? "local",
        },
        // This repo owns the lifecycle in each entry point. The SDK's own
        // handlers would flush a second time on the same signals.
        registerShutdownHandlers: false,
        ...(endpoint ? { endpoint } : {}),
      });
      tracing = true;
    } catch (error) {
      // Tracing must never take the app down. A missing or bad key is a silent
      // no-op; the console line is the only signal.
      console.error("[neatlogs] init failed, tracing disabled", error);
    }
  })();
  return initialization;
}

/**
 * Send spans still in memory. Call this after a response on a host that may
 * freeze the CPU between requests (Cloud Run); a long-lived warm process sends
 * on its own timer.
 */
export async function flushTraces(): Promise<void> {
  if (!tracing) return;
  try {
    const { flushAll } = await import("neatlogs");
    // Bounded: a slow exporter must not hold a response open past its budget.
    await flushAll(5_000);
  } catch {
    // A failed trace must never affect the answer.
  }
}

/**
 * Bind session and end-user identity for one AI call.
 *
 * `identify` is synchronous context, so the wrapped call must run inside it.
 * The model call's root span then picks up the session and the reader; a
 * standalone plan or suggestion omits `sessionId`, so the run is its own
 * session. A no-op when tracing is off, and the import failure path never
 * re-runs `fn`.
 */
export async function withIdentity<T>(identity: TraceIdentity, fn: () => T): Promise<Awaited<T>> {
  if (!tracing) return (await fn()) as Awaited<T>;
  let identify: typeof import("neatlogs")["identify"];
  try {
    ({ identify } = await import("neatlogs"));
  } catch {
    return (await fn()) as Awaited<T>;
  }
  return (await identify(identity, fn)) as Awaited<T>;
}

/**
 * Drain and close the SDK. Called from a process's termination hook, not from a
 * request. After this a later `init` can start a new generation, so reset both
 * module flags.
 */
export async function shutdownTraces(): Promise<void> {
  if (!tracing) return;
  tracing = false;
  initialization = null;
  try {
    const { flushAll, shutdown } = await import("neatlogs");
    try {
      await flushAll(5_000);
    } finally {
      await shutdown();
    }
  } catch {
    // The process is leaving either way.
  }
}