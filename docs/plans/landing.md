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

Closed since this plan was written: password reset, account download and
deletion, a share card and sitemap for the app root, a funnel signal for the
landing, a cache for the guest reader, migration progress and a report of what
it could not carry, and a way to start fresh on a shared device.

Still open, in rough priority order.

1. **Email verification.** Accounts are created and never verified. It should not
   block reading, but it should exist before account mail matters.
2. **No CI.** There are no workflows, so nothing gates typecheck, lint, or build.
3. **No client error reporting.** The error boundary logs to the console, so a
   crash in the field is invisible.
4. **No security headers on the web app.** Helmet covers the API, which answers
   JSON. The Next app has no CSP.
5. **No tests anywhere.** The guest store, the migration, and the note resolver
   are logic worth pinning.
6. **Guests cannot read non-HTML pieces.** The public reader takes HTML only, so
   a PDF on a list opens at the source.
7. **Deep links do not resolve for guests.** `?doc=` carries a server id, and a
   guest's documents have local ids, so a citation link lands nowhere.
8. **Moderation.** Public lists still have no report action and no takedown path.
9. **One guest store per browser.** Start fresh is the way out; two people on one
   profile still share a store until one of them clears it.
10. Smaller: the note and gates are not live regions, which is deliberate, since
    a note that changes on every navigation should not be announced; and the
    guest read cache lives in process memory, so it is lost on restart.
