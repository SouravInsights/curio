import { Curio } from "@curio/ui/components/curio/mascot";
import styles from "./Showcase.module.css";

type Feature = {
  id: string;
  label: string;
  title: string;
  body: string;
  points: string[];
  image: string;
  alt: string;
  width: number;
  height: number;
  /** A second, smaller screen laid over the first. */
  inset?: { image: string; alt: string; width: number; height: number };
};

const FEATURES: Feature[] = [
  {
    id: "review",
    label: "Remember",
    title: "Your highlights come back before they fade.",
    body: "Every line you mark becomes a review card. Curio hides the words, asks you to recall them, and schedules the next return from how it went.",
    points: [
      "Again, Hard, Good, Easy, each showing the interval it sets",
      "Your own highlight is the prompt, not a generated quiz",
      "One tap returns to the line in context",
    ],
    image: "/curio-shots/spaced-repetition-review-cards.webp",
    alt: "A Curio review card with a hidden highlight, a Reveal button, and Again, Hard, Good and Easy intervals",
    width: 1600,
    height: 1067,
  },
  {
    id: "share",
    label: "Share",
    title: "A line worth keeping is worth sending.",
    body: "Turn a highlight into a card for a feed or a story, with the source attached. Set the words, choose a design, and save the image or copy it straight to the clipboard.",
    points: [
      "Post, story and square sizes",
      "Four designs with colour variants",
      "The quote, title and source stay yours to edit",
    ],
    image: "/curio-shots/share-highlights-tool.webp",
    alt: "The Curio quote studio turning a highlighted sentence into a shareable card",
    width: 1600,
    height: 1067,
  },
  {
    id: "discover",
    label: "Discover",
    title: "Shared by readers, not ranked by a feed.",
    body: "Publish an ordered reading list and it appears in Discover. Follow the readers whose taste you trust. Nothing is ranked, nothing is pushed, and your library stays private until you publish.",
    points: [
      "Lists, people, and a feed of readers you follow",
      "Add a whole list to your library in one go",
      "Edit or take down a list whenever you like",
    ],
    image: "/curio-shots/discover-reading-lists.webp",
    alt: "Discover in Curio, showing reading lists published by other readers",
    width: 1600,
    height: 1067,
  },
  {
    id: "co-reader",
    label: "Co-reader",
    title: "Company for the page you are on.",
    body: "Ask about the piece beside it, then find where it agrees, argues or connects with the rest of your library. Every answer opens on the exact lines it used.",
    points: [
      "A conversation that stays with the document",
      "Connections across everything you have read",
      "Citations from the library, never invented sources",
    ],
    image: "/curio-shots/co-reader.webp",
    alt: "The Curio co-reader answering a question beside an article, with connections to other reading",
    width: 1600,
    height: 1067,
  },
  {
    id: "briefing",
    label: "Briefing",
    title: "One useful thing each morning.",
    body: "Curio writes one plan a day: a piece worth your time and a highlight worth remembering, each with a reason and a line to open. It waits in Today, and arrives by email if you want it.",
    points: [
      "Delivered at your hour, in your timezone",
      "It routes your attention and never reads for you",
      "The same plan is available to your other agents",
    ],
    image: "/curio-shots/daily-briefings.webp",
    alt: "Today in Curio: one piece to read and one highlight to remember, with the reasons they were picked",
    width: 1600,
    height: 1067,
  },
  {
    id: "reader",
    label: "Reader",
    title: "Nothing between you and the page.",
    body: "A quiet reading column, a focus mode, and a command palette for everything else. Every action has a key, and the whole map is one press away.",
    points: [
      "F for focus, ⌘K for any command",
      "? for the full keyboard map",
      "Light or dark, serif or sans, at your size",
    ],
    image: "/curio-shots/fullscreen-reader.webp",
    alt: "A distraction-free article in the Curio reader",
    width: 1600,
    height: 1067,
    inset: {
      image: "/curio-shots/shortcuts.webp",
      alt: "The Curio keyboard shortcuts sheet",
      width: 1600,
      height: 1000,
    },
  },
];

/**
 * What Curio actually does, in the product's own screens.
 *
 * The page above this makes a promise. These are the small, specific things
 * that keep it: recall, sharing, company, a daily plan, and a reader that gets
 * out of the way. The last panel is the door out to other agents and the API.
 */
export function Showcase() {
  return (
    <section className={styles.showcase} aria-label="What Curio does">
      <div className={styles.features}>
        {FEATURES.map((feature, index) => (
          <article
            className={styles.feature}
            data-flip={index % 2 === 1 ? "true" : "false"}
            key={feature.id}
            aria-labelledby={`${feature.id}-title`}
          >
            <div className={styles.copy}>
              <p className={styles.label}>{feature.label}</p>
              <h3 className={styles.featureTitle} id={`${feature.id}-title`}>
                {feature.title}
              </h3>
              <p className={styles.body}>{feature.body}</p>
              <ul className={styles.points}>
                {feature.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>

            <div className={styles.media} data-inset={feature.inset ? "true" : "false"}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={styles.screen}
                src={feature.image}
                alt={feature.alt}
                width={feature.width}
                height={feature.height}
                loading="lazy"
                decoding="async"
              />
              {feature.inset ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className={styles.inset}
                  src={feature.inset.image}
                  alt={feature.inset.alt}
                  width={feature.inset.width}
                  height={feature.inset.height}
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
            </div>
          </article>
        ))}
      </div>

      <Agents />
    </section>
  );
}

const CLIENTS = [
  { name: "Claude", src: "/logos/claude.svg" },
  { name: "ChatGPT", light: "/logos/chatgpt-light.svg", dark: "/logos/chatgpt-dark.svg" },
  { name: "Cursor", light: "/logos/cursor-light.svg", dark: "/logos/cursor-dark.svg" },
  { name: "Gemini", src: "/logos/gemini.svg" },
];

/** The door out: the same library over MCP, a CLI, and the HTTP API. */
function Agents() {
  return (
    <section className={styles.agents} aria-labelledby="agents-title">
      <div className={styles.agentCopy}>
        <p className={styles.label}>Your other agents</p>
        <h3 className={styles.agentTitle} id="agents-title">
          The same library, wherever you think.
        </h3>
        <p className={styles.body}>
          Curio speaks MCP and ships a CLI. Connect the agents you already use, install the reading
          skills, and let them search, quote and write to the same library. The HTTP API is open
          too, with the same key.
        </p>

        <ul className={styles.clients} aria-label="Works with Claude, ChatGPT, Cursor and Gemini">
          {CLIENTS.map((client) => (
            <li key={client.name}>
              {client.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={client.src} alt="" />
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className={styles.lightLogo} src={client.light} alt="" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className={styles.darkLogo} src={client.dark} alt="" />
                </>
              )}
              <span>{client.name}</span>
            </li>
          ))}
        </ul>

        <div className={styles.agentLinks}>
          <a href="/docs">Connect an agent</a>
          <a href="/docs/api">Read the HTTP API</a>
        </div>
      </div>

      <div className={styles.code}>
        <div className={styles.codeBlock}>
          <p className={styles.codeLabel}>MCP</p>
          <pre>
            <code>{`{
  "mcpServers": {
    "curio": {
      "url": "https://curio.souravinsights.com/mcp",
      "headers": {
        "Authorization": "Bearer curio_…"
      }
    }
  }
}`}</code>
          </pre>
        </div>
        <div className={styles.codeBlock}>
          <p className={styles.codeLabel}>HTTP API</p>
          <pre>
            <code>{`curl "https://curio.souravinsights.com/api/v1/search?q=attention" \\
  -H "Authorization: Bearer curio_…"

# passages come back with documentId,
# startLine and endLine`}</code>
          </pre>
        </div>
      </div>

      <span className={styles.agentMascot} aria-hidden="true">
        <Curio size={44} still />
      </span>
    </section>
  );
}
