# Filling a library

## What's wrong

Curio only shows what you have saved. Search, the agent, the daily plan, the
harness: all of them are views onto your library. With nothing in it, there is
nothing to see.

Today there are two ways to add something. Paste one link, or run the CLI with a
file. Neither is in the app.

That is the first screen every new reader meets, so it is the first thing to fix.

## The rule

Everything in the library should be something the reader chose.

Curio exists because people save more than they read. A discovery feed would make
that worse, so we are not building one. The test for any new feature is one
question:

> Does this add documents the reader did not choose?

If it does, it is wrong. Three things pass:

- **A subscription.** They chose the source. A newsletter works this way.
- **A list.** They chose to pick it up, and a person chose what is in it.
- **A proposal.** The agent suggests, they decide.

A feed fails the test. So does a pack of articles we pick ourselves.

## Three kinds of new reader

**The one with a pile.** Browser bookmarks, a Readwise account, a Pocket they
stopped opening. Their reading already exists; it is just scattered. They need one
move that brings it in, and they need to not lose anything.

**The one with nothing.** No bookmarks file, no idea where to start. They need
something to read now, because an empty app cannot be judged.

**The one who trusts someone.** A friend, a writer, a newsletter they like. They
want that person's reading as a starting point.

The agent cannot help the last two. It suggests things based on what you have
read, and there is nothing yet.

## Discover

**Discover is a new destination in the rail.** It is where you find things to read
that other people chose. It sits beside Search, because both answer "find me
something", one from your library and one from everyone else's.

What is in it, in three segments:

- **Lists**: reading lists, newest first. A row is the author's avatar and handle,
  the title, and one line of description. Open one and the middle column shows the
  whole list, with one action: *Save to my library*.
- **People**: the readers behind those lists, most recent output first. A row is the
  avatar, the display name and handle, the bio, and a *Follow* button.
- **Following**: the same feed, filtered to the readers you chose.

You are left out of **People**: a directory of readers to follow is not where you
belong. Your own lists do stay in **Lists**, grouped under a *Your lists* heading
above *From other readers*. Ownership is a group, not a per-row badge, which is
how a library or a files app has always separated "mine" from "theirs".

It is not a feed. A list is a finished thing somebody made, not a stream, and
nothing appears in Discover because it is new. There is no infinite scroll and no
ranking; if it grows past a screen, it grows by lists being published, and it can
be browsed by subject.

### Following

Following is the **subscription** case, the one kind of growth the product rule
allows, because the reader chose the source. It means one thing: the people you
follow show up under Following. There are no notifications, no unread count, and
nothing arrives on its own. A reader is in People only because they published a
list, so an empty directory stays empty rather than filling with inactive
accounts.

The edge is between users, stored in `follows`, and it is idempotent. You cannot
follow yourself. Following never exposes a library: the only thing another reader
can see is a published list, counted in followers because the count is about the
public page, not about anything private.

## Publishing a list

This has to be the easiest thing in the app, because it is the thing that makes
Discover worth having. Three rules:

1. **Never make the reader set up a profile first.** The handle is asked for once,
   at the moment they publish, in the same screen. Nothing before that.
2. **One screen.** Title, description, pick, publish. No steps, no wizard.
3. **Publishing is not a commitment.** A list can be edited, renamed or taken down
   at any time, and the link keeps working.

### The screen

Opened from the library's header, or from a topic.

```
  Publish a list
  ────────────────────────────────────────────────────────

  Title          Attention and reading
  Description    What I have read about paying attention.      (optional)

  Your list                                          3 selected
  ────────────────────────────────────────────────────────
  ⠿ 1  How to Do Nothing with Nobody All Alone by Yourself
       themarginalian.org
       ✎ The one that started this. Read it first.
  ⠿ 2  A reading list for generalists
       lesswrong.com
       ✎ Add a note
  ⠿ 3  Train Your Judgement
       emilkowal.ski
       ✎ Add a note

  Add from your library                     [ search your library ]
  ────────────────────────────────────────────────────────
  ☐  Mechanical Watch                                ciechanow.ski
  ☐  The Value of Things              journal.stuffwithstuff.com
  ☐  First Principles Thinking                          fs.blog

                                        [ Publish ]
```

What makes it frictionless:

- **Picking is one tap per piece**, and the picked ones move to the top so the
  list you are building is visible while you build it.
- **The order is the reading order**, and it is drag to change. Order is the one
  editorial decision a list has, so it has to be easy.
- **A note per piece is optional and inline.** Tap "Add a note", type one line, it
  is saved. No second screen, and no obligation.
- **The title is suggested** from the most common topic among the pieces you
  picked, so the field is usually already right.
- **Publish copies the link.** The next thing the reader wants is to send it
  somewhere, so it is on the clipboard and a "View list" action is beside it.

### The other way in

From **Topics**, a topic gets one action: *Publish as a list*. The topic is the
title, its documents are the members, and it opens the same screen pre-filled.
That is the fastest possible path, and it is how most lists will be made.

## The list page

`/lists/<slug>`, public, no sign-in. It has to stand alone, because it is the link
people share.

```
  Attention and reading

  [avatar]  @sourav · 8 pieces

  What I have read about paying attention, in the order I would read them.

  1  How to Do Nothing with Nobody All Alone by Yourself
     themarginalian.org
     The one that started this. Read it first.

  2  A reading list for generalists
     lesswrong.com

  ...

  [ Add all 8 to my library ]
```

If the visitor is not signed in, the button signs them in first and comes back.

## The minimum social features

Reading lists are the first thing in Curio where one reader sees another, so this
is the smallest set that makes it work.

### Identity

| | | |
| :--- | :--- | :--- |
| **A handle** | `@sourav` | Unique, lowercase, url-safe. Asked for once, at first publish. |
| **A display name** | `Sourav` | Already on the user row. |
| **An avatar** | | Blobbies, from the handle. See below. |
| **A bio** | one line | Optional, editable on the profile. |

### Pages

- **The profile**, `/readers/<handle>` (shown as `@handle`). Avatar, name, bio, and the lists they published. If
  it is yours, each list has edit and unpublish.
- **Discover**, described above.
- **Settings › Profile**, for the handle, the display name, the bio, and the
  avatar picker.

### Actions

- **Publish a list** from the library or a topic.
- **Save a list** into your library, which adds every piece through the normal
  pipeline.
- **Edit a list**: title, description, items, order, notes.
- **Unpublish a list**, which takes the page down and keeps the pieces in your
  library. Publishing is not a commitment.
- **Follow a reader**, from People in Discover or from their profile, and
  **stop following** from the same button. Built.

### Privacy

The line is one sentence long, and it has to hold everywhere:

> **Your library is private. Only a published list is public.**

A published list exposes the URL, the title and the note you wrote. It never
exposes your highlights, your notes, your reading state, your persona, or
anything else in the library. There is no way to see another reader's library,
and no setting that changes that.

### Provenance

When a piece arrives from someone's list, the library records where it came from:
*from @sourav's list*. It is one column, and it is what makes a saved list feel
like a recommendation rather than an import.

### The gap this leaves

There is no way to report a list, and no way to take down somebody else's. For a
public surface that is a real gap, and the honest position is to say so rather
than pretend a "report" button is moderation. Before Discover is public in
earnest, it needs a report action and a human who reads the reports.

## Avatars: Blobbies

We already have the library. `Personal/blobbies` publishes `blobbies` (core) and
`@blobbies/react`, and the avatar is a **pure function of the name**, which means
a handle gives a stable avatar for free.

```tsx
import { Avatar, AvatarPicker } from "@blobbies/react";

// Anywhere a reader is shown. No setup, no upload, no storage.
<Avatar name={handle} {...profile.look} size={40} />

// Settings › Profile. Saves a "look" over the seeded one.
<AvatarPicker
  name={handle}
  defaultValue={profile.look}
  onSave={(look) => saveProfile({ look })}
/>
```

- **The handle is the seed.** A reader who never opens the picker still has a
  stable, recognisable face.
- **The look is an override.** Colour, mood, shape and tilt, stored as one JSON
  column on the user row. No file upload, no object storage, no moderation of
  images.
- **It animates.** `animate="all"` for the blink and the eye-follow, and
  `respectReducedMotion` is built in.

This is the whole avatar system. It is one dependency and one column.

## Build later

**Follow a blog.** Paste an RSS or Atom feed, and its posts arrive. This is the
subscription case, and it is what makes a library grow without the reader doing
anything. Following should pull the recent posts straight away, or the new reader
still starts with nothing.

**Let the agent suggest.** Once there is a library, the agent can propose pieces
from the web that belong beside what you have read: the counter-argument, the
earlier piece, the one that goes further. Exa, Firecrawl and Kagi are all
available on the Sprite. Every suggestion ends in *save*.

## Do not rush: importing from other apps

Browser bookmarks, Readwise, Kindle, Pocket. The parsers already exist and the CLI
runs them, so this looks like a route and a screen. It is not.

It is the feature most likely to lose somebody's data, and it fails quietly:

- **The formats drift.** Netscape bookmarks files differ by browser and by year.
  Readwise CSV columns change. Kindle clippings have a BOM, a date in the local
  format, and a location number that is not a line number.
- **The scale is real.** A bookmarks file is 500 to 5,000 links. That is a long,
  paid pipeline run, and the reader needs to stop it, resume it, and see what
  failed.
- **Failure is partial.** Some links 404, some are paywalled, some are already
  here. The reader needs a report, not a spinner that ends in "done".
- **Dedupe is harder than it looks.** An exact URL match misses the same article
  at two URLs, redirects, and AMP copies.

A week of care, not an afternoon. When it comes, one format at a time, starting
with markdown files, because there is nothing to parse and nothing to get wrong.

The rule underneath: **anything that adds documents in bulk has to be reversible
and legible.** The reader should see what came in and undo it before they trust it
with a library they care about.

## What to do now

1. **Discover, publishing, and the list page.** The cold start a judge walks
   through, and a real feature.
2. **The empty library as a front door**: add a link, publish a list, pick up a
   list.
3. **Publish one of your own** from your 21 documents and put the link in the
   submission. A judge who opens it has a working library in a minute.

Importing is not on this list on purpose. It is the one thing here that would ship
half-done, and half-done means somebody loses a reading list.

## What not to build

A feed. No endless list of new things, no algorithm, no unread count that grows on
its own. If a feature makes the pile bigger without the reader choosing it, it is
working against the product.

## Built

What shipped, and the two places it moved from the plan above.

- **Discover** is a rail destination beside Search. Cards carry the author, the
  title, the description, the count and the first three titles, with one action:
  *Save to my library*.
- **Publishing** is one dialog, opened from the library header or a topic. Picking
  is one tap per piece; the picked pieces sit in a tray at the top, numbered,
  draggable into reading order, with an inline note. The title is suggested from
  the most common topic. On publish the link is copied and *View list* is beside
  it. The handle is never asked for here — see below.
- **Selecting in the library.** The header's *Select pieces* action turns the list
  pane into a picker: every row is tappable, the picks carry their place in the
  reading order on the same numbered badge the composer uses, and a footer bar
  takes the selection into the composer pre-filled. Escape leaves the mode. It is
  the in-context way in; the composer keeps its own picker, so neither path is a
  prerequisite for the other.
- **The title and description write themselves.** A topic-derived title appears
  with the first pick, then a quiet model call (`services/list-copy.ts`) reads the
  pieces' own titles, topics and summaries and writes a better pair — a short,
  plain, reading-list title and a one-line first-person description. It fills
  only the fields the reader has not typed in, never blocks publishing, and
  always produces something: a title that is one filler word, or a description
  that echoes the title, is discarded, and if the model is unavailable or shrugs
  the same call falls back to the pieces' most common topic. The answer says
  which it was (`source: model | fallback`), so an unreachable model is visible
  in the response and the request log rather than in an empty field.
- **The list page** is `/lists/<slug>` — public, no sign-in, self-contained.
  *Add all N to my library* hands a signed-out visitor to the app with
  `?save=<slug>`, which adds the pieces after sign-in.
- **The profile** is `/readers/<handle>`. The avatar is blobbies, seeded from the
  handle, with an optional saved look in **Settings › Profile**. Your lists are
  managed there: edit reopens the same publish screen, unpublish takes the page
  down and leaves the pieces.
- **Provenance** is one column (`documents.source_handle`). A saved piece reads
  *from @handle* in the library row.

Two deviations:

1. **The routes are named, not single-letter.** The plan said `/l/<slug>` and
   `@handle`; the build uses `/lists/<slug>` and `/readers/<handle>`. A
   one-letter segment reads as cryptic in a shared link, and Next reserves a
   folder beginning `@` for a parallel-route slot, so `@handle` is not available
   as a path segment.
2. **Order is changed by dragging the handle**, with the arrow keys on the
   focused handle as the keyboard path. The plan asked for drag; the keyboard
   path is the addition.
3. **The handle is derived, not asked for.** The plan had it asked for once, in
   the publish screen. The build derives it from the reader's email on the first
   publish and lets them change it on the profile page, so publishing never stops
   for identity setup.

The two gaps the plan named are still gaps: there is no report action and no way
to take down somebody else's list, and importing is not built.

## The guest front door

The plan above treated Discover as the cold start a *signed-in* reader walks
through. The build goes one step further: an anonymous visitor is an identity
too, and the app renders for them.

- **A guest is an identity.** `LocalProvider` opens `curio-guest`: the same
  IndexedDB shape, no sync target. Marks, read state and picks are local truth.
- **Discover is the landing.** `/` routes a guest to Discover, not a sign-in
  card. They can open a published list and *Save to my library* with no account;
  the pieces land in the guest store, read through the public list endpoint.
- **Reading is public too.** `POST /api/v1/guest/read` runs the pipeline's get +
  read verbs on a link and returns the markdown. Nothing is stored and no model
  is called. It is the one unauthenticated fetcher, so it is SSRF-guarded
  (loopback, metadata, RFC1918, link-local refused) and rate-limited.
- **Signing in is a merge, not a gate.** `migrateGuest` re-reads each picked
  list through the normal pipeline, adds every other piece the guest opened or
  pasted by URL, then remaps their highlights onto the account's document ids
  and syncs them. The guest stores are dropped only after that returns, so a
  failure loses nothing and can be retried on the next sign-in.
- **A list piece opens in the reader.** A guest opening a piece from a list
  detail gets a one-row local document (`guestOpenPiece`) and the reader reads
  the body on demand; the metadata fills in from the fetch. A signed-in reader
  keeps the source link, because their reader needs the server pipeline.

### Nudges

An account is not offered with "sync". A first reader has one device, and
syncing nothing is not a reason. The nudges name one of two true things: the
reading is in this browser only, or the agent cannot answer without a
server-side library.

- **A note from Curio, not a banner.** A toast is a whisper and a full-width
  bar is a cookie notice, and neither is this product. Curio's whole vocabulary
  is the margin and the note in it, so the one place it asks for an account is a
  short note signed by the agent: the mascot is the author, and the copy is its
  voice. It sits at the foot of the list column on a desk, above the tab bar on
  a phone, and it stays there while a document is open.
- **Resolved from context, not fixed copy.** `resolveNudge` decides the line
  from what the guest has actually done (`items`, `marks`, `read`), where they
  are (`surface`), and what they just reached for that needed an account
  (`intent`). Their own numbers are said back to them, so it is about their
  situation and not a slogan: *"5 saved, none read yet. Sign up and Curio lines
  them up one at a time instead of a pile."*
- **A blocked action leads the note, and survives the dialog.** When the guest
  reaches for something an account is needed for (*Follow*, *Publish*), the
  dialog opens with that reason under its title, and the note takes the same
  subject. The dialog sits on top of the note, so the note's line is read once
  the dialog closes, not while it is up. Moving to another destination is what
  clears it, so the note never goes stale on an old action.
- **What they likely want next.** The fallbacks are predictions from behavior: a
  pile nobody has read wants to be lined up one at a time, a finished piece
  wants another tomorrow morning, a kept line wants to come back when it
  matters.
- **It stays.** The note is not tied to the reading: opening a piece, changing
  view, or picking another list does not make it vanish. *Not now* puts it away
  for the visit, and it is back next time. Plain dismissal, no escalating
  schedule. It is a small, true ask; being coy about it loses the one reader it
  was for.
- **A different line per destination.** Discover, Library, Highlights and
  Topics each say it their own way, because the stake is not the same in each.
  Gated destinations say nothing in the footer: their content is already the
  prompt, so there is one voice at a time.
- **Everything is exposed; the costly things are gated in place.** No
  destination is hidden. The local surfaces (Discover, Library, Highlights,
  Topics, the reader) work fully for a guest. The ones that need a server-side
  library or a model call (Today, Search, Review, Ask, Settings) open too, and
  what they are and why they need an account is said where the feature would be,
  with one action. Sign-in is not the price of seeing the product; it is the
  price of the parts that cost us something.
- **A quiet persistent mark.** The rail's *Create an account* also carries a
  small dot while the guest has anything worth keeping, so the ask is on screen
  even after the note is put away.
- **Discover is the first destination.** A guest's rail and phone bar lead with
  Discover, not Library or Today: that is the room they arrived in and the reason
  they are here. The rest of the rail keeps everyone's order.
