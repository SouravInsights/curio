# Design

Curio is an app, not a website with app parts. That decides most of what
follows: primitives tuned for a long-form page suit generous sections that
scroll away, not a tool you keep open. `packages/ui/src/styles/tokens.css` holds
the values; this records the decisions behind them.

## Surfaces

One ladder. A component picks a role, never a shade.

| Token | Role |
| :--- | :--- |
| `--background` | the page — the reading column |
| `--sidebar` | the chrome: rail, list pane, agent rail |
| `--card` | raised: a card inside a panel |
| `--popover` | floating above everything |
| `--accent` | a hover or an active chip, never a surface |

A floating thing is one step above what it floats over. Hover and borders are
alphas of the text colour, so they work on any surface. Colour that means
something — gold, red, the accent — is its own token, never a shade of grey.

## Elevation

A floating surface is a **0.5px hairline plus one soft black blur**. The hairline
is the edge: half a pixel, so it reads as light catching the surface and not as a
border. One blur, never layered — stacked blurs flatten the depth and each layer
shows its own edge.

| Token | For |
| :--- | :--- |
| `--shadow-tip` | tooltip |
| `--shadow-popover` | menu, popover, hover card |
| `--shadow-panel` | dialog, command palette |
| `--shadow-card` | a raised card |
| `--shadow-sheet` | a sheet |
| `--shadow-float` | toast |
| `--shadow-lift` | the open row, lifted off the list |

They are consumed through the `boxShadow` scale (`shadow-tip`, …), never as
`shadow-[var(--shadow-tip)]` — Tailwind parses that as a shadow *colour* and
renders nothing.

A floating surface has no border and no 1px ring. A border is right only for a
panel that is part of the page. `--shadow-lift` is the stated exception: one
blur per face, no hairline, because the row's edges are the list's own
ruling — putting a ring on it reads as a spreadsheet selection, not as paper.

## Toasts

Sonner owns the queue, the timing and the swipe; the design system owns the
skin. One `Toaster` mounts at the app root (`packages/ui`), `unstyled`, and the
skin is the same surface `--shadow-float` describes and nothing more: the
`--popover` background, `--radius-card`, a caption line and a dismiss. No
border, no blur, no ring.

The width is fixed and viewport-bounded (`min(100vw - 2rem, 24rem)`), not
content. Sonner reads `--width` for both the fixed-position toaster and each
toast, and every toast is `position: absolute`, so `fit-content` gives the
toaster no width and each toast shrink-wraps to one character per line. The
sentence wraps inside the fixed box. Callers pass a sentence and, when earned,
one action button.

## Dialog motion

The scrim only fades. The panel arrives from 8px below at 96.5% scale, 200ms
on `--ease-enter`; it leaves by lifting 4px at 98.5% scale, 150ms. The
keyframes carry ONLY the gesture, never the centring: Tailwind v4's
`translate-*` utilities emit the CSS `translate` property, which an
animation's `transform` composes with instead of replacing — a keyframe that
repeats the −50%,−50% parks the panel one width off-centre.

## Type

Chrome is small; the reading surface is the only large type.

| Token | Size | For |
| :--- | :--- | :--- |
| `--text-label` | 11px | the smallest label |
| `--text-meta` | 12px | counts, secondary rows |
| `--text-ui` | 13px | body text in chrome |
| `--text-byline` | 13.5px | buttons and controls |
| `--text-strong` | 15px | a row's title |
| `--text-reading` | 16px | the article, sans (default) |
| `--text-reading-serif` | 17px | the article, serif |
| `--text-title` | 24px | the article title, narrow |
| `--text-display` | 26px | the article title |

Leading is a step too: `--leading-tight` 1.2, `--leading-snug` 1.3,
`--leading-normal` 1.5, `--leading-reading` 1.68.

## Radius

| Token | | For |
| :--- | :--- | :--- |
| `--radius-sm` | 4px | a key chip |
| `--radius-md` | 6px | a tooltip |
| `--radius-control` | 7px | a button, an input |
| `--radius-row` | 8px | a list row, a menu item |
| `--radius-card` | 10px | a popover, a menu |
| `--radius-panel` | 14px | a dialog, the palette, a sheet |

A nested corner sits clean when the inner radius is the outer minus the padding.

## Density

| Token | | For |
| :--- | :--- | :--- |
| `--h-control` | 32px | a button, an input |
| `--h-tab` | 30px | a tab |
| `--h-row` | 56px | a list row |
| `--cmdk-row` | 52px | a palette row |
| `--cmdk-input` | 64px | the palette field |
| `--cmdk-inset` | 28px | the palette's horizontal padding |

Spacing is a 4px scale, `--space-1` (4px) to `--space-14` (44px).

## The frame

```
┌────┬──────────────┬───────────────────────────────┬──────────────┐
│    │              │ header: trigger · actions      │              │
│rail│  sidebar     ├───────────────────────────────┤  agent rail  │
│64px│  resizable   │        reading column         │  resizable   │
│    │              │                               │              │
└────┴──────────────┴───────────────────────────────┴──────────────┘
```

- The rail is 64px, icon-only, and never collapses. It is a sibling of the
  panels, so hiding the sidebar leaves the rail — and its destinations — on
  screen.
- The sidebar and the agent rail are resizable (`react-resizable-panels`) with
  the pill handle. Collapsing one is a layout set to zero width, not an unmount,
  and the content rides out as sheet metal: the reader gets the full width with
  no leftover gutter. Defaults are pinned to pixels — sidebar 320px, agent
  400px — and converted to the group's percentages at render, because a fixed
  percentage is 330px on a laptop and 660px on a large display.
- The content header is 48px, above the reading column, with a bottom border. A
  panel trigger sits at each edge — the sidebar on the left, the agent on the
  right — with the reader toolbar between them. A trigger lives here, not inside
  the panel it controls: a control that hides itself with the thing it controls
  cannot bring it back. The right trigger is the left one mirrored. Each trigger
  moves its own panel and nothing else (`⌘B` toggles the sidebar); the sidebar
  holds every destination, so it is named for the panel, not for the Library
  view.
- Focus mode (`F`, or the palette) hides the rail, the header and both panels at
  once. The panels' own state is left alone, so leaving focus puts back whatever
  was open. The two triggers still close one panel each.
- The agent rail mounts only while Ask is open, so it never steals width from the
  reader when closed.

The sidebar is a header (title · filter · add) and rows. Search is a **view**,
reached from the rail, not a field parked above the list. The reading column is
the only large type.

Panels are separated by a 1px `--border`, never by a gap or a shadow. Shadows are
for things that float.

## Motion

- Instant on hover, selection and colour. A fade-out leaves ghost rows behind a
  fast pointer.
- Motion only on entrances and exits, 120–260ms, on `opacity` and `scale`.
- One curve per job: `--ease-enter` for something appearing, `--ease-fade-in` for
  something changing size, `--ease-swap` for content replacing content.
- `prefers-reduced-motion` removes all of it.

## Responsive

Below 768px the shell is one column: the list or the reader, a bottom bar, and
the agent as a sheet. The palette tightens — `--cmdk-row` 52 → 48px,
`--cmdk-inset` 28 → 20px, `--cmdk-gap` 14 → 12px — and the shortcut chips go: a
key hint is only a hint if there is a keyboard.

### The phone reader

The screens, the tab bar and the back rules are in [`mobile.md`](mobile.md).
This is the reader's own look and motion.

A phone is not a narrow desk. The reading surface is immersive by default: no
top bar, no page controls, the text owning the display. The chrome is the same
bars, off the screen until asked for.

- **Tap to reveal.** The middle of the page brings the chrome in; the left and
  right thirds turn the page. The edges stay for turning, the middle is the
  chrome, the way a native reader works. A tap on a link, a mark or a live
  selection is none of those.
- **The filmstrip.** When the chrome is in, a book's page scales to 60% and the
  pages either side bleed past the screen's edges — where you have been and
  where you are going, without leaving the page. The scale's origin is the
  page's own centre, so it never drags the page off to one side. The surface
  behind the pages is `--reader-canvas`: neutral, darker than any paper, and
  never a shade of the book's theme.
- **The turn follows the finger.** While the page is down it is the finger:
  the strip moves 1:1 on the locked horizontal axis, a vertical pull is left
  alone, and the first and last pages pull against a rubber band instead of
  stopping dead.
- **The throw carries.** On release the strip coasts, and how far depends on how
  fast the finger was going. The distance is the release speed times a short
  coasting time, multiplied up as the throw gets harder: a slow drag lands on
  the nearest page, a light flick turns a page or two, a hard throw runs through
  many (never more than 40 from where it began). A spring, seeded with the
  finger's own speed, carries it there, and it gets softer the harder the
  throw, so the strip coasts and then eases onto its page rather than being
  pulled onto it. It never stops dead. Grabbing it mid-settle catches it where
  it is. Browsers do not report how hard a finger presses, so speed is the
  measure of intent.
- **The view follows the strip.** The page under the centre is tracked as the
  strip moves, including through a coast, and it is a ref, not state: a scrub
  crosses many pages and the stage does not render for any of them. Only the
  callout reacts to it, and it owns its own state.
- **The scrubber.** The bottom bar carries the chapter, the page count and the
  slider for a book; for an article it is a read-out of how far down the piece
  the reader is. The scroll is the article's control. A book's slider is a
  44px-tall native range, uncontrolled so a render never resets the thumb under
  the finger: its thumb can be caught, its value is a fractional page, and the
  strip follows it between pages while the footer count is written straight to
  the DOM. Release snaps to the nearest page with a spring that carries on from
  the thumb's own speed. The rail, the read portion and the chapter marks are
  drawn behind the input, not through the native track, so they all share the
  thumb's geometry: the fill and the marks are inset by half the thumb, so the
  first and last page land under the thumb rather than past it. The thumb is a
  disc with a paper-coloured ring, so it sits on the line instead of being part
  of it, and the chapter marks are short ticks drawn over the fill, so a
  chapter reads whether it is ahead of the reader or behind.
- **The page is a page.** On a phone the paper runs past the text column by the
  margin setting (capped at 6% a side) and keeps its own top and bottom air, so
  type never touches the paper's edge. Two pages are separated by a gutter of
  canvas, and their edges carry a hairline so each reads as a sheet.
- **The ring.** The page being read carries a ring. The ring is the last page
  read: the page the filmstrip opened on. Scrubbing, dragging and throwing
  browse; they do not move it. It moves only when the filmstrip is opened on a
  new page.
- **Back to where you were.** Moving off the page the filmstrip opened on raises
  a callout in the bottom corner. It is a small page on an ink matte: a live
  miniature of the anchor page, rendered from its own chapter at the real column
  width and scaled to fit, with the number labelled beneath, and the reading
  ring around the paper and the label together. It takes the side the anchor
  lies on and its pointer faces that way, so the direction is read before the
  number. At rest there is nowhere to return to, so the callout is gone.
  - *The page lifts off.* The moment the view leaves the anchor, the page card
    lifts off the strip as a **ghost**: a clearly translucent copy wearing the
    ring at a constant on-screen thickness as it shrinks. It starts exactly on
    the card, faint only for the first instant where it would otherwise double
    that card, then comes up almost at once and holds for the whole travel, so
    the curve can be read. It flies to the corner in about 0.46s on
    `--ease-fade-in`, so it leaves gently and settles onto the callout, and it
    lands with its ring closing on the callout's ring and its page in the paper
    above the label. Its box is the paper the label sits on, so the strip under
    the page is already there as the label arrives. It is clipped to the reading
    area, so it never draws beyond the page. The strip card is not touched.
  - *The card appears around it.* No empty card waits for the page. The callout
    is not on screen while the ghost is in flight; it fades in (120ms) from
    about 55% of the way through, and the ghost fades out into it.
  - *Crossing the anchor.* The callout does not slide across, and the ghost is
    not re-flown. The ghost is the anchor page: it belongs on the page card while
    the reader is on the anchor and in the callout on the side the anchor lies
    when they are not, and it always travels to there from wherever it already
    is. Scrubbing across the anchor is therefore one move across the page, out of
    one callout and into the other through the card, not a flight that ends at a
    callout and a second that restarts from it. The outgoing card fades out at
    once and the incoming one appears as the page arrives.
  - *Coming back.* Returning to the anchor, by pressing the callout or by
    scrubbing back to it, lifts the callout off as the ghost, which grows out of
    its card and flies to the page card while the strip is still scrolling
    that card into place, fading out as it lands. The ghost follows the card's
    live position every frame and lands on it, rather than flying to where it
    was. Pressing also springs the strip to the anchor, at the same time; the
    pages the strip crosses on the way are the journey, not a new choice, so none
    of them starts a flight of its own.
  - *Built once.* Both callouts and the ghost are mounted once, a moment after the
    filmstrip opens (staggered, because the chapter inside each is parsed once),
    and are only faded and flown afterwards. A flight never mounts a chapter, and
    a scrub across the anchor re-renders the callout and nothing else. With
    reduced motion there are no flights: the callout simply appears and goes.
  - A book opens on the page the reader left off on; the stored position is a
    percent, so that is the page it rounds to.

## Primitives

Radix owns the behaviour — focus traps, escape handling, collision-aware
positioning, keyboard navigation. The sizing and type are ours:

| Primitive | Ours |
| :--- | :--- |
| `button` | `--h-control`, `--text-byline` |
| `input` | `--h-input`, `--text-byline` |
| `tabs` | `--h-tab`, `--text-ui` |
| `command` | `--cmdk-input`, `--cmdk-row`, `--cmdk-inset` |
| `popover` | `--radius-card`, no border, `shadow-popover` |
| `tooltip` | `--radius-md`, `px-2 py-[5px]`, `--text-meta`, `shadow-tip` |
| `dialog` | `--radius-panel`, no border, `shadow-panel` |

Layers are a scale: `--z-drop` 50, `--z-modal` 60.

A value a component needs that is not a token is a gap in the system, not a
reason for a magic number.