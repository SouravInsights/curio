# Books

How Curio should read books, and why books need their own path through the code.
Read this before touching anything book-related.

## What we want

Curio reads articles well. We want the same for books:

- bring the books you already own into Curio
- read them in the same calm reader, with chapters
- keep your highlights and notes
- let the agent search the book and cite a line

Close to Kindle. Close to Readwise Books. We are not selling books. You bring
your own.

## A book is three separate things

Keeping these apart is the whole design.

| Part | What it is | Where it lives today |
| :--- | :--- | :--- |
| The text | the words of the book | `documents.markdown` |
| The structure | chapters, parts, sections | nowhere yet |
| Your marks | highlights, notes, your position | `annotations`, `read_progress` |

The text and the marks can come from different places, and can arrive at
different times. A book can have your highlights and no full text, and that is a
valid state. This is the only way to support a book bought on Kindle, where you
can legally bring the marks but not the text.

## Why a book is not an article

| | Article | Book |
| :--- | :--- | :--- |
| Size | a few thousand words | 50,000 to 500,000+ |
| Structure | one flow | chapters and sections that matter |
| Format | an HTML page | EPUB, PDF, DOCX, or a Kindle file |
| Source | a URL we fetch | a file you own |

Three things follow from this:

- There is no page to fetch. A book is a file, not a link.
- Do not load a whole book into the reader or the browser cache at once. Load a
  chapter.
- Do not reuse the article chunker as it is. Book text is an order of magnitude
  larger, and it has real structure that must be respected, not flattened.

## The honest part about Kindle

Three facts, verified in 2026. They decide the design.

1. Amazon has no public API for your Kindle library or your highlights. The
   cloud notebook at `read.amazon.com/notebook` is a web page with no export
   button. Readwise does not use an API either; it scrapes that page with a
   browser extension.
2. Amazon removed "Download & Transfer via USB" in February 2025. You can no
   longer download the books you bought to a computer from Amazon.
3. Purchased Kindle books are locked with DRM. Removing that DRM is illegal in
   the US (DMCA 1201). Curio must not do it, and will not.

So for a paid Kindle book we can bring the **marks**, and we cannot bring the
**text**. Curio should hold the highlights, make them searchable, and offer to
add the text later if you have a DRM-free copy. When the text arrives, the marks
find their place on the page by matching the quoted sentence.

What we can bring:

| From | What you get | How |
| :--- | :--- | :--- |
| My Clippings.txt | highlights from one device | file upload or CLI |
| Readwise | highlights, all books | CSV or API export |
| Kindle notebook | highlights, one book at a time | the export Amazon already offers |
| A DRM-free EPUB | the full text | file upload or CLI |
| A PDF | the text | file upload or CLI |

Two gotchas worth knowing: highlights of sideloaded personal documents do not
sync to Amazon's cloud, and publishers cap cloud exports at roughly 10% of a
book.

## Pick the best tool, not the first one

The rule: for every hard job, find the best tool that exists, then wire it in. We
are free to add any dependency or service the job needs. What we do not do is
write the parser, the reader for a file format, or the chunker ourselves. Those
are solved problems, and a home-made version will be worse and cost more to keep.

The constraint is the job, not what is already installed.

### The hard jobs and the field

**PDF to text.** This is the hard one. A PDF stores where marks landed on a page,
not what the text means or what order it is in. Tables are text at coordinates. A
scan has no text until OCR runs.

| Option | Type | Notes |
| :--- | :--- | :--- |
| Docling | self-host, MIT | IBM. Many formats, OCR, tables. Runs on CPU. Python, or a container. |
| MinerU | self-host | 86.47 (CPU) and 95.75 (GPU) on OmniDocBench v1.6. Python. |
| PaddleOCR-VL | self-host | Top of OmniDocBench v1.6 at 96.34. Apache 2.0, 0.9B. Needs a GPU. |
| Marker | self-host | Fast. Its weights licence excludes companies over $5M, personal use is fine. Python. |
| LlamaParse | hosted | Cheapest layout-aware service. Official TS SDK. Free credits, free re-parse within 48h. |
| Mistral OCR 4 | hosted | $4 per 1,000 pages, $2 batched. 170 languages. Official TS SDK. |
| Reducto | hosted | Best on the hardest documents. Expensive. |
| Firecrawl Parse | hosted | We already hold a key. Reached through anydoc. |

**EPUB and DOCX to text.** These formats carry their own structure, so conversion
is deterministic and cheap. Do it locally, with no page cost and no upload.

| Option | Notes |
| :--- | :--- |
| `@firecrawl/anydoc` | Rust core with Node bindings. EPUB and DOCX to markdown. Typed errors. |
| `@lingo-reader/epub-parser` | Reads the EPUB spine, so chapter boundaries are exact. |

**Splitting text.**

| Option | Notes |
| :--- | :--- |
| `@langchain/textsplitters` | Stable and structure-aware. Needs `@langchain/core`. |
| Chonkie | The fastest, and table-aware. The TypeScript port is early. |

### What we pick, and why

- **EPUB and DOCX: `@firecrawl/anydoc`, local.** The structure is explicit, so
  local conversion is exact and free. No page cost, no upload, works offline.
- **PDF: LlamaParse, hosted.** PDF needs judgement, and LlamaParse is the
  cheapest credible service, has an official TS SDK, and has a free tier. Keep it
  behind one function so we can swap it.
- **Chapters: the EPUB spine** if the converted headings are not exact.
- **Splitting: `@langchain/textsplitters`.** Move to Chonkie when its TypeScript
  port is stable.

### Swap cost is one function

If a benchmark says another tool is better, the change is one function. That is
cheap on purpose. The alternatives:

- **Mistral OCR 4** is cheaper than LlamaParse and has a TS SDK.
- **Self-hosted Docling or MinerU** removes the per-page cost, at the price of
  running a Python service.

### Test on real books before we commit

Benchmarks disagree, and vendor numbers are self-reported. Before we lock a PDF
parser, run four of your own books through two or three candidates and compare:

- a clean EPUB
- a text PDF
- a scanned PDF
- a two-column PDF

That is the only honest way to choose.

### What we still build ourselves

One small piece. After a tool splits the text, we find where each part starts in
the source, so a citation can point to a line. That is the product. Everything
else is a dependency.

Converters report typed failures we can show the reader: `needsOcr` for a scan,
`encrypted` for a locked file, `unsupported` for a format no tool knows. On any
of those, record the file and move to the next one. Do not invent a fallback
parser.

## Two tracks

The text and the marks travel separately.

```mermaid
flowchart TB
    subgraph TEXT["The text"]
        A["EPUB / DOCX"] --> C1["anydoc (local)"] --> M["markdown"]
        B["PDF"] --> C2["LlamaParse (hosted)"] --> M
    end
    subgraph MARKS["Your marks"]
        D["My Clippings.txt"] --> G["markdown highlights"]
        E["Readwise"] --> G
    end
    M --> S["split into chapters"]
    S --> DB[("book + its chapters")]
    G --> ANN[("annotations")]
    DB --> R["the reader"]
    ANN --> R
```

## How a book moves through Curio

```mermaid
flowchart LR
    U["you pick a file"] --> CV["convert to markdown<br/>anydoc (EPUB, DOCX) or LlamaParse (PDF)"]
    CV --> SP["split into chapters"]
    SP --> ST["store the book and its chapters"]
    ST --> UN["summarize each chapter"]
    UN --> RD["read it, chapter by chapter"]
    RD --> HL["highlight and note"]
```

## What has to change in the code

Two things. Neither is optional, because the article path cannot carry a book.

### A place to store chapters

Today a document is one markdown blob, and the reader loads all of it. A book is
too big for that. Add one table, `book_sections`: one row per chapter, holding
its title, its position, and its text. A book stays **one document** with many
sections, so search and the agent still see one book. The reader loads one
section at a time.

### A cheaper way to make a book searchable

Do not embed every paragraph of a book. That is thousands of vectors per book and
it makes the summary worse, because the model only reads the first few thousand
words anyway. Instead:

- embed **one summary per chapter**
- keep the chapter text in full-text search, so a rare name or a phrase still
  finds its line

The agent finds a book through its chapter summaries, then opens the chapter to
cite the exact line. Same citations as today, far less to store and pay for.

## The reader

A book needs what an article does not:

- a table of contents, built from the chapters
- where you are kept per book, not one number for the whole scroll
- a panel of your highlights for this book
- the typography controls we already have (font, size, width)

Everything else is the reader we already built: highlight, note, quote, cite.

## Phases

| Phase | What | Result |
| :--- | :--- | :--- |
| 1 | Add anydoc and LlamaParse. Convert an EPUB and a PDF to markdown. CLI only. | a book can be imported |
| 2 | Split into chapters, store them, add `book_sections` | a book has structure |
| 3 | Book mode in the reader: table of contents, position | a book reads well |
| 4 | Import Kindle and Readwise highlights as annotations, text or no text | your marks come in |

Phase 4 is independent of phases 1 to 3. A book with only highlights is still a
book.

## Open questions

- One document per book with chapters underneath, or one document per chapter?
  This doc assumes the first, because search and the agent should see one book.
- Does a chapter summary get embedded per chapter, or one book summary plus
  chapter text search? This doc assumes per chapter.
- Where do we put the original file, if anywhere? Text may be enough.
