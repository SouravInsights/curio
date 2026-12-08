#!/usr/bin/env bun
import "./bootstrap";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { askOnce } from "@curio/core/agent/agent";
import { findSkill, readingSkills } from "@curio/core/agent/skills";
import { searchLibrary } from "@curio/core/documents/search-library";
import { buildTopicVocabulary } from "@curio/core/documents/topics";
import { pipelineModel } from "@curio/core/adapters/model";
import { db, closeDb } from "@curio/core/db/index";
import { documents } from "@curio/core/db/schema";
import { eq, sql } from "drizzle-orm";
import { serveStdio } from "@curio/core/surfaces/mcp";
import { installMcp } from "@curio/core/surfaces/install";
import { shutdownTraces } from "@curio/core/platform/observability";
import { buildPlan } from "@curio/core/plan/plan";
import { deliverPlan, renderPlan, runScheduledPlans } from "@curio/core/plan/deliver";
import { recipientFor } from "@curio/core/plan/settings";
import { inboxConfigured, syncInbox } from "@curio/core/inbox";
import { scoutFor } from "@curio/core/scout";
import { resolveScope } from "@curio/core/account/resolve-scope";
import { importDocuments, pendingDocuments, addLink } from "@curio/core/ingest/add";
import {
  parseBookmarks,
  parseKindleClippings,
  parseMarkdown,
  parseReadwiseCsv,
} from "@curio/core/sources/parsers";
import type { ImportedDocument } from "@curio/core/sources/types";

/**
 * The harness CLI. Every command runs the same code the app and MCP do.
 *
 *   curio mcp                     speak MCP over stdio
 *   curio plan [--force] [--deliver]
 *                                 write today's plan; --watch keeps writing it
 *   curio inbox [--watch]         file the mail that arrived at the agent's address
 *   curio scout "query"           propose new reading; --save adds them
 *   curio build [--limit 20]      read → understand → embed the pending queue
 *   curio search "query" [--exact]
 *   curio ask "question"          one answer through the real agent [--skill <name>]
 *   curio skills                  list the reading skills
 *   curio skill <name>            print one reading skill's playbook
 *   curio import <file>           bookmarks / readwise csv / kindle / markdown
 *   curio report                  the state of the library
 */

interface Args {
  command: string;
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
  const [command = "help", ...rest] = argv;
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { command, positional, flags };
}

async function importFile(path: string): Promise<ImportedDocument[]> {
  const content = await readFile(path, "utf8");
  const ext = extname(path).toLowerCase();
  const label = path.split("/").pop() ?? path;

  if (ext === ".html" || ext === ".htm") return parseBookmarks(content);
  if (ext === ".csv") return parseReadwiseCsv(content);
  if (ext === ".txt" && /==========/.test(content)) return parseKindleClippings(content);
  return parseMarkdown(content, label);
}

async function build(limit: number, render: boolean): Promise<void> {
  const scope = await resolveScope();
  const pending = await pendingDocuments(limit);
  if (pending.length === 0) {
    console.log("Nothing to build.");
    return;
  }

  // The vocabulary leash: existing topics, so a run settles on shared words.
  const rows = await db
    .select({ topics: documents.topics })
    .from(documents)
    .where(eq(documents.libraryId, scope.libraryId));
  const { vocabulary, winningSpellings } = await buildTopicVocabulary(
    rows.map((r) => r.topics),
    pipelineModel(),
  );

  console.log(`build · ${pending.length} to process`);
  const { buildDocument } = await import("@curio/core/documents/store");
  for (const row of pending) {
    const outcome = await buildDocument(row, {
      render,
      knownTopics: vocabulary,
      winningSpellings,
    });
    mark(outcome.read, row.title || row.externalId, outcome.passages, outcome.readDetail);
  }
  await closeDb();
}

function mark(read: string, label: string, passages: number, detail?: string): void {
  const glyph = read === "failed" ? "✗" : read === "thin" ? "⚠" : "✓";
  console.log(`${glyph} ${label} · ${passages} passage(s)${detail ? ` · ${detail}` : ""}`);
}

/** How often the watch loop looks. The freshness check inside does the dedup. */
const WATCH_INTERVAL_MS = 60 * 60 * 1000;

/** Write today's plan and print it. The reader's agent, speaking first. */
async function plan(force: boolean, deliver: boolean): Promise<void> {
  const scope = await resolveScope();
  const result = await buildPlan(scope, { force });
  if (!result) {
    console.log("Nothing to plan: no unread pieces and no highlights due.");
    return;
  }
  console.log(renderPlan(result));
  if (deliver) {
    const sent = await deliverPlan(result, await recipientFor(scope)).catch(() => "none" as const);
    console.log(
      sent === "email"
        ? "\n— emailed"
        : "\n— not sent (needs a Resend key and an address)",
    );
  }
}

/**
 * The agent's second loop, for a host with a process to spare: check the inbox,
 * file what is new. In production a scheduled job calls `syncInbox` instead; the
 * loop is the local convenience. Dedupe is the database's — a poll that re-sees
 * the same mail files nothing twice.
 */
const INBOX_INTERVAL_MS = 3 * 60 * 1000;

async function inbox(watch: boolean): Promise<void> {
  if (!inboxConfigured()) {
    console.log(
      "No inbox configured. Set CURIO_INBOX plus AGENTMAIL_API_KEY.",
    );
    return;
  }
  const scope = await resolveScope();
  for (;;) {
    try {
      const result = await syncInbox(scope);
      for (const item of result.added) {
        console.log(`✓ ${item.title} · from ${item.from} · document ${item.documentId}`);
      }
      if (result.answered > 0) console.log(`✉ answered ${result.answered} reader mail(s)`);
      if (result.held > 0) console.log(`⛔ held ${result.held} flagged mail(s)`);
      if (result.added.length === 0 && result.answered === 0 && result.skipped === 0) {
        console.log(`[${new Date().toISOString()}] nothing new (${result.existing} already filed)`);
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
    if (!watch) break;
    await new Promise((resolve) => setTimeout(resolve, INBOX_INTERVAL_MS));
  }
}

/**
 * The scheduled run, for a host with a process to spare: one plan a day per
 * reader, at the hour they chose. In production a scheduled job calls
 * `runScheduledPlans` once an hour; the freshness check inside is what keeps it
 * to one a day, however often the loop ticks.
 */
async function planWatch(deliver: boolean): Promise<void> {
  for (;;) {
    try {
      const written = await runScheduledPlans(deliver);
      if (written > 0) {
        console.log(`[${new Date().toISOString()}] ${written} plan(s) written`);
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
    await new Promise((resolve) => setTimeout(resolve, WATCH_INTERVAL_MS));
  }
}

async function main(): Promise<void> {
  const { command, positional, flags } = parseArgs(process.argv.slice(2));

  switch (command) {
    case "mcp": {
      if (positional[0] === "install") {
        await installMcp(positional[1] ?? "list", {
          url: typeof flags.url === "string" ? flags.url : undefined,
          token: typeof flags.token === "string" ? flags.token : undefined,
          print: Boolean(flags.print),
        });
        return;
      }
      await serveStdio(await resolveScope());
      return;
    }
    case "build": {
      await build(Number(flags.limit ?? 20), Boolean(flags.render));
      return;
    }
    case "plan": {
      if (flags.watch) {
        await planWatch(Boolean(flags.deliver));
        return;
      }
      await plan(Boolean(flags.force), Boolean(flags.deliver));
      await closeDb();
      return;
    }
    case "inbox": {
      await inbox(Boolean(flags.watch));
      if (!flags.watch) await closeDb();
      return;
    }
    case "scout": {
      const scope = await resolveScope();
      const query = positional.join(" ");
      if (!query) throw new Error('usage: curio scout "what you want to read about" [--limit N]');
      const found = await scoutFor(scope, query, { limit: Number(flags.limit ?? 6) });
      console.log(`${found.candidates.length} of ${found.found} candidate(s) for "${found.query}" — ${found.via}`);
      for (const candidate of found.candidates) {
        console.log(`\n${candidate.title || candidate.url}\n  ${candidate.url}\n  [${candidate.via}] ${candidate.description}`);
      }
      // Scouting proposes; saving is explicit. `curio scout "x" --save` runs the
      // pipeline for the candidates, for a script that has already decided.
      if (flags.save) {
        for (const candidate of found.candidates) {
          const link = await addLink(scope.libraryId, candidate.url, {
            kind: "article",
            origin: "scout",
          });
          mark(link.read, candidate.url, link.passages);
        }
      }
      await closeDb();
      return;
    }
    case "search": {
      const scope = await resolveScope();
      const hits = await searchLibrary(scope, positional.join(" "), {
        mode: flags.exact ? "exact" : "hybrid",
        limit: Number(flags.limit ?? 8),
      });
      for (const hit of hits) {
        console.log(`\n${hit.title} [${hit.documentId}] ${hit.url ?? ""}`);
        for (const p of hit.passages) console.log(`  ${p.startLine}-${p.endLine}: ${p.content.slice(0, 200)}`);
      }
      await closeDb();
      return;
    }
    case "ask": {
      const scope = await resolveScope();
      const question = positional.join(" ");
      const skill = typeof flags.skill === "string" ? findSkill(flags.skill) : undefined;
      if (flags.skill && !skill) throw new Error(`no reading skill named ${flags.skill}`);
      const prompt = skill ? `${skill.body}\n\n---\n\n${question}` : question;
      console.log(await askOnce(prompt, scope));
      await closeDb();
      return;
    }
    case "skills": {
      for (const skill of readingSkills()) {
        console.log(`${skill.name.padEnd(12)} ${skill.description}`);
      }
      return;
    }
    case "skill": {
      const skill = findSkill(positional[0] ?? "");
      if (!skill) {
        throw new Error(`usage: curio skill <${readingSkills().map((s) => s.name).join("|")}>`);
      }
      console.log(skill.body);
      return;
    }
    case "import": {
      const scope = await resolveScope();
      const path = positional[0];
      if (!path) throw new Error("usage: curio import <file>");
      const docs = await importFile(path);
      const result = await importDocuments(scope.libraryId, docs, {
        build: !flags["no-build"],
      });
      console.log(
        `imported ${result.added} new · ${result.skipped} existed · ${result.built} built`,
      );
      await closeDb();
      return;
    }
    case "report": {
      const scope = await resolveScope();
      const [row] = await db
        .select({
          total: sql<number>`count(*)::int`,
          unread: sql<number>`count(*) filter (where ${documents.readState} = 'unread')::int`,
          pending: sql<number>`count(*) filter (where ${documents.readStatus} = 'pending')::int`,
          books: sql<number>`count(*) filter (where ${documents.kind} = 'book')::int`,
        })
        .from(documents)
        .where(eq(documents.libraryId, scope.libraryId));
      console.log(JSON.stringify(row, null, 2));
      await closeDb();
      return;
    }
    default:
      console.log(
        [
          "curio <command>",
          "  mcp                 speak MCP over stdio",
          "  mcp install <client>  add Curio to Claude, Cursor, VS Code or Cline",
          "  plan [--force]      write today's plan [--deliver] [--watch]",
          "  inbox [--watch]     file mail from the agent's address into the library",
          "  scout <query>       propose new reading; --save adds them [--limit N]",
          "  build [--limit N]   read → understand → embed the pending queue",
          "  search <query>      hybrid search [--exact] [--kind] [--limit]",
          "  ask <question>      one answer through the real agent [--skill <name>]",
          "  skills              list the reading skills",
          "  skill <name>        print one reading skill's playbook",
          "  import <file>       bookmarks / readwise csv / kindle / markdown",
          "  report              the state of the library",
        ].join("\n"),
      );
  }
}

main()
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    await closeDb().catch(() => undefined);
    process.exitCode = 1;
  })
  .finally(async () => {
    // A command that walks out without this loses the spans still in the batch.
    await shutdownTraces();
  });
