import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * `curio mcp install <client>` — write the MCP config for a local agent.
 *
 * OAuth is the default: a remote client gets the URL and no key, and opens a
 * browser to sign in and consent. `--token` switches to a bearer API key for a
 * client that cannot run the browser flow. Web connectors (Claude, ChatGPT) come
 * from the directories; see the docs.
 */

const DEFAULT_URL = "https://mcp.heycurio.app/mcp";

type JsonClient = {
  label: string;
  /** Path to the config file. */
  path: () => string;
  /** The object that holds the servers: `mcpServers` or VS Code's `servers`. */
  root: string;
  /** The per-server object, which differs between clients. */
  entry: (url: string, key: string) => Record<string, unknown>;
};

/**
 * The home directory.
 *
 * Read from the environment rather than `os.homedir()`, which Bun resolves once
 * per process: a test that points `HOME` at a temp dir needs the write to follow
 * it, and a user who moves a dotfile can override it too.
 */
const home = () => process.env.HOME ?? process.env.USERPROFILE ?? homedir();
const appData = () => process.env.APPDATA ?? join(home(), "AppData", "Roaming");
const isMac = process.platform === "darwin";
const isWin = process.platform === "win32";

/** A key is optional: with none, the client runs the OAuth flow itself. */
const auth = (key: string) => (key ? { headers: { Authorization: `Bearer ${key}` } } : {});

const JSON_CLIENTS: Record<string, JsonClient> = {
  claude: {
    label: "Claude Desktop",
    path: () =>
      isMac
        ? join(home(), "Library", "Application Support", "Claude", "claude_desktop_config.json")
        : isWin
          ? join(appData(), "Claude", "claude_desktop_config.json")
          : join(home(), ".config", "Claude", "claude_desktop_config.json"),
    root: "mcpServers",
    entry: (url, key) => ({ url, ...auth(key) }),
  },
  cursor: {
    label: "Cursor",
    path: () => join(home(), ".cursor", "mcp.json"),
    root: "mcpServers",
    entry: (url, key) => ({ url, ...auth(key) }),
  },
  cline: {
    label: "Cline",
    path: () =>
      isMac
        ? join(home(), "Library", "Application Support", "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json")
        : join(home(), ".config", "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json"),
    root: "mcpServers",
    entry: (url, key) => ({ type: "streamableHttp", url, ...auth(key) }),
  },
  vscode: {
    label: "VS Code",
    path: () =>
      isMac
        ? join(home(), "Library", "Application Support", "Code", "User", "mcp.json")
        : isWin
          ? join(appData(), "Code", "User", "mcp.json")
          : join(home(), ".config", "Code", "User", "mcp.json"),
    root: "servers",
    entry: (url, key) => ({ type: "http", url, ...auth(key) }),
  },
  pi: {
    label: "pi",
    path: () => join(home(), ".pi", "agent", "mcp.json"),
    root: "mcpServers",
    entry: (url, key) => ({ url, ...auth(key), description: "Search, read and cite your Curio reading library" }),
  },
};

/** Clients installed with a command rather than a file. */
const COMMAND_CLIENTS: Record<string, (url: string, key: string) => string> = {
  "claude-code": (url, key) =>
    key
      ? `claude mcp add --transport http curio ${url} --header "Authorization: Bearer ${key}"`
      : `claude mcp add --transport http curio ${url}`,
  codex: (url, key) =>
    key ? `codex mcp add curio --url ${url} --header "Authorization: Bearer ${key}"` : `codex mcp add curio --url ${url}`,
};

function clientNames(): string[] {
  return [...Object.keys(JSON_CLIENTS), ...Object.keys(COMMAND_CLIENTS), "stdio"];
}

/** The config for a client that only speaks stdio, through `mcp-remote`. */
function stdioConfig(url: string, key: string): string {
  const args = ["-y", "mcp-remote", url];
  if (key) args.push("--header", `Authorization: Bearer ${key}`);
  return JSON.stringify({ mcpServers: { curio: { command: "npx", args } } }, null, 2);
}

async function readJson(path: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function installMcp(
  client: string,
  opts: { url?: string; token?: string; print?: boolean },
): Promise<void> {
  const url = opts.url ?? process.env.CURIO_MCP_URL ?? DEFAULT_URL;
  const key = opts.token ?? process.env.CURIO_TOKEN ?? "";

  if (client === "list" || !client) {
    console.log(`clients: ${clientNames().join(", ")}`);
    return;
  }

  if (client === "stdio") {
    console.log(stdioConfig(url, key));
    return;
  }

  const command = COMMAND_CLIENTS[client];
  if (command) {
    console.log(`Run this, then restart ${client}:\n`);
    console.log(`  ${command(url, key)}`);
    if (!key) console.log("\n  No key: the client opens a browser to sign in and consent.");
    return;
  }

  const spec = JSON_CLIENTS[client];
  if (!spec) {
    throw new Error(`unknown client "${client}" — try one of ${clientNames().join(", ")}`);
  }

  const entry = spec.entry(url, key);
  if (opts.print) {
    console.log(JSON.stringify({ [spec.root]: { curio: entry } }, null, 2));
    return;
  }

  const path = spec.path();
  const config = await readJson(path);
  const servers = (config[spec.root] as Record<string, unknown> | undefined) ?? {};
  servers.curio = entry;
  config[spec.root] = servers;

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`);

  console.log(`✓ added "curio" to ${spec.label}`);
  console.log(`  ${path}`);
  console.log(
    key
      ? "  Uses the API key you passed."
      : "  No key: the client opens a browser to sign in and consent the first time.",
  );
  if (spec.root === "servers") {
    console.log("  VS Code: open the MCP panel and start the server once.");
  }
  console.log(`  restart ${spec.label} if it is open.`);
}
