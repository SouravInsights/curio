# Social reading

Curio as a place to read with other people, not only alone. This is the map:
what is already social, the one decision that shapes the rest, and the order to
build in. `docs/plans/direct-sharing.md` is the sharing piece;
`docs/plans/reader-highlights.md` is the ambient piece.

## Where it already is

More of the loop exists than the README admits.

| Piece | State | What it gives |
| :--- | :--- | :--- |
| Published lists | shipped | A reader can make something another reader reads. `/l/<slug>`, Discover, profiles. |
| Follows | shipped | A subscription edge. Today it only filters Discover. |
| Reader highlights | shipped | Every reader's marks on the same text, joined by `(external_id, content_hash, anchor_key)`: a count and a quotation, and up to three handles where the reader has one. The per-document dotted layer renders in the reader. The global feed exists in the API and no component uses it. |
| `highlightsFeed` | built, not rendered | The aggregate without a document filter. A Discover segment is a pane, not a pipeline. |

So the ambient layer (I marked this line, and so did nine others) ships and draws in
the reader. The person-to-person layer is the gap: I hand this to *you*, and we
talk about it. What the ambient layer does not do yet is let a note be public, or
let reading state be public. Both are additions, not fixes.

## The fork

One decision decides every other one: **is your library ever readable as a
whole?**

The existing answer is no, and it is load-bearing. The schema says it outright: a
reader's library is never readable, only the lists they published. That is what
lets the agent hold a private portrait, and what lets the rest be honest.

Hold that line. Social reading does not need the whole library; it needs
*selections* a reader chooses to expose. Reading state can be public, but as a
chosen piece on a public shelf, never as a live window into the library. The
difference between "Sourav finished this" and "Sourav is 43% through this right
now" is the difference between an artifact and a cursor. Publish the first,
refuse the second.

```mermaid
flowchart TB
    LIB[("private library<br/>documents · notes · read state · persona")]
    LIB -->|publish| L["public list"]
    LIB -->|share| S["private list, named readers"]
    LIB -->|a marked line| H["count + quote"]
    LIB -->|a chosen note| N["a note, signed"]
    LIB -->|a chosen piece| P["public shelf"]
    LIB -.->|as a whole| X["never"]
    L --> D["Discover · profiles"]
    S --> T["Shared with you"]
    H --> HL["the dotted layer"]
```

## Public marks, public notes, public state

`reader-highlights.ts` has one predicate, `shareable()`, and every aggregate goes
through it. That is the good news: the whole social layer over marks changes in
one function and nowhere else.

Today the predicate infers shareability from structure: a plain highlight is
shared, a note is not (`body = ''`), and one account switch removes you. The rule
"the note is never public" is deliberate; it is what keeps a mark a note to self.

Your direction changes it, and the change is small but it must be explicit. An
inferred rule cannot express "this note, yes; that note, no":

| Kind of mark | Today | Wanted |
| :--- | :--- | :--- |
| Plain highlight | shared, anonymous, no note | unchanged |
| Note with a body | never shared | shared only if the reader turns it on, per note, signed |

So add one column, `annotations.share boolean default false`, meaningful only when
a body exists. The toggle appears where the note is written. `shareHighlights`
stays the master off. `shareable()` becomes:

```
(kind = 'highlight' and body = '') or (body <> '' and share = true)
and not deleted and not hidden and visibility = 'library' and share_highlights
```

A shared note is signed. A reader with no handle is a count and a quotation, the
same rule the aggregate already follows. The reader layer then shows two things
on a marked line: how many marked it, and the notes people chose to publish.

**Reading state** is a separate column and a separate decision. A per-document
`documents.share_state boolean default false` puts a piece on the reader's public
shelf (`/readers/<handle>`). What it must not carry is `read_progress`, which is
the live cursor the reader-highlights plan already refuses. Publish start and
finish; never the percentage in between.

Nothing here makes the library readable. Each row is a choice, and the default is
off.

## The unit is a line, not a link

A link is not social reading; anyone can send a URL. What makes Curio's version
different is that the sharer can attach **the line that got them**, and it lands
on the recipient's copy of the same text.

The anchor infrastructure already makes this cheap and already has the rule for
failure:

- `external_id` names the document across libraries.
- `content_hash` names the extraction, so the quote is a literal substring.
- `anchor_key` names the span, normalized, so two readers' selections agree.

A share item therefore carries the sharer's `note` (already a column) and their
`anchor_key` + quote. On accept, the recipient's pipeline stores the piece, the
mark resolves if the hashes match, and drops if they do not: the same behaviour
an unlandable mark already has. No new anchoring work.

This is the feature that makes the product social. A list of titles is a
recommendation; a list with a marked line is a conversation starter.

## Discussion has no home yet

`threads` is per `(library, document)` and belongs to the reader's agent. It is
private, and the agent reads it back on the next turn. It is not a place two
people talk.

Pick one:

- **Participants on `threads`.** Smallest change, but the table means "my agent
  conversation about this", and widening it to mean "any conversation" blurs a
  boundary the agent prompt depends on.
- **A separate `conversations` + `conversation_messages`, keyed by the shared
  piece.** Cleaner. The agent's threads stay private; human threads sit beside a
  share. More tables.

Recommend the second. The first saves a table and costs a distinction the whole
agent rests on.

## The spec comments now disagree

The schema comments and the reader-highlights plan were written against a
deliberately anti-social stance:

- `follows`: "No notifications, no unread count, no algorithm, and nothing
  arrives that the reader did not ask for."
- `reading_lists`: "There is no feed here, no ranking, and nothing that grows on
  its own."

The direction has moved. Those comments now describe a product you are leaving,
and per `AGENTS.md` a spec and the build may not disagree. Two of those rules
still earn their place and should survive; two should be retired deliberately,
not quietly:

| Rule | Keep or retire |
| :--- | :--- |
| Nothing arrives that the reader did not choose | **Keep.** A share lands in a pending tray, never the library. |
| A reader's library is never readable | **Keep.** The fork above. |
| No unread count, no badge | **Retire** for shares, if you want them found. Replace with: a tray, capped, that you can ignore. |
| The note is never public | **Retire.** Superseded by the per-note opt-in above. The default stays private, so the note to self survives. |
| No feed, no ranking | **Keep for the library.** The highlights feed is an exception with its own stated rule (nothing is removed for having few readers). |

## What not to build

- **A feed of what your follows saved.** That is the library made public by the
  back door, and it is the one thing the fork forbids.
- **Live progress, cursors or presence.** A percentage mid-article is the cursor
  the highlights plan refuses. A finished piece on a shelf is not.
- **Reading state public by default.** It is a per-piece choice, off until made.
- **Following as a prerequisite for receiving a share.** It breaks the friend who
  follows you and you do not follow back.

## Order

1. `direct-sharing.md` phases 1 to 4: articles and lists, to named readers or a
   link.
2. Attach a highlight to a share item. Reuses `anchor_key`; the recipient sees
   the line the sharer marked.
3. Public notes: `annotations.share`, the toggle in the note editor, and the
   predicate change. One column, one function.
4. Render `highlightsFeed` as the Discover segment it was built for.
5. A public shelf: `documents.share_state` and the reader sidebar on a profile.
6. Discussion on a shared piece, `conversations` if you take the recommendation.
7. `direct-sharing.md` phase 5: a shared book cloned into the recipient's
   library, chapters, cover and vectors included.

Step 1 is the loop. Steps 2 to 5 are what make it social rather than a send
button. Step 6 is where it becomes a place. Nothing here needs the library to be
readable.
