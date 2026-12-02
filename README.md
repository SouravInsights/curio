<div align="center">
  <img alt="Curio" src="apps/web/public/curio-logo.png" width="84" height="84">
  <h1>Curio</h1>
  <p><strong>A reading companion: an app for everything you read, with an agent that never forgets a line of it.</strong></p>
  <p>You save forty things and read four. The one line you loved is in there somewhere, and you will never find it again. Curio is the answer to both.</p>
  <p>
    <a href="https://curio.souravinsights.com">Live app</a> ·
    <a href="https://curio.souravinsights.com/docs">Docs</a> ·
    <a href="docs/deployment.md">Deploy on Cloud Run</a>
  </p>
</div>

<p align="center">
  <img alt="Curio's library: five saved pieces with bylines and reading times, beside the agent's plan for the day" src="brand/readme/library.png" width="100%">
</p>

---

You save forty things and read four. The one line you loved is in there somewhere, and you will never find it again. Curio is the answer to both: a calm place for everything you read, and an agent that does something useful with it every single day.

## The app

One library for all of it: articles, newsletters, books, PDFs, Kindle and Readwise imports. A focused reader with highlights that stay put. Spaced repetition brings back what you marked. It is local-first, so it is fast and works offline.

And reading here is social: publish a reading list, and other people's lists can fill your pile with things worth your hours.

## The agent

It works whether or not you ask.

- **It answers with proof.** Ask "what have I read about keeping software simple?" and every claim in the answer is a passage from your library, opening on the exact line. Nothing in the library, nothing to cite; it cannot invent claims.
- **It beats you to it each morning.** One piece to read and one highlight to remember, each with the reason it picked them, emailed at your hour in your timezone. The rule it lives by: never read in your place. It routes your attention; the reading stays yours.
- **It has an email address of its own.** Point your newsletters there instead of at yourself; each issue arrives as reading, filed and searchable. Forward it anything. Or just email it a question, and the reply comes back with answers from your library.
- **It goes out looking.** "Find me good writing on X" and it searches the web, reads what it finds, and puts the best few in your pile, already citable.
- **It clears the pile with you.** One piece at a time: what it is, why it's worth your hour, why it might not be. Keep or skip, your call.

## Your other agents can read it too

Curio is not the only agent with access. The same library speaks MCP and has a CLI, so the agents you already work in can search your reading, quote your highlights, and cite your passages mid-task. Your agent's memory becomes every agent's memory.

<p>
  <img src="apps/web/public/logos/claude.svg" height="20" alt="Claude" title="Claude">&nbsp;&nbsp;
  <img src="apps/web/public/logos/chatgpt-dark.svg" height="20" alt="ChatGPT" title="ChatGPT">&nbsp;&nbsp;
  <img src="apps/web/public/logos/gemini.svg" height="20" alt="Gemini" title="Gemini">&nbsp;&nbsp;
  <img src="apps/web/public/logos/cursor-light.svg" height="20" alt="Cursor" title="Cursor">
</p>

<p align="center">
  <img alt="Ask Curio "what have I read about keeping software simple?" and the answer arrives cited, passage by passage, with the line numbers to open" src="brand/readme/agent.png" width="100%">
</p>

## Where it lives

On Cloud Run, scaled to zero between reads, with the web on Vercel and Neon holding the library. Every revision names the commit it came from, so a bad deploy is one revision switch away from the one that worked.

## Reading skills

A skill is a named way to read: a playbook the agent loads when the moment calls for it. The same files the in-app agent uses also install into pi, Claude Code, Codex or Cursor.

| Skill | What it does |
| :--- | :--- |
| `build-persona` | reads the library, writes the profile the others personalize with |
| `triage` | walks the unread pile one piece at a time |
| `quiz` | tests you on what you read, one question at a time |
| `brief` | the argument of one piece, with line citations |
| `connect` | places a piece against the rest of the library |
| `book-review` | a long-form review against the wider library |
| `recall` | spaced repetition for your own highlights |
| `reader-recap` · `surprise-me` | your recent reading, and its hidden patterns |
| `scout` | finds new reading on the web about a topic you name |
| `curio-mcp` · `curio-cli` | how to use the tools, for any agent |

## Quickstart

```bash
cp .env.example .env          # DATABASE_URL + a model key
bun install
bun run db:migrate            # create the schema
bun run dev                   # the app + API
bun run cli -- import <path>  # import a reading list, EPUB, or bookmarks
bun run mcp                   # point Claude Code, Cursor or pi at the library
```

Deploy it the way this repo runs it, on Cloud Run and Vercel: [`docs/deployment.md`](docs/deployment.md).

## Documents

- [`ARCHITECTURE.md`](ARCHITECTURE.md): the system. Pipeline, retrieval, data model, tools.
- [`docs/imports.md`](docs/imports.md): every source you can bring, and the agent's own inbox.
- [`docs/harness.md`](docs/harness.md): the tool set, MCP, CLI, and the agent loop.
- [`docs/deployment.md`](docs/deployment.md): Cloud Run, Vercel, secrets, and the scheduled jobs.
- [`docs/design.md`](docs/design.md): the design system.
- [`docs/local-first.md`](docs/local-first.md): the browser as the database, and the sync that keeps it true.
