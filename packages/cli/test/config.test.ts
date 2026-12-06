import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiUrl, authOrigin, clearConfig, configPath, readConfig, token, writeConfig } from "../src/config";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "curio-config-"));
  process.env.XDG_CONFIG_HOME = dir;
  delete process.env.CURIO_TOKEN;
  delete process.env.CURIO_API_URL;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.XDG_CONFIG_HOME;
});

test("writes and reads the config under XDG_CONFIG_HOME", () => {
  writeConfig({ token: "curio_x", email: "reader@example.com" });
  expect(configPath().startsWith(dir)).toBe(true);
  expect(readConfig().email).toBe("reader@example.com");
  expect(token()).toBe("curio_x");
});

test("the token file is not world readable", () => {
  writeConfig({ token: "curio_x" });
  const mode = statSync(configPath()).mode & 0o777;
  expect(mode).toBe(0o600);
});

test("CURIO_TOKEN wins over the file", () => {
  writeConfig({ token: "curio_file" });
  process.env.CURIO_TOKEN = "curio_env";
  expect(token()).toBe("curio_env");
});

test("clearConfig forgets everything", () => {
  writeConfig({ token: "curio_x" });
  clearConfig();
  expect(readConfig()).toEqual({});
});

test("the origins have sensible defaults and env overrides", () => {
  expect(apiUrl()).toBe("https://api.heycurio.app");
  expect(authOrigin()).toBe("https://heycurio.app");
  process.env.CURIO_API_URL = "http://localhost:8787";
  expect(apiUrl()).toBe("http://localhost:8787");
});
