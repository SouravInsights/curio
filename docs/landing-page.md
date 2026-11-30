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

## v4 (this revision)

v3 was an editorial essay in a serif voice with a lot of furniture: folio
numbers, gutter asides, grain, a drop cap, word-by-word narration, eleven
framed screenshots, offset prints. It read as a template doing more than the
product needs. v4 keeps the one thing that was ours and removes the rest:

- **Modern sans, one voice.** Geist for headlines and body, its own mono for
  labels and keys. The serif is gone; the page is a modern product page, not a
  magazine. Inter stays in the app.
- **One gesture, everywhere.** The gold highlighter — the product's own move —
  is the page's only signature. A headline draws its mark in as it arrives; the
  hero passage keeps three lines in it. One device, one meaning: this is what
  memory looks like.
- **Eight beats, no filler.** The "kept lines" section, the appearance plate,
  the highlights drawer, the second Discover print, and every gutter note are
  cut. Six plates, not ten. Copy is one or two sentences per beat.
- **Plates are borderless.** The captures already have their own depth; a
  frame on top of a photograph was double-framing. The box is reserved by
  aspect-ratio, so the page never shifts.

## What a visitor sees, top to bottom

1. **Hero — a page that forgets itself.** "Everything you read is leaving. /
   *Curio is where it stays.*" Two buttons. Below, the passage begins: sixty
   words, three marked gold. Seconds in, the unmarked words drift up and out;
   the pointer stills words within its reach; the marks sweep gold; the caption
   lands: "Read forty pages. Keep three lines. That is the whole point."
   Reduced motion: the passage is simply complete, marks gold.
2. **The shelf** — the widest plate, then six sources as a ledger of rows.
3. **The reader** — a 1280 band cut across the fullscreen reader, then the real
   keymap as caps in a ruled strip.
4. **The morning** — the live clock line ("It's 21:47 where you are. At 08:00
   this morning, in Asia/Kolkata, this was waiting.") into "It speaks first.",
   then the briefing plate.
5. **Beside you** — answers with proof: the chat card in type with its citation
   spans, the three edges (⌁ agrees · ⧉ extends · ≠ contradicts), then the
   co-reader plate.
6. **Memory** — "Highlighting is the easy half. Remembering is the point." The
   live recall card runs the app's review loop (cover → reveal → grade → back in
   the queue).
7. **Sharing** — "A line worth keeping is worth sending." The share studio
   plate, then "Shared, not fed." and the three rules beside the Discover print.
8. **Developers** — logos, one recorded `curio ask` in a small terminal (typed
   once per view), and three doors: MCP, CLI, public API. Skills line, plain.
9. **Manifesto** — three paragraphs, no drop cap.
10. **The ending** — "Your marks from this visit": the sentences the visitor
    kept, as cards, plus the ask. Empty: the hero's three kept lines return.

## The hidden mechanics

- **Highlight anywhere → Keep this → the real quote studio**; marks in
  localStorage surface at the ending.
- **⌘K palette / ? sheet / t theme.** Page binds four keys; the script guards
  against firing while a real dialog owns the keyboard.
- **The recall card runs the app's review loop live** (cover → reveal → grade →
  "back in the queue"), faces flipped on the y axis; reduced motion swaps
  instantly.
- **The terminal replay types once** when it enters view.

## The rules that outlive the design

- The page uses the app's tokens — gold is attention and memory
  (`--favorite`), never decoration; surfaces come from the same ladder; Geist
  is the landing's voice, the system mono is labels and keys; the app stays
  Inter.
- Motion is the system's curves and durations; scenes are functions of state
  written as classes/CSS vars; reduced motion gets a complete, calm page —
  words already there, marks already drawn.
- Plates are real captures, borderless, boxes reserved by aspect-ratio — no
  layout shift. First plate eager, the rest lazy.
- "Everything the page claims is shipped and named the way the app names it,"
  including the keymap strip (`lib/shortcuts.ts` is the source of truth; keep
  them in sync).
- Zero console errors is the bar (the session gate's own 401 handshake
  excepted). Smoke test: `node apps/web/scripts/curio-smoke.mjs` against a dev
  server.

## Open questions

1. **Price.** Still unknown; CTA small print avoids the claim.
2. **Sign-up friction.** Email+password only; Google/magic link would lower
   hero friction — worth deciding.
3. **Testimonials.** None exist; the section stays off the page.
4. **Self-hosting.** Say it publicly only if it's a promise we keep.
5. **OG image.** Not yet: needs the three-card composition on the evaporation
   field (1200×630).
