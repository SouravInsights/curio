# Books

How Curio reads books. Read this before touching anything book-related.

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

`@firecrawl/anydoc` turns an EPUB into markdown on the server. It reports typed
errors (`encrypted`, `unsupported`, `needsOcr`) that we show to the reader.

If chapter boundaries from the markdown do not match the EPUB spine, switch this
one function to `@lingo-reader/epub-parser`, which reads the spine directly.

### What ships first

EPUB. Not PDF.

- EPUB carries its own chapters, order and metadata, so parsing is deterministic.
- It is the format most downloaded books are in.
- PDF quality depends on scans, columns and tables, and needs a hosted parser for
  the hard cases. Build it after the reader works.

PDF comes later: local by default, with an optional hosted parse for anyone who
brings a key.

### The reader

- table of contents from the chapters
- position kept per book
- the reader's highlights for this book
- the existing typography controls
- full-text search over the book

## Part 2: Help while you read

Import runs no model. Nothing is embedded or summarized when a book is added.

Help is per chapter. A chapter fits in a model's context, so the chapter goes in
the prompt and the answer comes back. Most help needs no search.

| The reader asks | What happens |
| :--- | :--- |
| summarize this chapter | the chapter goes in the prompt |
| explain this passage | the passage and its chapter go in the prompt |
| quiz me on this chapter | the chapter goes in the prompt |
| what is this book's argument | the chapter summaries made so far |
| find what I have read about X | search |

### Search

Full-text search over books is always on and needs no model.

Semantic search needs vectors. It is one vector per chapter, not per paragraph:
about 20 per book instead of 1,500. It is built only for books the reader has
opened, and only when asked for.

## Keys

Curio ships a default key and cheap models. A reader who brings their own key
uses it instead.

| Job | Default | Own key |
| :--- | :--- | :--- |
| Convert an EPUB | ours, on the server | not needed |
| Convert a hard PDF (later) | ours, on the server | a hosted parser |
| Chapter help | our key, a cheap model | OpenRouter, OpenAI, Anthropic, a local model |

Every model call goes through `kb/model.ts`, which reads one key. It becomes one
function that resolves the key and model per request: the reader's if they have
one, ours if not. Keys are stored encrypted and never logged.

## Build vs use

| Job | Who |
| :--- | :--- |
| Read an EPUB | `@firecrawl/anydoc` |
| Split text | `@langchain/textsplitters` |
| Store chapters, render the reader, anchor highlights | us |
| Put a chapter in a prompt | us |
| Find a cited line | us |

## Code changes

| Change | For |
| :--- | :--- |
| Upload route: the app takes a file, not a URL | Part 1 |
| One converter function: file in, chapters out | Part 1 |
| `book_sections` table: one book, many chapters | Part 1 |
| Reader book mode: table of contents, position | Part 1 |
| Key resolution per request in `kb/model.ts` | Part 2 |
| "Ask about this chapter" | Part 2 |

## Phases

| Phase | What | AI |
| :--- | :--- | :--- |
| 1 | Upload an EPUB, convert it, store chapters, read it with a table of contents | no |
| 2 | Ask for help on a chapter | yes |
| 3 | Import Kindle and Readwise highlights, with or without the text | no |
| 4 | PDF, local by default, hosted with a key | optional |
| 5 | Semantic search over chapters | yes, optional |

## Open questions

- One document per book with chapters underneath, or one per chapter? This doc
  assumes one book, many chapters.
- A paid plan with our key included, or BYOK only? Not decided.
