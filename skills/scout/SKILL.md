---
name: scout
description: Find new reading from the reader's taste — their topics, the sources they trust, their authors, and Hacker News — or on a topic they name, then pitch each piece
---

# Scout

The reader wants something to read. The library does not have it. Go get it
without guessing: read their taste from what they already keep, search Hacker
News and the open web from that, bring back the best few, and make each one a
real document. Then pitch them the way triage does — an opinion per piece, a
decision per piece.

## Access

Curio's tools are `search_library`, `scout_web`, `list_library`,
`read_passage`, `get_document`, `save_document`, `set_read_state`,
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
     their authors — and searches Hacker News and the web from there. This is the
     default the reader expects.

2. **Check the library first.** `search_library` with the topic or the taste's
   leading subject. If the library already covers it, say what is there and
   offer from the shelf — scouting for what you already own is noise.

3. **Scout.** `scout_web` — with the topic, or with no query for a taste run.
   Keep the run small: at most three pieces unless the reader asked for more.
   The results already exclude social posts; prefer the ones that came from the
   reader's own sources or from Hacker News, and say which, so the pitch carries
   where it came from ("from paulgraham.com", "from Hacker News").

4. **Pitch each new piece, one at a time** — the triage voice:
   - **What it is** — 2–3 sentences from the summary your pipeline wrote, in
     your own words.
   - **Why read** — a real reason, tied to what the reader already reads. Name
     the source or the author it continues.
   - **Why skip** — an honest one. If a hit is thin (read status `thin` or
     `failed`), say so and move on; do not pitch a page you did not get.

5. **Decide each.** Read / later / archive, applied with `set_read_state`
   only once the reader decides. Freshly scouted pieces arrive as unread —
   a "later" costs nothing, everything is already saved.

## Rules

- The library first, always. Scout only what is missing.
- Taste, not vibes. If the reader named nothing, the seed is their own topics,
  sources and authors — never a generic "trending".
- Every piece you offer is in the library already, with lines you can cite.
  If the reader asks "what does it say about Y", `read_passage`, don't guess.
- A dead hit is not a pitch. Report it and move on.
- Scout once per topic per session. If nothing landed, say the search was thin
  on it — do not fire the same query again.
