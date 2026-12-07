# Books

How Curio should let people read books. Read this before touching anything
book-related.

Two principles shape all of it:

1. **Reading a book must not depend on AI.** Import, read, highlight and search
   a book with no model and no keys.
2. **AI is help you ask for.** It runs on demand, per chapter, when the reader
   wants it. It never runs just because a book was imported.

Curio is free, and this plan is built so it can stay that way: sensible free
defaults, and any reader can plug in their own key instead.

## The boundary

There are two separate systems. Keeping them separate is the whole design.

| | Getting the book on the page | Helping you read it |
| :--- | :--- | :--- |
| What | parse the file, store it, render it | summarize, explain, ask, quiz |
| Runs | when the book is imported | when the reader asks |
| Uses AI | no | yes |
| Costs | server time | model tokens |
| Needs a key | no | yes, Curio's or the reader's |

Everything in Part 1 works with zero API keys. Everything in Part 2 is optional.

## Part 1: The book on the page

### What happens when you add a book

1. You drag the file into Curio in the browser.
2. The server converts it into chapters.
3. Curio stores the book and its chapters.
4. The reader shows it: a table of contents, one chapter at a time.

No model is called. Import is instant and free.

```mermaid
flowchart LR
    U["drag a file in"] --> CV["server converts it"]
    CV --> CH["split into chapters"]
    CH --> ST[("book + chapters")]
    ST --> R["read it in the reader"]
```

### What "free" means here

The conversion runs on Curio's server. There is no per-page fee, the way a
hosted parsing service charges. That is the whole meaning of free: no vendor
bill for reading your own book. It is not about your machine.

### What we use to convert, and why

**EPUB: `@firecrawl/anydoc`.** It turns the file into markdown on our server,
with no per-page cost, and reports clean typed errors (`encrypted`,
`unsupported`, `needsOcr`) so we can tell the reader what went wrong. One
library, one function.

If, when we test on real books, the chapter boundaries do not line up with the
EPUB's own spine, we switch that one function to `@lingo-reader/epub-parser`,
which reads the spine directly. The seam is one function, so the swap is cheap.

### What we support first

**EPUB only.** Not PDF, not yet.

Why:

- EPUB carries its own structure: chapters, order, metadata. Parsing it is
  deterministic and free. There is no OCR and no guessing.
- It exercises the whole reader (chapters, table of contents, position) with the
  least risk.
- It is the format most downloaded books are in.
- PDF is the opposite. Its quality swings from perfect to unusable depending on
  scans, columns and tables, so it needs the optional hosted-parser path. Do it
  once the reader is proven.

PDF comes next, and it will default to free local conversion, with an optional
better parse for anyone who brings a key.

### What the reader needs

- a table of contents, built from the chapters
- your position kept per book, not one number for the whole scroll
- a panel of your highlights for this book
- the typography controls that already exist
- full-text search over the book, which is free

## Part 2: Help while you read

### Nothing runs at import

We do not embed or summarize a book when it is added. Two reasons:

- You have not read it yet. Paying to understand a book you may never finish is
  waste.
- It is slow, and it would make adding a book feel heavy.

A book costs nothing until you ask it for something.

### Help is per chapter, and asked for

When you want help, you ask. A chapter is a few thousand words, which fits in a
model's context on its own, so most help needs no search at all. The chapter goes
in the prompt and the answer comes back.

| You want | What happens |
| :--- | :--- |
| "summarize this chapter" | the chapter goes in the prompt |
| "explain this passage" | the passage and its chapter go in the prompt |
| "what is this book's argument" | the chapter summaries you have made so far |
| "quiz me on this chapter" | the chapter goes in the prompt |
| "find what I have read about X" | the one job that needs search |

### The only part that needs embeddings

Cross-library search, "find everything I have read about attention", is the one
job that needs vectors. It is also the one we can defer.

When we build it, it is **one vector per chapter**, not per paragraph. A
300-page book is about 20 vectors instead of 1,500. It can be built lazily, only
for books the reader has opened, and only if they want it.

So books do not go through the article pipeline. They get full-text search for
free, and semantic search only when it is asked for.

## Staying free: bring your own key

Curio ships a default key and cheap models, so a reader who wants it to just work
gets a working product with no setup. A reader who wants to bring their own key
can, and everything is built so that is one setting, not a rewrite.

| Job | Default | Bring your own |
| :--- | :--- | :--- |
| Convert an EPUB | Curio, on the server, free | not needed |
| Convert a hard PDF (later) | Curio, on the server, free | a hosted parser key |
| Chapter help | Curio's key, a cheap model | OpenRouter, OpenAI, Anthropic, or a local model |

Today every model call goes through one file, `kb/model.ts`, reading one key. For
BYOK, that file becomes one function that resolves the key and the model for the
request: the reader's key if they have one, Curio's if not. Keys are stored
encrypted and never logged.

## What we build, what we use

We use a library for anything that reads a file format. We build only the parts
that are the product.

| Job | Who does it |
| :--- | :--- |
| Read an EPUB | a library (`@firecrawl/anydoc`) |
| Split text | a library (`@langchain/textsplitters`) |
| Store chapters, render the reader, anchor highlights | us |
| Put a chapter in a prompt | us |
| Find where a cited line is | us |

## The code changes

| Change | For |
| :--- | :--- |
| An upload route, so the app takes a file and not a URL | Part 1 |
| One converter function: file in, chapters out | Part 1 |
| A `book_sections` table: one book, many chapters | Part 1 |
| Reader book mode: table of contents, position | Part 1 |
| Key resolution per request in `kb/model.ts` | Part 2 |
| An "ask about this chapter" action | Part 2 |

## Phases

| Phase | What | AI needed |
| :--- | :--- | :--- |
| 1 | Upload an EPUB, convert it, store chapters, read it with a table of contents | no |
| 2 | Ask for help on a chapter, with Curio's key or your own | yes |
| 3 | Import Kindle and Readwise highlights, with or without the text | no |
| 4 | PDF, free on the server first, better with your own key | optional |
| 5 | Cross-library semantic search over chapters | yes, optional |

Phase 3 is independent. A book with only highlights is still a book.

## Open questions

- One document per book with chapters underneath, or one per chapter? This doc
  assumes the first, so search and the agent still see one book.
- Do we offer a paid plan with Curio's key included, or only BYOK? Not decided.
  The architecture supports both, so the decision can wait.
