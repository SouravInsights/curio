import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFiles } from "@curio/core/platform/env";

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
