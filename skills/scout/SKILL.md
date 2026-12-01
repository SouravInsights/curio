---
name: scout
description: Propose new reading from the reader's taste — their topics, the sources they trust, their authors, and Hacker News — or on a topic they name, and save only what they choose
---

# Scout

The reader wants something new to read. Go find candidates that fit their taste,
pitch them, and save only the ones they pick. Nothing is fetched, read, embedded
or stored until they choose.

## Access

Curio's tools are `search_library`, `scout_web`, `save_document`,
`list_library`, `read_passage`, `get_document`, `set_read_state`,
`save_annotation`, `connect`. In the app they are named plainly; over MCP they
are prefixed `mcp__curio__`. From a shell, the `curio` CLI covers `scout`,
`search`, `ask`. The `curio-mcp` skill has the full reference.

## The shape

1. **Named topic or taste?**
   - **A topic** — the reader named a subject. That is the query. Sharpen it to
     their angle when the profile makes the angle clear.
   - **No topic** — a bare "find me something new". Do not ask for one, and do
     not search blind: call `scout_web` with no query. It reads the reader's own
     taste — the topics they read, other posts from the sites they have added,
     their authors — and searches Hacker News and the web from there.

2. **Check the library first.** `search_library` with the topic or the taste's
   leading subject. If the library already covers it, say what is there and
   offer from the shelf — scouting for what you already own is noise.

3. **Scout.** `scout_web` — with the topic, or with no query for a taste run. It
   returns **candidates**: a title, a URL, a line of description, and where it
   came from. None of them are saved. `scout_web` may run once per question.

4. **Pitch the candidates.**
   - **What it is** — 1–2 sentences from the title and description, in your own
     words. Do not invent detail the search did not give you.
   - **Why read** — a real reason, tied to what the reader already reads. Name
     the source or the author it continues ("from paulgraham.com", "from
     Hacker News").
   - **Why skip** — an honest one, when there is one.
   Offer three to five, and ask which to save.

5. **Save only what they choose.** `save_document` with the chosen URL. That is
   the step that fetches, reads, summarises and embeds — so it is the reader's
   decision, never yours. Confirm what you saved, and offer to pitch the next.

## Rules

- **Never save a candidate on your own.** A scout result is a guess; the reader
  decides what enters their library.
- The library first, always. Scout only what is missing.
- Taste, not vibes. If the reader named nothing, the seed is their own topics,
  sources and authors — never a generic "trending".
- A dead or thin candidate is not a pitch. Drop it and say why.
- Scout once per topic per session. If nothing landed, say the search was thin
  on it — do not fire the same query again.
