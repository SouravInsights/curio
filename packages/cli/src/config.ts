import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Where the CLI keeps its token.
 *
 * `XDG_CONFIG_HOME` when set, else `~/.config`, so it lands where a Unix user
 * expects. The file is written `0600`: it holds a credential.
 */

const DEFAULT_API = "https://api.heycurio.app";

export interface Config {
  token?: string;
  apiUrl?: string;
  email?: string;
}

function configDir(): string {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "curio");
}

export function configPath(): string {
  return join(configDir(), "config.json");
}

export function readConfig(): Config {
  try {
    return JSON.parse(readFileSync(configPath(), "utf8")) as Config;
  } catch {
    return {};
  }
}

export function writeConfig(config: Config): void {
  mkdirSync(configDir(), { recursive: true });
  writeFileSync(configPath(), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
}

export function clearConfig(): void {
  if (existsSync(configPath())) rmSync(configPath());
}

/** The token. `CURIO_TOKEN` wins, so CI needs no config file. */
export function token(): string | undefined {
  return process.env.CURIO_TOKEN || readConfig().token;
}

/** The API origin. `CURIO_API_URL` wins, so a self-hosted or local API works. */
export function apiUrl(): string {
  return process.env.CURIO_API_URL || readConfig().apiUrl || DEFAULT_API;
}

export function requireToken(): string {
  const value = token();
  if (!value) {
    console.error("Not signed in yet. Run `curio login`, or set CURIO_TOKEN.");
    process.exit(1);
  }
  return value;
}
