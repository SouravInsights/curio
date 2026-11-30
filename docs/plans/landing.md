# The landing

The product is the landing page: an anonymous visitor gets Curio itself before
an account, and the account is an addition to that rather than the price of
seeing it. This is how that works, and what is still missing.

## The problem

An empty product is the worst possible landing page, and `/` used to be a
sign-in card. So the question was never "should the product be the landing"; it
was what the product shows someone with nothing. The answer is Discover: the
room other readers already filled.

## A guest is an identity

`LocalProvider` opens `curio-guest`: the same IndexedDB shape a signed-in reader
gets, with no sync target, so marks, read state and picks are local truth. The
whole app runs before anyone signs up because everything it reads is local.

## Reading is public

A guest can read a piece in Curio, not only click out to it. `POST
/api/v1/guest/read` runs the pipeline's get and read verbs on a link and returns
the markdown. Nothing is stored and no model is called. It is the one
unauthenticated fetcher in the API, so it is guarded and rate limited, and the
guard runs on every redirect hop rather than only the first URL.

A piece opened from a list detail gets a one-row local document
(`guestOpenPiece`) and the reader reads the body on demand; the metadata fills in
from the fetch. A signed-in reader keeps the source link, because their reader
needs the server pipeline.

## Everything is exposed, and the costly things are gated in place

No destination is hidden. The local surfaces (Discover, Library, Highlights,
Topics, the reader) work fully for a guest. The ones that need a server-side
library or a model call (Today, Search, Review, Ask, Settings) open too, and what
they are and why they need an account is said where the feature would be, with
one action. Sign-in is not the price of seeing the product; it is the price of
the parts that cost us something.

A guest's rail keeps everyone's order with Discover promoted to the front: that
is the room they arrived in and the reason they are here.

## The note

An account is not offered with "sync". A first reader has one device, and
syncing nothing is not a reason. The ask is a short note in the margin, signed
by the agent, and it names one of two true things: the reading is in this browser
only, or Curio cannot answer without a server-side library.

- **A note from Curio, not a banner.** A toast is a whisper and a full-width bar
  is a cookie notice, and neither is this product. Curio's whole vocabulary is
  the margin and the note in it, so the one place it asks for an account is a
  short note signed by the agent: the mascot is the author, and the copy is its
  voice. It sits at the foot of the list column on a desk, above the tab bar on
  a phone, and it stays there while a document is open.
- **Resolved from context, not fixed copy.** `resolveNudge` decides the line from
  where the guest is (`surface`) and what they have actually done (`items`,
  `marks`, `read`), and their own numbers are said back to them, so it is about
  their situation and not a slogan: *"5 saved, none read yet. Sign up and Curio
  takes them one at a time instead of all at once."*
- **A blocked action leads the note, and survives the dialog.** When the guest
  reaches for something an account is needed for (*Follow*, *Publish*), the
  dialog opens with that reason under its title, and the note takes the same
  subject. The dialog sits on top of the note, so the note's line is read once
  the dialog closes, not while it is up. Moving to another destination is what
  clears it, so the note never goes stale on an old action.
- **It stays.** The note is not tied to the reading: opening a piece, changing
  view, or picking another list does not make it vanish. *Not now* puts it away
  for the visit, and it is back next time. Plain dismissal, no escalating
  schedule. It is a small, true ask, so it does not slip away on its own.
- **A different line per destination.** Discover, Library, Highlights and Topics
  each say it their own way, because the stake is not the same in each. Gated
  destinations say nothing in the footer: their content is already the prompt, so
  there is one voice at a time.
- **A quiet persistent mark.** The rail's *Create an account* also carries a
  small dot while the guest has anything worth keeping, so the ask is on screen
  even after the note is put away.

## Signing in is a merge, not a gate

`migrateGuest` re-reads each picked list through the normal pipeline, adds every
other piece the guest opened or pasted by URL, then remaps their highlights onto
the account's document ids and syncs them. The guest stores are dropped only
after that returns, so a failure loses nothing and can be retried on the next
sign-in.

The public list page's *Add all N* works for a guest too: it saves into the guest
library, the same as Discover's button.

## What's left

In rough priority order.

1. **The migration is slow and can fail quietly.** It runs the full pipeline
   (fetch, summarize, embed) once per non-list piece, sequentially, while the
   reader waits on sign-up. Per-item failures are swallowed and the toast counts
   only highlights, so a guest can silently lose a couple of pieces. Run it in
   the background with progress, and count and report anything skipped.
2. **A shared browser has one guest store.** Guest data lives under a single
   `curio-guest` key, so two guests on one machine see each other's library, and a
   guest has no *start fresh*. A clear action in the guest menu would cover it.
3. **Guest reads are uncached on the server.** Every open re-fetches and
   re-parses, and this is the endpoint that costs us per use. A short
   URL-to-markdown cache would cut the cost of a popular list read by many
   guests.
4. **The landing is not shareable.** `/` has `metadataBase` and a description but
   no Open Graph or Twitter image, and it is client-rendered, so a link to it
   previews as almost nothing. Public lists have cards; the root does not.
5. **No conversion signal.** There is no client analytics, so there is no way to
   know which gate or note produces a sign-up. Every nudge decision is a guess.
   The server has evlog; the client has nothing.
6. **Auth basics.** Password reset first, then email verification. A reader who
   forgets a password is stuck.
7. **Account deletion and export.**
8. **Moderation.** Public lists still have no report action and no takedown path.
9. Smaller: the guest outbox accumulates rows a guest can never flush, since
   there is no sync engine; the note and gates are not live regions for screen
   readers; and there is no robots or sitemap decision for the public list and
   profile pages.
