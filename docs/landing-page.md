# The Curio landing page

The plan, in plain words. What the page shows, why each choice was made, the
copy, and what we need to build. Read top to bottom.

## The one idea

Reading evaporates. You read a great essay on Tuesday; two weeks later it's
gone — not just the page, the part of it that was supposed to stay with you.
Every read-it-later app solves the keeping; none of them solve the *vanishing*.
Curio's bet is that the value of reading is what's still there in a month: so
it keeps everything you read, and puts an agent beside it that never forgets a
line of it.

So the page performs forgetting before it argues against it. Not with a claim
under a screenshot — with a passage that loses its words while you look at it,
and three marked lines that stay.

## v5 (this revision)

v4 was a clean but generic page: a centered hero, a Bootstrap-shaped bar with
a centered link list, a framed screenshot with a caption under every section,
and the same "headline → paragraph → plate" rhythm nine times. It read as a
template doing more than the product needs. v5 makes deliberate choices:

- **The chrome is a mark and a way in.** No centered link list, no full-width
  strip. The sections are reached from ⌘K, the same way the app is. It is bare
  over the hero and materialises as the page scrolls under it.
- **The hero is a page you watch forget itself.** The opening line is set as
  the headline and stays; the passage under it loses its words. Left-aligned,
  at reading size — the product performed, not described.
- **One container, one left edge.** Every block — hero, prose, plate, split —
  starts at the same spine. The prose is capped at a 680px measure; the empty
  right is the page's air, not an accident.
- **No captions.** A screenshot that needs a line under it is a screenshot
  that was not composed. The plates are borderless and large; the copy carries
  the meaning.
- **Two composition types, not one.** A section is either a *plate* (a wide
  capture under the prose) or a *split* (copy on one side, the product on the
  other, alternating sides). No fake UI, no feature tiles, no glyph boxes.
- **Modern sans, one voice.** Geist for headlines and body, its own mono for
  labels and keys. The app keeps Inter.

## What a visitor sees, top to bottom

1. **Hero — a page that forgets itself.** "Most of what you read will leave
   you." The passage begins: it loses its unmarked words seconds in; the
   pointer stills words within its reach; the three marked lines stay gold; the
   caption lands: "Read forty pages. Keep three lines. That is the whole
   point." Then the statement and two ways in. Reduced motion: the words are
   simply already there, marks and all.
2. **The shelf** — the widest plate, then four sources as a ledger of rows.
3. **The reader** — a full-bleed band across the fullscreen reader, then the
   real keymap as caps in a ruled strip.
4. **The morning** — the live clock line ("It's 21:47 where you are. At 08:00
   this morning, in Asia/Kolkata, this was waiting.") into "It speaks first.",
   with the briefing plate beside it.
5. **Beside you** — the Ask screen beside "Every answer is a passage"; then the
   co-reader plate and the line about what agrees, extends, contradicts.
6. **Memory** — "Highlighting is the easy half. Remembering is the point." The
   live recall card runs the app's review loop (cover → reveal → grade → back
   in the queue).
7. **Sharing** — "A line worth keeping is worth sending." The share studio
   plate, then "Shared, not fed." and the three rules beside the Discover
   plate.
8. **Developers** — logos, one recorded `curio ask` in a small terminal (typed
   once per view), and the skills line.
9. **Manifesto** — three paragraphs, no drop cap.
10. **The ending** — "Your marks from this visit": the sentences the visitor
    kept, as cards, plus the ask. Empty: the hero's three kept lines return.

## The hidden mechanics

- **Highlight anywhere → Keep this → the real quote studio**; marks in
  localStorage surface at the ending.
- **⌘K palette / ? sheet / t theme.** The page binds four keys; the script
  guards against firing while a real dialog owns the keyboard.
- **The recall card runs the app's review loop live**, faces flipped on the y
  axis; reduced motion swaps instantly.
- **The terminal replay types once** when it enters view.

## The rules that outlive the design

- The page uses the app's tokens — gold is attention and memory
  (`--favorite`), never decoration; surfaces come from the same ladder; Geist
  is the landing's voice, the system mono is labels and keys; the app stays
  Inter.
- One container (`--l-wrap`), one measure (`--l-measure`). A new section picks
  a composition (plate or split), not a new width.
- Motion is the system's curves and durations; scenes are functions of state
  written as classes/CSS vars; reduced motion gets a complete, calm page —
  words already there, marks already drawn.
- Plates are real captures, borderless, boxes reserved by aspect-ratio — no
  layout shift. First plate eager, the rest lazy. Masters live in
  `brand/shots/`, web copies in `apps/web/public/curio-shots/`; see
  [`brand/README.md`](../brand/README.md).
- "Everything the page claims is shipped and named the way the app names it,"
  including the keymap strip (`lib/shortcuts.ts` is the source of truth; keep
  them in sync).

## Open questions

1. **Price.** Still unknown; CTA small print avoids the claim.
2. **Sign-up friction.** Email+password only; Google/magic link would lower
   hero friction — worth deciding.
3. **Testimonials.** None exist; the section stays off the page.
4. **Self-hosting.** Say it publicly only if it's a promise we keep.
5. **OG image.** Not yet: needs the three-card composition on the evaporation
   field (1200×630).
