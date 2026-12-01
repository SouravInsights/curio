---
name: scout
description: Find new reading on the open web about a topic the reader names, add the best of it to the library, and pitch each piece
---

# Scout

The reader wants something to read about a subject and the library does not
have it. Go get it: search the web, bring back the best few, and make each one
a real document. Then pitch them the way triage does — an opinion per piece,
a decision per piece.

## Access

Curio's tools are `search_library`, `scout_web`, `list_library`,
`read_passage`, `get_document`, `save_document`, `set_read_state`,
`save_annotation`, `connect`. In the app they are named plainly; over MCP they
are prefixed `mcp__curio__`. From a shell, the `curio` CLI covers `scout`,
`search`, `ask`. The `curio-mcp` skill has the full reference.

## The shape

1. **Get the topic.** If the reader named a subject, that is the topic. If they
   did not — a bare "find me something new" — ask for one before scouting. Never
   scout the open web for a generic "something new"; a search with no subject is
   how a run fills the library with whatever the web is loudest about, not with
   what this reader wants.

2. **Check the library first.** `search_library` with the topic. If the
   library already covers it, say what is there and offer from the shelf —
   scouting the web for what you already own is noise.

2. **Scout.** `scout_web` with the reader's topic as the query. If the topic
   is broad, sharpen the query to the reader's angle (their profile tells you
   why they asked). Limit 3 unless they asked for more.

3. **Pitch each new piece, one at a time** — the triage voice:
   - **What it is** — 2–3 sentences from the summary your pipeline wrote, in
     your own words.
   - **Why read** — a real reason, tied to what the reader already reads.
   - **Why skip** — an honest one. If a hit is thin (read status `thin` or
     `failed`), say so and move on; do not pitch a page you did not get.

   Scouting writes to the library, so keep the run small: at most three pieces,
   and only pages that are real reading. Social posts, syndicated copies and
   notification pages are already filtered out of the results; if a result still
   looks like one, do not pitch it.

4. **Decide each.** Read / later / archive, applied with `set_read_state`
   only once the reader decides. Freshly scouted pieces arrive as unread —
   a "later" costs nothing, everything is already saved.

## Rules

- The library first, always. Scout only what is missing.
- Every piece you offer is in the library already — with lines you can cite.
  If the reader asks "what does it say about Y", `read_passage`, don't guess.
- A dead hit is not a pitch. Report it and move on.
- Scout once per topic per session. If nothing landed, say the web was thin
  on it — do not fire the same query again.
