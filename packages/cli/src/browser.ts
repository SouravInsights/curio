import { spawn } from "node:child_process";

/** Open a URL in the browser, best effort. A failure is not fatal. */
export function openBrowser(url: string): void {
  const command =
    process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  try {
    spawn(command, [url], {
      stdio: "ignore",
      detached: true,
      shell: process.platform === "win32",
    })
      .on("error", () => {})
      .unref();
  } catch {
    // The caller has the URL printed; opening is a convenience.
  }
}
