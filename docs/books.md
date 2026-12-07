# Books

How Curio reads books. Read this before touching anything book-related.

## Implementation principles

How the code for this system is written. They apply to every module we add.

1. **Simple over clever.** The smallest design that works. Someone should follow
   a module once, without a diagram.
2. **One module, one job.** A file does one thing, and its name says what.
3. **Name the seam for the job, not the vendor.** `convert.ts`, not `anydoc.ts`;
   `toChapters()`, not `toAnyDoc()`. The vendor name appears only inside its
   module.
4. **Depend inward.** Core code imports no host, no framework, no vendor.
   External services are adapters at the edge.
5. **Swap at one function.** A replaceable service is reached through a single
   function, so replacing it touches that function only.
6. **No seam without a swap in sight.** Build an abstraction only when we expect
   to replace the thing. Otherwise call it directly.
7. **Cheap path by default.** Local before hosted, free before paid. A paid call
   is opt-in, never on the critical path.
8. **Typed, contained failures.** An outside call returns a result, not a throw
   that unwinds the request. One bad file never stops the run.

## Layout and naming

The rules new code follows. Old code is moved when it is next touched, not before.

### Where the current layout fails

- `services/` is one flat directory holding 20 unrelated domains: library, lists,
  annotations, plan, inbox, scout, threads, reviews, keys, profile, email.
- `kb/` names a concept, not a domain, and mixes four stages: fetch, process,
  store, search.
- `imports/` and `kb/` overlap. Both "read" a source, and neither owns the act.
- Two files named `scope.ts` (`services/` and `harness/`).
- `lib/`, `harness/` and `list-copy.ts` name a place or a mechanism, not a job.
- Files far past one responsibility: `lists.ts` 880 lines, `Shell.tsx` 2157.

### The rules

**One directory per domain.** A domain is a noun the product has: documents,
books, annotations, lists, plan. Not a technical layer. There is no `services/`,
`utils/`, `lib/`, or `kb/`.

**Name for the job.** A file says what it does (`sections.ts`, `search.ts`), not
what it is made of or which vendor it calls. A function is a verb and an object
(`loadSections`, `convertToChapters`).

**Integrations live at the edge.** One file per outside system under `adapters/`,
named for the capability, not the vendor (`convert.ts`, `model.ts`, `email.ts`).
Only an adapter imports a vendor. Domain code reaches it through one function.

**Keep files small.** One job per file. Past roughly 300 lines, split by the jobs
inside it.

**Depend inward.** A domain imports `platform/` and `adapters/`. A domain does
not reach into another domain's files; the other domain exposes one small entry.

### The target map

```
packages/core/src/
  documents/     the document, its passages, reading state, search, topics
  ingest/        a source into a stored document: fetch, extract, convert, chunk,
                 embed, understand
  sources/       parsers for what a reader brings in: bookmarks, readwise, kindle
  books/         a book's structure: chapters, sections, import
  annotations/   highlights, notes, anchors
  lists/         reading lists
  agent/         the in-app agent, tools, skills
  plan/          the daily briefing
  inbox/         the mailbox
  scout/         web suggestions
  account/       user, profile, keys
  adapters/      convert, model, email, mail, web-search
  platform/      config, env, logging
  db/            schema
```

From today: `kb/` splits into `documents/` and `ingest/`; `services/` splits into
its domains; `imports/` becomes `sources/` plus `ingest/`; `harness/` becomes
`surfaces/`; `lib/` merges into `platform/`.

### Where books goes

| File | Job |
| :--- | :--- |
| `adapters/convert.ts` | call anydoc, return markdown or a typed error |
| `books/import.ts` | file in, book and chapters out |
| `books/sections.ts` | store and load chapters |
| `books/prompt.ts` | the per-chapter prompts for AI help |

The app follows the same rule: a directory per domain under `apps/web/src/`, not
one flat `components/`.

## Two systems

| | Getting the book on the page | Helping you read it |
| :--- | :--- | :--- |
| What | parse the file, store it, render it | summarize, explain, ask, quiz |
| Runs | on import | when the reader asks |
| AI | none | a model |
| Key needed | no | yes |

Part 1 works with no keys. Part 2 is optional.

## Part 1: The book on the page

The reader drags a file into Curio in the browser. The server converts it into
chapters, stores the book and its chapters, and the reader shows a table of
contents with one chapter at a time. No model runs.

```mermaid
flowchart LR
    U["drag a file in"] --> CV["server converts it"]
    CV --> CH["split into chapters"]
    CH --> ST[("book + chapters")]
    ST --> R["read it in the reader"]
```

Conversion runs on our server, so there is no per-page fee.

### The converter

One module, `adapters/convert.ts`: a file in, chapters out. It uses the
`@firecrawl/anydoc` library, not its CLI, so conversion runs in-process. Follow
the `firecrawl/anydoc` skill for how to use it.

anydoc returns a typed error for each failure. `needsOcr` means the PDF pages
are images; those pages go to Firecrawl Parse with the key Curio already holds.

If chapter boundaries from the markdown do not match the EPUB spine, swap the
module to `@lingo-reader/epub-parser`, which reads the spine directly. Nothing
outside the module changes.

Test a handful of real books early. Some EPUBs put the whole book in one file, or
split by page, and both change how chapters come out.

### What ships first

EPUB. Not PDF.

- EPUB carries its own chapters, order and metadata, so parsing is deterministic.
- It is the format most downloaded books are in.
- PDF quality depends on scans, columns and tables, and needs a hosted parser for
  the hard cases. Build it after the reader works.

PDF comes later. The same module converts it, and pages that need OCR go to
Firecrawl Parse.

### The reader

- table of contents from the chapters
- position kept per book
- the reader's highlights for this book
- the existing typography controls
- full-text search over the book

### Marks survive a re-conversion

Re-converting a book can shift its text: a new converter version, or a switch to
the EPUB spine. Two rules keep marks:

- a mark anchors by chapter and quote, not by line. The line is a display hint.
- each book stores its content hash and converter version, so a re-conversion is
  visible and its marks re-anchor or go stale.

## Part 2: Help while you read

Import runs no model. Nothing is embedded or summarized when a book is added.

Help is per chapter. A chapter usually fits in a model's context, so the chapter
goes in the prompt and the answer comes back. When a chapter is too long for the
budget, `@langchain/textsplitters` splits it and the pieces are summarized in
turn. Most help needs no search.

| The reader asks | What happens |
| :--- | :--- |
| summarize this chapter | the chapter goes in the prompt |
| explain this passage | the passage and its chapter go in the prompt |
| quiz me on this chapter | the chapter goes in the prompt |
| what is this book's argument | the chapter summaries made so far |
| find what I have read about X | search |

### Search

Full-text search over books is always on and needs no model.

Semantic search needs vectors. It starts at one per chapter, which answers "which
chapter mentions this" and not "which line". That is cheap, about 20 vectors per
book instead of hundreds. Books a reader actually uses can be chunked finer
later. It is built only for books the reader has opened, and only when asked for.

## Keys

A key is an account credential for a paid service, like a model provider. Some
services bill per use, so a key is also what decides who pays.

Parsing needs no key from the reader. Local conversion is free, and pages that
need OCR use the Firecrawl key Curio already holds.

AI help uses a model, and models bill per token. Curio ships a key and cheap
models, so help works with no setup. A reader who wants their own model account
can connect it, and their usage bills to them.

We do not build the product around keys. No reader sets up a key to read a book.
The option appears only with AI help, and only if the default is not enough.

| Job | Who pays | Reader brings a key |
| :--- | :--- | :--- |
| Convert an EPUB | Curio, server time | no |
| OCR a hard PDF page | Curio, Firecrawl | no |
| Chapter help | Curio by default | optional |

Every model call goes through `adapters/model.ts`. When a reader connects their own
account, it becomes one function that resolves the key and model per request:
the reader's if they have one, Curio's if not. Keys are stored encrypted and
never logged.

## Build vs use

| Job | Who |
| :--- | :--- |
| Read an EPUB | `@firecrawl/anydoc` |
| Split text | `@langchain/textsplitters` |
| Store chapters, render the reader, anchor highlights | us |
| Put a chapter in a prompt | us |
| Find a cited line | us |

## Staying modular

Every outside service sits behind one module with one job. Code outside the
module never names the vendor, so a swap changes that module and nothing else.

| Seam | Job | Today | Could become |
| :--- | :--- | :--- | :--- |
| `adapters/convert.ts` | file in, chapters out | anydoc | epub-parser, a hosted parser |
| `adapters/model.ts` | text in, text out | OpenRouter | OpenAI, Anthropic, a local model |
| `documents/store.ts` | store and load a document | Postgres | unchanged |

Build a seam only for something we may swap. Everything else stays direct.

## Code changes

| Change | For |
| :--- | :--- |
| Upload route: the app takes a file, not a URL | Part 1 |
| One converter function: file in, chapters out | Part 1 |
| `book_sections` table: one book, many chapters | Part 1 |
| Converter version on the book, so a re-conversion is visible | Part 1 |
| Reader book mode: table of contents, position | Part 1 |
| Key resolution per request in `adapters/model.ts` | Part 2 |
| "Ask about this chapter" | Part 2 |

## Phases

| Phase | What | AI |
| :--- | :--- | :--- |
| 1 | Upload an EPUB, convert it, store chapters, read it with a table of contents | no |
| 2 | Ask for help on a chapter | yes |
| 3 | Import Kindle and Readwise highlights, with or without the text | no |
| 4 | PDF, converted locally, OCR through Firecrawl | optional |
| 5 | Semantic search over chapters | yes, optional |

Set a per-book page cap before phase 4. A scanned book can be hundreds of pages,
and OCR bills Curio.

## Open questions

- One document per book with chapters underneath, or one per chapter? This doc
  assumes one book, many chapters.
- A paid plan with our key included, or free with a limit? Not decided.
