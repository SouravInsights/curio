import { expect, test } from "bun:test";
import { Command } from "commander";
import { completionScript } from "../src/completions";

const program = new Command();
program.command("search");
program.command("read");
program.command("login");

test("bash completion offers every command", () => {
  const out = completionScript("bash", program);
  expect(out).toContain("login read search");
  expect(out).toContain("complete -F _curio curio");
});

test("zsh completion registers the function", () => {
  expect(completionScript("zsh", program)).toContain("compdef _curio curio");
});

test("fish completion has one line per command, sorted", () => {
  const lines = completionScript("fish", program).split("\n");
  expect(lines.length).toBe(3);
  expect(lines[0]).toBe("complete -c curio -n __fish_use_subcommand -a login");
});

test("an unknown shell says what is supported", () => {
  expect(completionScript("powershell", program)).toContain("bash, zsh, fish");
});
