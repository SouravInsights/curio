import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installMcp } from "../src/mcp";

let dir: string;

/** Capture console.log for the duration of a call. */
async function capture(fn: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]) => lines.push(args.join(" "));
  try {
    await fn();
  } finally {
    console.log = original;
  }
  return lines.join("\n");
}

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  delete process.env.HOME;
});

test("--print writes nothing and shows the server", async () => {
  const out = await capture(() => installMcp("cursor", { print: true }));
  const parsed = JSON.parse(out) as { mcpServers: { curio: { url: string } } };
  expect(parsed.mcpServers.curio.url).toBe("https://mcp.heycurio.app/mcp");
});

test("--token adds the bearer header", async () => {
  const out = await capture(() => installMcp("cursor", { print: true, token: "curio_x" }));
  const parsed = JSON.parse(out) as { mcpServers: { curio: { headers: { Authorization: string } } } };
  expect(parsed.mcpServers.curio.headers.Authorization).toBe("Bearer curio_x");
});

test("install writes the client config, merging into an existing file", async () => {
  dir = mkdtempSync(join(tmpdir(), "curio-mcp-"));
  process.env.HOME = dir;
  await capture(() => installMcp("pi", {}));
  const config = JSON.parse(readFileSync(join(dir, ".pi", "agent", "mcp.json"), "utf8")) as {
    mcpServers: { curio: { url: string } };
  };
  expect(config.mcpServers.curio.url).toBe("https://mcp.heycurio.app/mcp");

  // A second install keeps the first server and adds nothing twice.
  await capture(() => installMcp("pi", {}));
  const again = JSON.parse(readFileSync(join(dir, ".pi", "agent", "mcp.json"), "utf8")) as {
    mcpServers: Record<string, unknown>;
  };
  expect(Object.keys(again.mcpServers)).toEqual(["curio"]);
});

test("an unknown client says what is supported", async () => {
  await expect(installMcp("nope", {})).rejects.toThrow(/unknown client/);
});
