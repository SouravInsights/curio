/**
 * Build the web app with a fresh build id.
 *
 * The id goes two places: inlined into the client bundle as
 * `NEXT_PUBLIC_BUILD_ID`, and written to `public/version.json`. On resume the
 * running app compares the two; a mismatch is a new deploy, and that is how an
 * installed app offers its Reload button. Without this, a phone sits on an old
 * build with no way to notice.
 *
 * The Dockerfile used to do this with a shell one-liner. Vercel does not run the
 * Dockerfile, so the id has to be made here, at the one point both hosts share:
 * the build.
 */
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

// A commit id is the same on every machine, so a redeploy of the same commit is
// not a new build. The fallback covers a local `next build`.
const buildId =
  process.env.NEXT_PUBLIC_BUILD_ID ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  String(Date.now());

writeFileSync(join(webRoot, "public", "version.json"), JSON.stringify({ buildId }));

const result = spawnSync("next", ["build"], {
  cwd: webRoot,
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_BUILD_ID: buildId },
});

process.exit(result.status ?? 1);
