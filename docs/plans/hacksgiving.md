# Hacksgiving: what is left

The hackathon closes at midnight PST, 29 November. This is the gap list and the
order to close it in. Read [`../handoff.md`](../handoff.md) for the state of the
code; this is only about what the judges see.

## The rules

1. An agent that runs on a Fly **Sprite**.
2. It uses at least one Sprites **connector**.
3. Built during 23–29 November.
4. Submit a link to the code, a demo, and a sentence or two about what it does.
5. Post it on X, Bluesky, LinkedIn or Reddit, tagging **@flydotio**.

Video demos are called out as earning bonus points. Prizes are a grand prize, a
second place, and a Weird Uncle award for the strangest agent.

## Where it stands

| Requirement | State |
| :--- | :--- |
| Runs on a Sprite | **Met.** `curio-api` and `curio-plan` are both supervised services on `curio-agent`. |
| Uses a connector | **Partly.** OpenRouter, and it is the model. A second one is item 4. |
| Built in the window | **Met.** First commit 26 November, last today. |
| Code | **Met.** Public, one commit for the feature. |
| Demo | **Missing.** |
| Post | **Missing.** |
| Description | **Missing.** |

The two technical rules are satisfied. The three submission artifacts are not,
and they are what the rules actually ask for. Everything below is ordered by how
much it moves the outcome.

## 1. The demo video

Two to three minutes. It is the only required artifact that also earns bonus
points, and it carries the whole submission: a judge who signs up sees an empty
library and cannot evaluate anything without it.

| Time | Shot |
| :--- | :--- |
| 0:00 | The problem, one line: you save forty things, read four, and forget the highlights. |
| 0:15 | Open Curio. A real article, a real highlight, the library beside it. |
| 0:35 | Ask "what have I read about minimalism?" The answer cites lines. Tap a citation and land on the exact line. |
| 1:00 | Today: one thing to read, one to remember, with the reason it picked them. |
| 1:20 | **The inbox.** The briefing arrived at 7am while you slept. This is the shot that wins. |
| 1:40 | **The harness.** In Claude or ChatGPT: `@Curio what did I read about SQLite?`, answered from your library. No other entry will have this. |
| 2:10 | The Sprite: `sprite-env services list`, and the connector doing the model calls with no key on the box. |
| 2:30 | Close on the stance, below. |

## 2. The post

X, LinkedIn, and Reddit (r/LocalLLaMA or r/SideProject), tagging **@flydotio**.
The video attached, the script above as the text.

## 3. The description

> Curio is a reading agent that runs on a Sprite. It reads everything you save,
> articles, newsletters, books and PDFs, into citable line spans, then works for
> you without being asked: one piece to read and one highlight to remember, every
> morning, by email. It is also a harness, so the agent you already use can read
> the same library over MCP.

## 4. The second connector

An hour, and half of it is in the Fly org rather than the repo.

The connector is OpenRouter today, which is a model proxy, and
[`../deployment.md`](../deployment.md) already worries that it "stands in for
one". The briefing email goes out through a `RESEND_API_KEY` sitting in the box,
which is the exact thing a connector exists to avoid.

The code already supports the alternative. `services/email.ts` reads
`SPRITES_EMAIL_URL` and uses it instead of the key; it was built that way and
never switched on. Add a **Resend** connector in the Fly organization, grant it
to `curio-agent`, and set:

```
SPRITES_EMAIL_URL=https://api.sprites.dev/v1/gateway/resend/<connection_id>
```

Then remove `RESEND_API_KEY` from the Sprite's `.env` and restart `curio-plan`.
The result is two connectors, both doing visible work, and no credential in the
box at all.

## 5. More to read

Thirty minutes. The library holds **4 documents**, and search, connections and
triage all demo badly on four. A real bookmarks file gets it to a dozen:

```bash
curio import ~/bookmarks.html
```

This is also the cheapest way to make the video look like a product rather than
a demo.

## 6. The empty app

A judge who signs up sees nothing. The video carries that load, which is why it
is first. To close it properly: a "load a sample library" action on the empty
state, reading a small bundled list through the normal pipeline. An afternoon,
not an hour, so only if the rest is done.

## The stance to sell

Every other agent this week will read *for* you. Curio refuses to. It will not
summarise an unread piece, it will not read the backlog overnight, and its whole
design bends toward putting your eyes on the page. It is the only agent in the
room whose success is measured by you closing the app.

That is the Weird Uncle angle, and it is true rather than a bit.

## Who does what

| | |
| :--- | :--- |
| **You** | The video, the post, the submission. Nobody else can record your voice or post from your account. Add the Resend connector in the org. |
| **The agent** | Item 4's config once the connector exists, item 5, and item 6 if there is time. |
