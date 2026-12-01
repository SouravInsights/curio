# Reader highlights

## The idea

Readers mark text constantly and see none of it. A highlight is a private note to
self, drawn on one device and pushed to one library. Kindle has shown for years
that the aggregate is worth something: a faint mark under a line says *others
stopped here*, which is a different thing from what you noticed yourself.

Curio can do this because it holds the article's text and every reader's marks
against it. Nothing new has to be collected. The marks are already rows; the
feature is a read over them.

**All of them, not the popular ones.** There is no threshold, no minimum count
and no filtering: if one other reader marked a line, that line carries a mark.
The document layer is unordered, because you are already looking at the article
and reading order is the order that means something there. The one place a count
sorts anything is the Discover feed, and it removes nothing.

## The rule

A highlight is the reader's. The aggregate is everyone's.

- **The count is public.** No name, no note, nothing but the quoted line.
- **The note is never public.** `body` is the reader's own writing and stays on
  their device and in their library. A mark with a body is not in the aggregate
  at all.
- **The name is public only when the reader already has a handle.** A handle is
  asked for once, at the first publish. A reader who has never published is a
  number in a count and nothing more.
- **The layer is theirs to turn off**, in one click, and the setting that removes
  them from everyone else's is one switch. Both default to on.
- **Your own marks are not in the layer.** They are already drawn in their own
  colours. The layer is other readers, and the count matches the layer.

## Do we need permission

No prompt, and the reason is not that the data is harmless. It is not: what a
person highlights says what they are reading, and under GDPR that is personal
data.

The reason is that the defaults are already the conservative ones. The aggregate
carries a count and a short quotation, never a name unless that reader chose a
public handle, never a note, and never anything that leads back to their library.
The one thing a prompt would add is a dialog nobody reads. Kindle does not ask
either, and it has never been the objection.

What is required is the exit, and it is built here: a reader who does not want
this turns it off once and their marks are gone from every count.

## The join

This is the hard part. Marks are per library, and so are documents. The same URL
saved by two readers is two `documents` rows, with two copies of the markdown, so
a count needs a key both rows share.

Three keys, one span:

| What | Column | Why |
| :--- | :--- | :--- |
| the document | `documents.external_id` | the normalized URL, already the identity a save reuses |
| the text | `documents.content_hash` | the extraction. Two readers who read the same text, not two readings of a page that changed |
| the span | `annotations.anchor_key` | the quote, whitespace-collapsed, lowercased, trailing punctuation trimmed |

`anchor_key` is a generated column. Two readers who select `It also handles soft
deletes well.` and `It also handles soft deletes well` marked the same line;
without normalization they are two highlights with one reader each. It is
computed in the database, on write, so no reader's client has to agree on a
normalizer.

`content_hash` is what makes the quote land. The client places a span by exact
match (`nthIndexOf`), so a quote from a different extraction of the same URL
would be dropped. Filtering to the same hash means every returned quote is a
literal substring of the text on screen.

The count is `count(distinct library_id)`: readers, not rows. A reader who marked
the same line twice is still one reader.

```mermaid
flowchart TB
    O["reader opens a document"] --> E["its external_id and content_hash name the text"]
    E --> A["annotations whose document shares them<br/>group by (anchor_key, occurrence)"]
    A --> C["readers = count(distinct library_id)"]
    A --> H["handles, only where libraries.handle is not null"]
    C --> P["the reader layer: a hairline underline, click for the count"]
    H --> P
    X["libraries.share_highlights = false"] -.->|excluded| A
```

## Placement

The anchor is `quote` + `occurrence`, which is exactly what the reader already
stores and what the highlight engine already resolves into the DOM
(`nthIndexOf`). A span that does not resolve is dropped, which is already the
behaviour for the reader's own lost marks. No new anchoring work, and no new
failure mode: a reader span either lands or it does not.

One thing that is easy to get wrong: the dotted rule is positioned relative to
its paragraph, so it scrolls with the text, but `getClientRects()` answers in
**viewport** coordinates. Measuring a span once at paint time and reusing those
boxes to hit-test a click fails every time, because the reader restores the saved
scroll position just after the layer paints. The boxes are measured at click
time, from the Range, which is DOM-anchored and survives scrolling.

## Two ways in

A reader with an account names the article by its document id, which carries the
extraction (`content_hash`), so every returned quote is a literal substring of
the text on screen.

A guest has no server row and never will: their reading stays on the device. The
URL is the identity they have, so `GET /api/v1/highlights/article?url=` serves
the same aggregate without the extraction filter. A span from a different
extraction of the page may not land in their text, and the engine drops it, which
is what it already does with a lost mark. Guests are not left out: it is the same
layer, and the toggle is theirs too.

## Two layers, one engine

The reader's own marks keep the wash, the wave and the palette. Reader
highlights are a second layer with different rules: a **dotted** neutral rule,
no wash, no wave, not selectable, not editable. Dotted and neutral on purpose: a
solid coloured hairline under a sentence reads as a link, and this is a note in
the margin, not a link. Clicking one opens the count, up to three names, and the
switch that turns the layer off.

The popover carries no quote. It is anchored to the line that was clicked, so
the words are already on screen; repeating them only makes the card taller.

## One mark per reader per span

A reader cannot mark the same line twice, and the two places that could produce
one are closed:

- Selecting a span that already carries your own mark opens that mark for editing
  rather than making a second one.
- Selecting a span that *overlaps* one of your marks cuts the older one down. The
  piece it swallows whole is now deleted, not just dropped from the page. Leaving
  the row behind resurrected it on the next sync and left two marks over one
  span, which no gesture could make and no gesture could remove.

The count is still `count(distinct library_id)`. That is not a defence against
duplicates, it is the definition: the question is how many readers marked this,
and readers is the unit, not rows.

It draws in the same per-paragraph layer the bars use, from the same located
spans, so there is one place that knows where a mark sits on screen.

## What is not built

- **Fuzzy span clustering.** `anchor_key` is exact after normalization. Two
  readers who select overlapping but different runs are two entries. Fixing that
  needs real text alignment, and the feature does not need it to ship.
- **An accessible reading of the layer.** An underline is a visual signal, and
  the count only appears on click. A screen reader gets the reader's own marks
  and nothing from this layer. The fix is a per-document list of marked lines
  reachable from the reader, which is the same list Discover would render.
- **Moderation.** A marked line is a stranger's words on a page you are reading,
  and there is no report action and no takedown path — the same gap public lists
  have. The switch removes a reader from every count; it does not remove one
  span from everyone else's page.
- **Notes in the aggregate.** Never, at any count.
- **Cursors, presence, live anything.** A cursor over someone's library says what
  they are reading. A count says only that people are reading.

## The foundation for Discover

The same aggregation without a document filter is a list: every marked line
across everything, each carrying the piece it came from, ordered by how many
readers marked it. That is `highlightsFeed`, and it is built now although nothing
renders it yet. It is the whole of what a highlights segment in Discover would
need from this feature, so building it later is a pane, not a pipeline. The
ordering is a feed's, not a filter: nothing is left out for having too few
readers.
