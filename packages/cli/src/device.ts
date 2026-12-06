import { spawn } from "node:child_process";
import { authOrigin } from "./config";
import { c, fail, spinner, success } from "./ui";

/**
 * `curio login` — the device flow.
 *
 * The CLI shows a short code, the reader approves it in the browser, and the CLI
 * polls until a session token comes back. Nothing is copied around, which is why
 * this beats an API key. RFC 8628.
 */

const CLIENT_ID = "curio-cli";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

interface CodeResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete?: string;
  expires_in: number;
  interval: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Open a URL in the browser, best effort. A failure is not fatal. */
function openBrowser(url: string): void {
  const command =
    process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  try {
    spawn(command, [url], { stdio: "ignore", detached: true, shell: process.platform === "win32" })
      .on("error", () => {})
      .unref();
  } catch {
    // The reader has the URL printed above; opening is a convenience.
  }
}

/** Run the flow and return the session token, or exit with a reason. */
export async function deviceLogin(): Promise<{ token: string }> {
  const base = authOrigin();
  const start = await fetch(`${base}/api/auth/device/code`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID }),
  }).catch(() => null);

  if (!start?.ok) {
    fail(`Could not reach ${base} to start the login.`);
  }
  const code = (await start.json()) as CodeResponse;

  console.log();
  console.log(`  Open ${c.cyan(code.verification_uri)} and enter the code:`);
  console.log();
  console.log(`      ${c.bold(code.user_code)}`);
  console.log();
  openBrowser(code.verification_uri_complete ?? code.verification_uri);

  const spin = spinner("waiting for approval");
  let interval = Math.max(code.interval ?? 5, 1);
  const deadline = Date.now() + code.expires_in * 1000;

  for (;;) {
    await sleep(interval * 1000);
    if (Date.now() > deadline) {
      spin.stop();
      fail("The code expired. Run `curio login` again.");
    }
    const response = await fetch(`${base}/api/auth/device/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ grant_type: DEVICE_GRANT, device_code: code.device_code, client_id: CLIENT_ID }),
    }).catch(() => null);

    if (!response) {
      spin.stop();
      fail("Lost the connection while waiting. Run `curio login` again.");
    }

    const body = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (response.ok && body.access_token) {
      spin.stop();
      return { token: body.access_token };
    }
    if (body.error === "authorization_pending") continue;
    if (body.error === "slow_down") {
      interval += 5;
      continue;
    }
    spin.stop();
    fail(body.error_description ?? body.error ?? "Login failed.");
  }
}

/** Print the success line. Kept next to the flow it belongs to. */
export function deviceLoginSuccess(email: string): void {
  success(`signed in as ${c.bold(email)}`);
}
