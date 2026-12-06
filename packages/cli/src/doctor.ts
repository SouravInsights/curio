import { platform, release } from "node:os";
import { apiUrl, authOrigin, configPath, readConfig, token } from "./config";
import { api } from "./client";
import { c } from "./ui";
import pkg from "../package.json";

/**
 * `curio doctor` — one command that answers "why is it not working".
 *
 * It prints each thing a caller would otherwise have to ask about: the version,
 * the two origins, where the config is, whether a token resolves, and whether
 * the API answers. A failure names the fix.
 */
export async function doctor(): Promise<void> {
  const config = readConfig();
  const bearer = token();

  line("curio", pkg.version);
  line("node", process.version);
  line("os", `${platform()} ${release()}`);
  line("api", apiUrl());
  line("auth", authOrigin());
  line("config", configPath());
  line("token", bearer ? `set (${bearer.slice(0, 12)}…)` : c.yellow("not set"));

  if (!bearer) {
    console.log();
    console.log(c.yellow("No token. Run `curio login`, or set CURIO_TOKEN."));
    process.exitCode = 1;
    return;
  }

  try {
    const me = await api().me.get();
    line("signed in as", `${me.name} <${me.email}>`);
    line("library", me.email === config.email ? "ok" : "email differs from the stored config");
  } catch (error) {
    console.log();
    console.log(c.red(`The API did not accept the token: ${error instanceof Error ? error.message : error}`));
    console.log(c.gray("Run `curio login` again."));
    process.exitCode = 1;
  }
}

function line(label: string, value: string): void {
  console.log(`${c.gray(label.padEnd(13))} ${value}`);
}
