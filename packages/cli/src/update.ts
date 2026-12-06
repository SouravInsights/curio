import { readConfig, writeConfig } from "./config";
import { c } from "./ui";
import pkg from "../package.json";

/**
 * A one-line notice when a newer version exists.
 *
 * Checked at most once a day, cached in the config, and bounded to two seconds,
 * so a slow or offline registry never delays a command. `CURIO_NO_UPDATE_CHECK`
 * turns it off, which CI should set.
 */

const REGISTRY = "https://registry.npmjs.org/@curioapp%2Fcli/latest";
const DAY = 24 * 60 * 60 * 1000;

export async function checkForUpdate(): Promise<void> {
  if (process.env.CURIO_NO_UPDATE_CHECK) return;
  try {
    const config = readConfig();
    const now = Date.now();
    if (config.updateCheckedAt && now - config.updateCheckedAt < DAY) {
      notify(config.latestVersion);
      return;
    }
    const response = await fetch(REGISTRY, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) return;
    const data = (await response.json()) as { version?: string };
    writeConfig({ ...config, latestVersion: data.version, updateCheckedAt: now });
    notify(data.version);
  } catch {
    // Offline, or the registry is slow. Neither is the caller's problem.
  }
}

function notify(latest?: string): void {
  if (latest && isNewer(latest, pkg.version)) {
    console.log();
    console.log(c.gray(`curio ${latest} is available (you have ${pkg.version}).`));
  }
}

function isNewer(a: string, b: string): boolean {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) return l > r;
  }
  return false;
}
