# Mobile

The phone shows one screen at a time. This is the whole map: what sits in the
tab bar, what is pushed, what is an overlay, and the rules that decide. The
reader's own look and motion are in [`design.md`](design.md).

## The rule

**The tab bar hides for exactly one screen: the reader.**

The bar is the phone's whole navigation, so it stands on every destination:
Today, Library and Search, the Discover index and its lists and profiles, Ask,
the More screens, and a Settings room. A detail keeps a back to its index; the
bar stays, so navigation is never lost.

The reader is the one immersive screen. It owns all four edges, reveals its own
chrome on a tap, and its back returns to the tab it was opened from.

## Every destination

| Screen | State | Tab bar | Back |
| :--- | :--- | :--- | :--- |
| Today | `view = today` | yes | none |
| Library | `view = library` | yes | none |
| Search | `view = search` | yes | none |
| Discover index | `view = discover`, no item | yes | none |
| A list or a reader's profile | `view = discover`, item open | yes | to the index |
| Ask | `view = curio` | yes | none |
| Highlights | `view = highlights` | yes | none |
| Review | `view = review` | yes | none |
| Topics index | `view = topics` | yes | none |
| One topic | `view = topics`, topic open | yes | to the index |
| Settings index | `view = settings` | yes | none |
| One settings room | `view = settings`, room open | yes | to the index |
| The reader | any view, a document open | no | to the tab underneath |

## The tab bar

Five at the outside. Eight tabs is 48px each on a phone — icon and label pressed
together, every one a mis-tap — so the five opened daily keep the bar and the
rest live in More.

| Reader | Tabs |
| :--- | :--- |
| Signed in | Today · Library · Discover · Ask · More |
| Guest | Discover · Library · More |

More holds Search, Highlights, Review, Topics and Settings. Picking one makes
More the active tab.

A tab remembers where you were. Switching away from Discover keeps the list you
had open, and coming back returns to it. Picking the tab you are already on goes
back to its root, the way a native tab bar does: a second tap on Discover from a
list returns to the index.

## The reader

The reader is a screen pushed over the tab it was opened from. It hides the tab
bar and draws its own chrome: a top bar and a bottom bar, both off screen until
a tap. Opening a document pushes a history entry, so its back button and the
browser's back gesture both return to the tab underneath instead of leaving the
app.

## Overlays

Not screens. They sit over whatever is showing, and closing one returns to it.

| Overlay | Opens from |
| :--- | :--- |
| More | the More tab |
| Ask Curio | the reader's top bar |
| Past conversations | Ask |
| The palette and the keymap | `⌘K`, or the library's search |
| Share quote | a mark in the reader |
| Sign in | the guest gates and the More sheet |
| Publish a list | the library's select mode, a topic, a list |

## Safe areas

The top is `env(safe-area-inset-top)` on every header (`header-bar` in
`globals.css`), so a notch never covers a title. The bottom is
`env(safe-area-inset-bottom)` on the tab bar and on the reader's bottom chrome,
so the home indicator never covers a control.

## What this is not

- **One document at a time.** The tab bar is hidden while reading, so tabs
  cannot be switched without closing the reader. There is no per-tab reader
  stack, because it could never be seen.
- **No gesture between tabs.** Tabs are taps. The only gestures are the reader's
  page turn and the platform's back.

## Where it lives

| Piece | File |
| :--- | :--- |
| The tab bar, the screens, the overlays | `apps/web/src/shell/Shell.tsx` |
| The tab bar item | `MobileTab` in `Shell.tsx` |
| The reader's chrome | `MobileReaderHeader`, `MobileTopChrome`, `MobileBottomChrome` in `apps/web/src/reader/Reader.tsx` |
| The reader's filmstrip and scrubber | `apps/web/src/reader/BookStage.tsx` |
| The safe-area headers and the tab height | `apps/web/app/globals.css` |
