<div align="center">
  <img alt="Curio" src="apps/web/public/curio-logo.png" width="84" height="84">
  <h1>Curio</h1>
  <p><strong>What you read should stay with you.</strong></p>
  <p>Curio is a quiet companion for your reading life, so the ideas that matter are there when you need them.</p>
  <p>
    <a href="https://heycurio.app">Live app</a> ·
    <a href="https://heycurio.app/docs">Docs</a>
  </p>
</div>

<p align="center">
  <img alt="The Curio library, with an open article and a highlight" src="brand/shots/edited/library.png" width="100%">
</p>

---

A book can change your mind. An essay can find you at the right time. A line can stay with you for years. Curio is where they stay: one calm place for everything you read, with an agent that does something useful with it every day.

No key to import, read or search. No account to start.

## Everything you read, in one place

- **Articles and newsletters** from a link.
- **Books.** EPUB arrives with its chapters, table of contents and cover. Read a chapter at a time, your place kept.
- **Your existing reading.** Browser bookmarks, Readwise exports, Kindle clippings, markdown and text files.
- **Your own email address for newsletters.** Subscribe with it and each issue lands in your library instead of your inbox. Forward anything the same way.
- **Download it all** whenever you want: the text, your notes and your highlights.

## No account. No setup. Just read

- Open Curio in your browser and start saving articles and highlights.
- It works offline. Articles you have opened, your highlights and your notes are ready with no connection.
- Make an account when you want your library to sync across devices, use the agent, and follow other readers.

## Read, mark, remember

- **A reader with no chrome.** Focus mode, paper, columns and margins, and everything one key away with `⌘K`.
- **Highlights and notes that stay put.** Marks anchor to the line, so they survive a re-read, and you can search your marks, not just the articles.
- **Send the line.** Turn any highlight into a post, a story or a square, as an image with the quote and its source attached.
- **Review.** Spaced repetition brings a highlight back on a schedule. Again, Hard, Good or Easy sets when.
- **Topics.** Browse everything you have read by subject.

## Ask. Check the source.

- **Answers beside the article**, pointing to the exact lines they used.
- **Ask across the whole library.** "What have I read about keeping software simple?" comes back with the passages to prove it.
- **Ask for a way to read.** A triage of the pile, a quiz, a brief on one piece, connections across your library, a book review, or a recap of your reading.
- **The agent never reads for you.** It does not replace the article with a summary, and it can only cite what is in your library. The last step is yours.

## It works whether or not you ask

- **Today.** One piece to read and one highlight to remember, ready at your hour and emailed to you if you want.
- **Triage.** It clears the pile with you, one piece at a time: what it is, why it is worth your hour, and why it might not be. Keep or skip, your call.
- **Scout.** "Find me good writing on X" and it searches the web, reads what it finds, and puts the best few in your pile, ready to cite.
- **It reads your taste.** The more you read, the better it knows what to bring you next.

## Reading together

- **Publish a reading list.** A finished set of pieces in reading order, with your notes, on a public page anyone can open and save into their own library.
- **Discover and follow.** Find a reading list, save it, and follow the person whose taste led you there. Their new lists show up under Following, and nothing else from their library is ever visible. No ranked feed.
- **See what other readers marked.** A line someone else stopped at carries a faint mark and a count, because you are not the only one it caught. Names appear only for readers who chose a handle, and one switch turns the layer off.

<p align="center">
  <img alt="Reading lists in Discover, with a reader's list open and Save to my library" src="brand/shots/edited/discover-reading-lists.png" width="100%">
</p>

## Share privately

- **Send to one reader, or to a link.** Send a list, or a single book or article, to a reader by name, or to anyone you give a private link to. No account is needed to read what you send.
- **Nothing lands until they accept.** It waits quietly in their **Shared with you**. Their library is theirs until they choose.
- **A shared book arrives whole.** Chapters, table of contents and cover, not a link to somewhere else.
- **Take it back any time.** Revoke the link and it stops working. The list and its pieces stay yours.
- **Your library stays yours.** It is never readable by another reader. Everything social is a thing you chose to publish or share.

## Connect your other tools

The same library, open to the tools you already use. Search it, quote it, and add to it.

<p align="center">
  <a href="https://heycurio.app/docs/connectors/claude"><img src="apps/web/public/logos/claude.svg" height="20" alt="Claude" title="Claude"></a>&nbsp;&nbsp;
  <a href="https://heycurio.app/docs/connectors/chatgpt"><img src="apps/web/public/logos/chatgpt.svg" width="20" height="20" alt="ChatGPT" title="ChatGPT"></a>&nbsp;&nbsp;
  <a href="https://heycurio.app/docs/connectors/local"><img src="apps/web/public/logos/gemini.svg" height="20" alt="Gemini" title="Gemini"></a>&nbsp;&nbsp;
  <a href="https://heycurio.app/docs/connectors/local"><img src="apps/web/public/logos/cursor.svg" width="18" height="20" alt="Cursor" title="Cursor"></a>
</p>

<p align="center">
  <strong>Let what you read leave something behind.</strong><br>
  <a href="https://heycurio.app">Start reading</a>
</p>

## For developers

```bash
cp .env.example .env          # DATABASE_URL + a model key
bun install
bun run db:migrate            # create the schema
bun run dev                   # the app + API
bun run cli -- import <path>  # import a reading list or bookmarks
bun run mcp                   # point Claude Code, Cursor or pi at the library
```

- **API docs.** [api.heycurio.app/docs](https://api.heycurio.app/docs/). Every route, generated from the schemas, so the reference cannot drift from what the API accepts.
- **Guides.** The [docs site](https://heycurio.app/docs) covers connecting an agent, the CLI, and the tool set.
- **In the repo.** [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`imports`](docs/imports.md) · [`harness`](docs/harness.md) · [`deployment`](docs/deployment.md) · [`design`](docs/design.md) · [`local-first`](docs/local-first.md)
