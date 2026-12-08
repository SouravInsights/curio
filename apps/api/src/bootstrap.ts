import { loadEnvFiles } from "@curio/core/platform/env";
import { initTraces } from "@curio/core/platform/observability";

/**
 * Load `.env` / `.env.local` before anything reads `process.env`.
 *
 * This is a module rather than a call in `server.ts` for an ordering reason:
 * ESM evaluates every import before the importing module's own body, so a
 * `loadEnvFiles()` sitting under the imports runs *after* `@curio/core/platform/config`
 * has already read the environment. Importing this first makes the order right.
 */
loadEnvFiles();

/**
 * Neatlogs starts once, here, before the app's modules load. The await matters:
 * `server.ts` imports this module before `./app`, and a top-level await holds
 * the rest of the graph until the tracer exists. A keyless process resolves at
 * once, so local work and CI need no account.
 */
await initTraces("curio-api");
