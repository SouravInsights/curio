// First, so the environment is loaded before any module reads it.
import "./bootstrap";
import closeWithGrace from "close-with-grace";
import { shutdownTraces } from "@curio/core/platform/observability";
import { buildApp } from "./app";

/**
 * The API process. It is a plain Node/Bun HTTP server: it listens on `PORT`,
 * reads its environment, and shuts down gracefully. Cloud Run (or any container
 * host) owns the lifecycle; the process knows nothing about it.
 */
const app = await buildApp();

// Stop accepting work, let in-flight requests finish, then exit. `delay` is the
// hard ceiling before the process is killed anyway. The trace buffer is drained
// on the way out; Cloud Run throttles CPU once the last request closes, so a
// span still waiting would be lost.
closeWithGrace({ delay: 10_000, logger: false }, async ({ err }) => {
  if (err) app.log.error({ err }, "server closing after an error");
  await app.close();
  await shutdownTraces();
});

try {
  await app.listen({ host: app.config.API_HOST, port: app.config.PORT });
} catch (error) {
  app.log.error({ err: error }, "server failed to start");
  process.exit(1);
}
