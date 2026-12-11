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

## Where books goes

The layout, naming and component conventions are in `ARCHITECTURE.md`. Books adds
one domain and one adapter to them:

| File | Job |
| :--- | :--- |
| `adapters/convert.ts` | call anydoc, return markdown or a typed error |
| `books/metadata.ts` | read an EPUB's own byline and cover image |
| `books/covers.ts` | store and load a book's cover |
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

A desktop takes the file dropped anywhere on the window, and the whole window is
the target while it is over. The command palette, from the library's `+` or on
its own, opens the import surface: a drop zone and a file picker, which is the
way in without a mouse.

```mermaid
flowchart LR
    U["drag a file in"] --> CV["server converts it"]
    CV --> CH["split into chapters"]
    CH --> ST[("book + chapters")]
    ST --> R["read it in the reader"]
```

Conversion runs on our server, so there is no per-page fee.

### The converter

One module, `adapters/convert.ts`: a file in, markdown out, or a typed reason.
It uses the `@firecrawl/anydoc` library, not its CLI, so conversion runs
in-process. `books/chapters.ts` splits that markdown into chapters.

The installed anydoc (0.2.5) reports `needsOcr` for scanned pages but exposes no
hosted-OCR option, so the phase 4 fallback calls Firecrawl Parse directly with
the key Curio already holds.

### The byline and the cover

Conversion keeps the words and drops everything printed on the jacket. So
`books/metadata.ts` opens the file a second time with
`@lingo-reader/epub-parser` and reads what the markdown lost: the title the book
gives itself, the author, the publisher, the year, the language, the ISBN, and
the cover image. Cover resolution follows the three conventions the format grew:
the EPUB 3 `cover-image` manifest property, the EPUB 2 `<meta name="cover">` id,
then the guide's `cover` page — a page is opened and its one `<img>` read. A
filename that says "cover", then the first image, are the last resort.

The image is stored in `book_covers`, one row per book, and served from
`GET /api/v1/documents/:id/cover`. The library feed carries only `has_cover`, a
boolean, so a list pull is never an image transfer. A book the parser cannot
open, or one that carries no cover, imports with the title from its text and a
cover drawn from the title in the list — the same book always wears the same
colour, so a coverless shelf does not read as broken.

The parser unpacks a book's images to a scratch directory as a side effect of
initializing. That directory is temporary and removed before the import returns.

Chapter boundaries come from the converted markdown, not the spine. anydoc
returns one markdown blob and cannot convert HTML, so reading the spine would
mean converting each page with a second converter. The spine is also a page list
rather than a reading list: on the books tried it carries the cover, the title
page, the dedication and the contents page, so it needs the same filtering the
markdown does.

Tried on six real books (five Project Gutenberg, one bought). The chapters are
at `#` in some and `##` in others, and a converted book prints its own title two
or three times — the cover, the title page, and often truncated the second time.
So the level is not assumed: it is the shallowest level that repeats once the
level that is only the book's name is set aside. Before that rule, five of the
six collapsed to two chapters.

The reader still shows whatever front and back matter the file carries. A page
with no prose on it — a title page, a by-line, an edition note — is dropped,
since nothing is read on it however it is titled. What stays is whatever is
written out in full: a Project Gutenberg file keeps its own terms page at the
front and its licence at the back. Both are prose, so telling them apart from a
chapter means guessing, and that guess can throw away a real one.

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

Re-converting a book can shift its text: a new converter version, or a change to
the chapter split. Two rules keep marks:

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
| An EPUB's cover and byline | `@lingo-reader/epub-parser` |
| Chapter boundaries | a markdown parse (`mdast`), so a `#` in a code block is not a chapter |
| Split a long chapter for the model | `@langchain/textsplitters` |
| Store chapters, render the reader, anchor highlights | us |
| Put a chapter in a prompt | us |
| Find a cited line | us |

## Staying modular

Every outside service sits behind one module with one job. Code outside the
module never names the vendor, so a swap changes that module and nothing else.

| Seam | Job | Today | Could become |
| :--- | :--- | :--- | :--- |
| `adapters/convert.ts` | file in, chapters out | anydoc | epub-parser, a hosted parser |
| `books/metadata.ts` | an EPUB's cover and byline | epub-parser | a metadata service |
| `adapters/model.ts` | text in, text out | OpenRouter | OpenAI, Anthropic, a local model |
| `documents/store.ts` | store and load a document | Postgres | unchanged |

Build a seam only for something we may swap. Everything else stays direct.

## Code changes

| Change | For |
| :--- | :--- |
| Upload route: the app takes a file, not a URL | Part 1 |
| One converter function: file in, chapters out | Part 1 |
| Read the EPUB's cover and byline, store the cover, serve it | Part 1 |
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
