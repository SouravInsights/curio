import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFiles } from "@curio/core/platform/env";
import { initTraces, shutdownTraces } from "@curio/core/platform/observability";

/**
 * Load `.env` before the CLI's own imports read `process.env`. See
 * apps/api/src/bootstrap.ts.
 *
 * Twice, on purpose: first from where the command was run, then from where this
 * file lives. A `curio` linked onto the PATH is run from anywhere, and the
 * checkout's `.env` is next to this file, not next to the reader.
 */
loadEnvFiles();
loadEnvFiles(dirname(fileURLToPath(import.meta.url)));

/**
 * The CLI and the stdio MCP server are two processes with one lifecycle: start
 * Neatlogs once, then drain it on the way out. A short command also drains in
 * `main`'s finally; the handlers cover `--watch` and `mcp`, which never return.
 */
await initTraces("curio-cli");

let leaving = false;
async function leave(): Promise<void> {
  if (leaving) return;
  leaving = true;
  await shutdownTraces();
  process.exit(0);
}
process.once("SIGINT", () => void leave());
process.once("SIGTERM", () => void leave());
