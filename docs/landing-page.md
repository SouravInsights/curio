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

So the page does not describe the product. It *performs* it. The hero reads the
page aloud and keeps the lines that matter, the way the app reads a piece and
keeps the line you mark.

## The approach (v6, a rewrite)

The earlier versions were the same shape as every product page: a centered
headline, a link list across a slab of a bar, and a framed screenshot with a
caption under it, nine times. This is a rewrite on the principles the blobbies
site runs on.

- **The hero is the product in motion.** The headline says itself; the passage
  is read sentence by sentence; the lines that matter take the mark and stay.
  Nothing is described that is not first done.
- **The type is small.** The body is 14px. The biggest text on the page is a
  statement at ~46px. The hierarchy is the *ratio* between them, not weight or
  colour — a 14px body against a 46px statement is a ratio of three and a bit,
  and anything closer reads as a page with no opinions.
- **One system.** One accent (the highlighter gold), one gutter (`--l-pad-*`),
  one gap (`--l-gap`), one elevation (a hairline cap plus an inner highlight),
  four curves. A value that is not in the system is a gap in the system, not a
  reason for a magic number.
- **Every scene is a function of state.** Scroll writes one number; CSS draws
  everything from it. So a scene runs backward exactly as it ran forward, and
  coming back to the top restores the hero to the state it was left in.
- **The bar is not a slab.** A row of floating things over the page, with a
  wash of the page's own colour fading out underneath, so the content scrolls
  behind the links rather than being cut by a bar.

## What a visitor sees, top to bottom

1. **The hero — a page that reads itself.** "Most of what you read will leave
   you." / *"Curio is where it stays."* The headline says itself word by word;
   the quiet line follows. Then the passage is read, sentence by sentence, and
   the three lines that matter take the gold mark while the rest stay quiet.
   The passage is legible from the first frame — only the colour and the mark
   change — so it can be read at any pace. On scroll the block blurs up and out.
   Reduced motion: everything is simply already in ink.
2. **The shelf** — a real list, not a screenshot: six pieces with bylines and
   reading times, filing in one at a time.
3. **The reader** — one tall scene. The column holds still while the scroll
   reads it, and the line worth keeping takes the mark.
4. **The morning** — the agent's own clock, and the day's two picks: one piece
   to read, one line to remember, each with the reason it was chosen.
5. **Memory** — the live review card: cover, reveal, grade, back in the queue.
6. **Sharing** — a line set as a card, the studio it came from, and the three
   rules of Discover, set plain.
7. **For agents** — the logos, one recorded `curio ask` typed once, and the
   reading skills, plain.
8. **The ending** — "Your marks from this visit": the sentences the visitor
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

- The page carries its own scale (`app/landing.css`), built on the same ideas
  as the app: neutral surfaces with a whisper of the accent's hue, one accent,
  and the reading as the only colour. The app keeps Inter; the landing reads in
  Instrument Sans, with Geist Mono for labels and keys.
- One gutter, one gap, one elevation, four curves. A new scene picks a
  composition, not a new number.
- Motion is a function of state written as CSS vars; reduced motion gets a
  complete, calm page — words already in ink, marks already drawn.
- Captures live in `apps/web/public/curio-shots/`; masters in `brand/shots/`.
  See [`brand/README.md`](../brand/README.md).
- The keymap strip is the app's own (`lib/shortcuts.ts` is the source of truth).

## Open questions

1. **Price.** Still unknown; the CTA avoids the claim.
2. **Sign-up friction.** Email+password only; Google/magic link would lower
   hero friction — worth deciding.
3. **Testimonials.** None exist; the section stays off the page.
4. **Self-hosting.** Say it publicly only if it's a promise we keep.
5. **OG image.** Not yet: needs the three-card composition on the mark field.
