# Imports

Everything you read, from wherever it lives, normalized into one `documents`
row and one `passages` set. The pipeline after the import is identical for a
bookmark, an EPUB chapter, a newsletter issue and an essay.

## The contract

An adapter turns a file into documents; the pipeline does the rest.

```ts
interface ImportedDocument {
  kind: "article" | "newsletter" | "book" | "pdf" | "note" | "video" | "thread" | "other";
  externalId: string;      // `<source>:<id>` — identity within the library
  url?: string;            // present when the text must be fetched
  title?: string;
  author?: string;
  markdown?: string;       // present when the text is already known
}
```

Two paths, decided by whether `markdown` is set:

- **Fetch** (a bookmark, a reading-list URL): stored as `kind` + URL, then
  `get → read` fetches and extracts the page.
- **Direct** (an EPUB, a Kindle clip, a markdown file): the text is already in
  hand, so `understand → chunk → embed` runs and the network is never touched.

Dedupe is `(library_id, external_id)`, enforced by the database. Import a list
twice and it is a no-op; a bookmark that is also an article stays one row.

## Sources

| Source | Kind | Identity | Status |
| :--- | :--- | :--- | :--- |
| Drop a URL (on-site or `curio import`) | article | normalized URL | built (single URL) |
| Browser bookmarks (Netscape HTML) | article | normalized URL | **built** |
| Readwise CSV (articles + books) | article / book | URL or title | **built** |
| Kindle `My Clippings.txt` | book | title | **built** (own text) |
| Markdown / text files | note | file label | **built** (own text) |
| RSS / Atom feeds | article | entry URL | next (a fetch loop over `get`+`read`) |
| Instapaper / Pocket / Raindrop CSV | article | normalized URL | next (same parser as Readwise) |
| Newsletter by email (the agent's own address) | newsletter | `newsletter:<message_id>` | **built** — the `curio inbox` poll reads the AgentMail mailbox, the body takes the same `read` seam as a page |
| EPUB | book | OPF identifier | next (chapter → passage, TOC in `heading`) |
| PDF | pdf | file hash / DOI | next (text layer → markdown) |
| Browser extension / share sheet | article | normalized URL | next (POST to `/api/import`) |

Each "next" row is a parser plus an `addDocument` call — the schema, the
pipeline and retrieval already accept the result. Nothing downstream changes.

## The agent's inbox

The newsletter row deserves a paragraph, because it is not a file the reader
hands over. The agent owns an email address (an AgentMail inbox), and
`curio inbox` — a poll, or a `--watch` loop the Sprite runs as a service —
files every new message itself. The deployment source of identity is
AgentMail's `message_id`, not the RFC `Message-ID` header: the list endpoint
returns the former for free, and fetching the latter costs one request per
message. Both are stable and unique per message; the cheap one wins, and the
spec above says which.

The body — AgentMail's `extracted_html`, stripped of quoted reply history —
goes through the same `readPage` seam a web page takes, so a newsletter issue
and an article end as the same shape: markdown, passages, one summary vector.
`sourceHandle` holds the sender's address, so "everything Slow Boring sent" is
one filter.

Two exceptions to the file-everything rule, both in `services/inbox.ts`: a
`Fwd:` subject from the reader is filed like any other reading, but a plain
email *from the reader* is a question — the agent answers it by reply, and
the exchange stays in the mailbox. The answer is not reading, so it is not in
the library; only a hidden dedupe record marks the mail as answered. And mail
Agent Armor flags for review is held: never filed, never answered, because an
inbox-fed agent prompt is exactly where an injection would arrive.

## Why the shape is source-agnostic

A link-shaped schema does not survive a book: `url_key` as the identity, a
table recording the intake, a health ladder watching URLs die. So:

- identity is `(library_id, external_id)`, and a URL is one kind of external id;
- the `external_id` prefix names where a document came from (`bookmarks:`,
  `readwise:`, `kindle:`), as data, not as schema;
- `kind` carries what the reading is;
- the health ladder is a web concern and runs only for rows with a URL.

## Books and highlights

A book is two things: its text (passages, so the agent can search and cite it)
and your marks (annotations). Kindle and Readwise exports today carry the marks;
the book text arrives with an EPUB or is fetched from the landing page.

Highlights are anchored by `quote + prefix + suffix + occurrence`, the same
mechanism the reader uses, so a re-read that changes the text does not lose a mark
— it marks it `stale`. A Kindle location is not a character offset, so an
imported highlight re-finds its `startLine` by matching its quote against the
book's markdown.

## Adding a source

1. Write a parser in `src/imports/parsers.ts` returning `ImportedDocument[]`.
2. Wire the extension or a command in `src/harness/cli.ts`.
3. Run `curio import <file>`.

That is the whole surface. If the source is a sync (RSS, a mailbox) rather than a
file, the only extra is a loop.
