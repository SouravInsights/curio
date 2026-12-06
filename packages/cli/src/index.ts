#!/usr/bin/env node
import { Command } from "commander";
import { createInterface } from "node:readline/promises";
import pkg from "../package.json";
import { apiUrl, clearConfig, configPath, readConfig, requireToken, writeConfig } from "./config";
import { api } from "./client";
import { installMcp } from "./mcp";
import { MarkdownStream, excerpt, renderMarkdown } from "./markdown";
import { c, fail, note, plural, spinner, success } from "./ui";

const program = new Command();

program
  .name("curio")
  .description("Curio from the terminal: search, ask and save in your reading library.")
  .version(pkg.version)
  .configureHelp({ sortSubcommands: true });

program
  .command("login")
  .description("Save an API key from Settings → Agents")
  .option("--token <key>", "the API key, for scripts (skips the prompt)")
  .addHelpText("after", "\nThe key is stored in ~/.config/curio/config.json, mode 0600.")
  .action(async (opts: { token?: string }) => {
    let key = opts.token ?? process.env.CURIO_TOKEN ?? "";
    if (!key) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      key = (await rl.question("Paste your Curio API key: ")).trim();
      rl.close();
    }
    if (!key) fail("No key given.");
    process.env.CURIO_TOKEN = key;
    try {
      const me = await api().me.get();
      writeConfig({ ...readConfig(), token: key, email: me.email });
      success(`signed in as ${c.bold(me.email)}`);
    } catch {
      fail("That key was rejected. Check it in Settings → Agents.");
    }
  });

program
  .command("logout")
  .description("Forget the stored token")
  .action(() => {
    clearConfig();
    success(`signed out`);
    note(`removed ${configPath()}`);
  });

program
  .command("whoami")
  .description("Show the signed-in reader")
  .action(async () => {
    requireToken();
    const me = await api().me.get();
    console.log(`${c.bold(me.name)} ${c.dim(`<${me.email}>`)}`);
  });

program
  .command("search")
  .argument("<query>", "what to look for, in plain words")
  .description("Search everything you have read")
  .option("--mode <mode>", "hybrid | semantic | exact", "hybrid")
  .option("--kind <kind>", "article, book, newsletter, ...")
  .option("--limit <n>", "how many documents", "8")
  .option("--json", "print raw JSON")
  .action(async (query: string, opts: Record<string, string | boolean | undefined>) => {
    requireToken();
    const spin = spinner("searching");
    let hits;
    try {
      hits = await api().search.query({
        q: query,
        mode: opts.mode as "hybrid" | "semantic" | "exact",
        kind: opts.kind as string | undefined,
        limit: Number(opts.limit),
      });
    } catch (error) {
      spin.stop();
      throw error;
    }
    spin.stop();

    if (opts.json) {
      console.log(JSON.stringify(hits, null, 2));
      return;
    }
    if (hits.length === 0) {
      note("Nothing matched.");
      return;
    }
    for (const hit of hits) {
      console.log(`${c.bold(hit.title)} ${c.gray(`#${hit.documentId}`)}`);
      if (hit.url) console.log(c.cyan(hit.url));
      console.log();
      for (const passage of hit.passages) {
        const span = c.gray(`${passage.startLine}-${passage.endLine}`.padEnd(8));
        const body = excerpt(passage.content);
        console.log(`  ${span} ${body}`);
      }
      console.log();
    }
    note(plural(hits.length, "document"));
  });

program
  .command("ask")
  .argument("<question>", "what to ask the library")
  .description("Ask the agent; the answer cites the lines it used")
  .action(async (question: string) => {
    requireToken();
    const message = {
      id: `cli-${Date.now()}`,
      role: "user" as const,
      parts: [{ type: "text" as const, text: question }],
    };
    const response = await api().ask.stream({ message });
    if (!response.ok || !response.body) fail(`The API answered ${response.status}.`);
    const stream = new MarkdownStream();
    await readMessageStream(response.body, (delta) => stream.push(delta));
    stream.flush();
    console.log();
  });

program
  .command("read")
  .argument("<id>", "document id, from search or library")
  .description("Print a saved piece as rendered markdown")
  .action(async (id: string) => {
    requireToken();
    const [detail, body] = await Promise.all([
      api().documents.get(Number(id)),
      api().documents.body(Number(id)),
    ]);
    console.log(`${c.bold(detail.title)}`);
    if (detail.url) console.log(c.cyan(detail.url));
    console.log();
    console.log(body.markdown ? renderMarkdown(body.markdown) : c.dim("No stored text."));
  });

program
  .command("save")
  .argument("<url>", "the link to read and save")
  .description("Save a link; the API fetches, reads and embeds it")
  .option("--kind <kind>", "article, book, newsletter, ...")
  .action(async (url: string, opts: { kind?: string }) => {
    requireToken();
    const spin = spinner("reading and embedding");
    try {
      const doc = await api().documents.create({ url, kind: opts.kind });
      spin.stop(
        `${c.green("✓")} ${doc.created ? "saved" : "already in the library"} ${c.gray(`· document ${doc.id}`)}`,
      );
    } catch (error) {
      spin.stop();
      throw error;
    }
  });

program
  .command("library")
  .description("Recent reading")
  .option("--kind <kind>")
  .option("--state <state>", "unread | reading | read | archived")
  .option("--limit <n>", "how many", "20")
  .action(async (opts: { kind?: string; state?: string; limit?: string }) => {
    requireToken();
    const items = await api().library.list({
      kind: opts.kind,
      state: opts.state,
      limit: Number(opts.limit),
    });
    if (items.data.length === 0) {
      note("Nothing here yet. Save something with `curio save <url>`.");
      return;
    }
    for (const item of items.data) {
      console.log(`${c.gray(item.kind.padEnd(11))} ${item.title}`);
    }
  });

const mcp = program.command("mcp").description("Connect local agents over MCP");

mcp
  .command("install")
  .argument("<client>", "claude, cursor, cline, vscode, pi, claude-code, codex or stdio")
  .description("Write the MCP config for a local client")
  .option("--token <key>", "use an API key instead of OAuth")
  .option("--print", "print the config without writing it")
  .action((client: string, opts: { token?: string; print?: boolean }) =>
    installMcp(client, { token: opts.token, print: opts.print }),
  );

mcp
  .command("list")
  .description("List the clients the installer knows")
  .action(() => installMcp("list", {}));

program.addHelpText(
  "after",
  `
Examples:
  ${c.dim("$")} curio login
  ${c.dim("$")} curio search "minimalism" --mode exact
  ${c.dim("$")} curio ask "what did I highlight about pricing?"
  ${c.dim("$")} curio save https://fs.blog/first-principles/
  ${c.dim("$")} curio mcp install cursor

Set ${c.bold("CURIO_TOKEN")} to skip login (CI), or ${c.bold("CURIO_API_URL")} to point at another API.
`,
);

program.parseAsync(process.argv).catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});

/**
 * Read an AI SDK UI-message SSE stream and forward the text deltas.
 *
 * The API streams `data: {...}` frames; a `text-delta` carries the words as they
 * arrive. An `error` frame is the agent failing. The `: keep-alive` comments the
 * API sends on a slow tool are ignored on purpose.
 */
async function readMessageStream(
  body: ReadableStream<Uint8Array>,
  onDelta: (delta: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      const line = frame.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      const payload = line.slice("data:".length).trim();
      if (!payload) continue;
      try {
        const event = JSON.parse(payload) as { type?: string; delta?: string; errorText?: string };
        if (event.type === "text-delta" && event.delta) onDelta(event.delta);
        if (event.type === "error") console.error(`\n${c.red("✗")} ${event.errorText ?? "the agent failed"}`);
      } catch {
        // A frame we do not understand is not worth failing the whole answer.
      }
    }
  }
}
