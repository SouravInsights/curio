# Direct sharing

Send a piece or a list to named readers, not to the open web. The friend
following you gets it; nobody else does.

## What exists

Two things already do most of the work:

- `follows`: the social graph. It is real, and today it only filters Discover.
- `reading_lists` + `reading_list_items`: a **snapshot** of chosen pieces,
  independent of the owner's library. `saveList` turns one into library rows
  through the normal pipeline, with `sourceHandle` provenance.

A list is public (`/l/<slug>`) or unpublished. There is no middle.

## What is missing

An audience. Publishing is all-or-nothing: the moment a list is live, everyone
can read it. A reader who wants to hand one essay to one friend has no verb.

## The decision

**A share is a private list with an explicit audience.** Reuse `reading_lists`
and `reading_list_items`; add who may see it. Do not invent a second entity that
copies the snapshot logic.

The recipient does **not** get a library row on send. A share is an offer that
lands in a pending tray. Accepting runs the existing `saveList`. This keeps the
one rule the whole feature rests on: nothing arrives that the reader did not
choose.

```mermaid
flowchart LR
    O["owner picks pieces"] --> L[("reading_list<br/>visibility = private")]
    L --> R{"audience"}
    R -->|named readers| T["Shared with you"]
    R -->|link| T
    T -->|accept| S["saveList → their library"]
    T -->|dismiss| X["gone"]
```

## Data model

`reading_lists`:

| Change | Why |
| :--- | :--- |
| `visibility text` in `('private','public')` | Replaces `published boolean`. One field, one meaning. Migration: `published → 'public'`, else `'private'`.
| `shareToken text unique`, nullable | The private address, `/s/<token>`. Minted on first share, cleared on unshare. Unguessable, unlike the 4-char slug suffix, so it can be a capability.
| `publishedAt` | Stays. It means "first made visible". `sharedAt` is not needed; the token's creation is the moment.

New table `list_recipients`:

```
list_id → reading_lists (cascade)
user_id → user (cascade)
unique(list_id, user_id)
index(user_id, created_at desc)
```

The `userId` index is the tray query. The unique pair makes a double share a
no-op, the same shape `follows` uses.

## Two ways to receive

1. **Named.** The sharer picks readers by handle, from people they follow or the
   handle directory (`discoverReaders`). The list appears in the recipient's
   **Shared with you**.
2. **Link.** Copy `/s/<token>`. Works signed in or out. A signed-out reader gets
   the existing guest-read view; saving prompts sign-in first.

One renderer for `/l/<slug>` and `/s/<token>`; the difference is the access
check, not the page.

## A shared book lands in the library

An article snapshots to a URL the recipient's pipeline re-fetches. A book has no
URL. But the server does hold the book: `documents.markdown` is the whole text,
`book_sections` is the chapters, `book_covers` is the cover, and `passages` holds
the vectors if the pipeline has run. The original EPUB is gone after import; it
was only ever a way to get the markdown.

So accepting a book is a **clone of the derived artifact** into the recipient's
library, not a file transfer:

1. Insert a `documents` row in their library with the same
   `externalId = book:<filehash>` and `contentHash` as the source, carrying
   `markdown`, title, author and the rest of the metadata. Dedupe by
   `(libraryId, externalId)` makes it a no-op if they already have the file.
2. Copy `book_sections` and `book_covers` for the new document id.
3. Copy `passages` when the source has them, so the book is searchable in their
   library with no model call and no key. When it does not, their own pipeline
   writes them on demand, the way it already does.

It lands as a full library item: chapters, cover, search, highlights, the agent.
The item carries the sharer's `documentId` as a live pointer; if the sharer
deletes the book before the friend accepts, the accept fails with a clear reason
rather than a broken row.

Two costs, stated:

- **Storage.** The markdown and vectors are duplicated per accepted share. A
  book is megabytes, so this is fine for sharing to a friend and wrong for
  broadcasting to thousands. A share is to named people or a link.
- **Copyright.** A clone puts the book's text in another person's library, and
  the friend never had the file. Curio becomes a way to pass an EPUB on. That is
  the reader's call, and it is a real posture for a hosted service; if it needs
  a control, the control is per-book, not a ban.

This is the one genuinely new mechanism in the feature.

### Why not share the file

The file is not kept. `importBook` converts the uploaded EPUB, hashes it for
identity, and discards it; the markdown is what the reader renders. There is also
no object storage: the only binary in the stack is the cover, a `bytea` row.

Sharing the file would mean storing every imported book, forever, and re-running
the conversion on the recipient's side. Re-converting does not produce a better
book, because Curio reads the markdown either way: the same EPUB becomes the same
markdown, chapters and cover. The conversion loss happened at import, upstream of
sharing, so the file does not recover it inside Curio.

The file wins in exactly one case: export. A reader who wants the original to
read outside Curio. If that becomes a requirement, store the original bytes once
at import and let the clone ride alongside; it does not change the share
mechanism.

## Surfaces

| Where | What |
| :--- | :--- |
| Reader / library row | **Share.** Opens the composer. |
| List composer (`PublishListDialog`) | **Share** beside **Publish.** Same screen, a different audience. |
| New destination | **Shared with you.** Pending shares, Accept or Dismiss. No badge, no count. |
| `/s/<token>` | The private page. One renderer with `/l/<slug>`. |

### The share screen is the publish screen

The composer is already the hard part, and it is done.
`apps/web/src/social/PublishListDialog.tsx` holds the piece picker, the drag
order, the per-piece note, and the quiet model call that writes the title and
description. Sharing reuses all of it.

Share is a second primary action beside Publish, on the same screen. It walks the
same build and save path, then sets the audience instead of publishing: a link
first, named readers when the tray exists. The only new UI is the audience
control and the `/s/<token>` page. A reader who has built a list already knows
how to share one.

One visual rule: Publish is the loud action, Share is the quiet one. Only one of
them mints a public page, and the screen should not imply otherwise.

API, on the existing `routes/v1/lists` module:

- `POST /api/v1/lists/:id/share`: recipients and/or link
- `DELETE /api/v1/lists/:id/share`: revoke link, clear recipients
- `GET /api/v1/shares`: received, pending
- `POST /api/v1/shares/:id/accept` · `/dismiss`

Core, in `lists/shares.ts`: `shareList`, `listByShareToken`, `receivedShares`,
`acceptShare`, `dismissShare`. `acceptShare` branches per item: an article or a
list piece goes through the existing `saveList` fetch path; a book through a new
`copyBook` in `books/copy.ts`.

## The rule that does not move

Following means "their new lists show up under Following". A share is not that.
It must not become a feed, a ranking, or a notification stream:

- No unread badge. The tray is a place, not a counter.
- No auto-add to a library, ever. Accept is a tap.
- No email by default. One opt-in notice, if it is wanted at all.

**Open decision.** Who may put something in your tray. Anyone on Curio, or only
readers you follow back? Anyone is the friendlier default and the spam vector;
cap the tray and rate-limit per sender. Only-followers is safe but misses the
friend who follows you and you do not follow back. Decide before phase 6.

## Phases

1. Schema: `reading_lists.visibility` replaces `published`, and `shareToken`.
   The migration backfills visibility from published before dropping it.
   `list_recipients` waits until the tray exists.
2. `lists/shares.ts`: mint and clear the token, read a list by token, and an
   `accept` that dispatches per item. Articles and list pieces reuse `saveList`.
3. `books/copy.ts`: clone the derived book into the recipient's library.
4. API: share a list, read one by token, accept.
5. Web: the Share action and `/s/<token>`, with Save.
6. Named recipients: `list_recipients`, the picker, Shared with you, accept and
   dismiss.

Step 5 is the first shippable, and it includes books: one link, tap Save, and the
article or the book lands in the other library. Step 6 turns a pasted link into a
picked person. That is convenience, not the core.
