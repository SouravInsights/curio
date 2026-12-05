"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUpRight, Pause, Play } from "@phosphor-icons/react";
import { CHATGPT_CONNECT, CLAUDE_CONNECT } from "@/lib/connectors";
import styles from "./Showcase.module.css";

type Scene = {
  id: string;
  label: string;
  title: string;
  body: string;
  image: string;
  alt: string;
};

const SCENES: Scene[] = [
  {
    id: "review",
    label: "Review",
    title: "The line comes back.",
    body: "Again, Hard, Good, or Easy sets when each highlight returns. You choose the line and do the remembering.",
    image: "/curio-shots/spaced-repetition-review-cards.webp",
    alt: "A Curio review card with a hidden highlight and four recall grades",
  },
  {
    id: "today",
    label: "Today",
    title: "One piece. One line.",
    body: "A daily pick from your library and a highlight worth remembering, delivered at the hour you choose.",
    image: "/curio-shots/daily-briefings.webp",
    alt: "Today in Curio, with one piece to read and one highlight to remember",
  },
  {
    id: "reader",
    label: "Reader",
    title: "Just the article.",
    body: "Focus mode removes the chrome. ⌘K opens every command, and ? shows the keyboard map.",
    image: "/curio-shots/fullscreen-reader.webp",
    alt: "An article open in the distraction-free Curio reader",
  },
  {
    id: "share",
    label: "Share",
    title: "Send the line.",
    body: "Turn a highlight into a post, story, or square. The quote and its source stay attached.",
    image: "/curio-shots/share-highlights-tool.webp",
    alt: "The Curio quote studio with a highlighted passage and its source",
  },
  {
    id: "discover",
    label: "Discover",
    title: "Find a list. Follow its reader.",
    body: "No ranked feed. Find a reading list, save it, and follow the person whose taste led you there.",
    image: "/curio-shots/discover-reading-lists.webp",
    alt: "Published reading lists in Curio Discover",
  },
  {
    id: "co-reader",
    label: "Co-reader",
    title: "Ask. Check the source.",
    body: "Curio answers beside the article and points to the exact lines it used.",
    image: "/curio-shots/co-reader.webp",
    alt: "A co-reader answer beside an article, with citations to the source",
  },
];

const AUTOPLAY_MS = 3500;

/**
 * A product tour that moves on its own and stops the moment someone takes
 * control. One stable frame, one complete screenshot, no scroll-jacking.
 */
export function Showcase() {
  const sectionRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(true);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [focusWithin, setFocusWithin] = useState(false);
  const [reduced, setReduced] = useState(false);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const playing = auto && inView && pageVisible && !focusWithin && !reduced;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry?.isIntersecting ?? false),
      { threshold: 0.3 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => setReduced(motion.matches);

    onVisibility();
    onMotion();
    document.addEventListener("visibilitychange", onVisibility);
    motion.addEventListener("change", onMotion);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", onMotion);
    };
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setTimeout(() => {
      setActive((current) => (current + 1) % SCENES.length);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [active, playing]);

  const select = (index: number) => {
    setActive(index);
    setAuto(false);
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let next: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = (index + 1) % SCENES.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (index - 1 + SCENES.length) % SCENES.length;
    }
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = SCENES.length - 1;
    if (next === undefined) return;

    event.preventDefault();
    select(next);
    tabs.current[next]?.focus();
  };

  return (
    <section
      ref={sectionRef}
      className={styles.showcase}
      data-playing={playing ? "true" : "false"}
      aria-labelledby="showcase-title"
      onFocusCapture={(event) => {
        setFocusWithin(
          (event.target as HTMLElement).getAttribute("role") === "tab",
        );
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocusWithin(false);
        }
      }}
    >
      <div className={styles.inner}>
        <header className={styles.header}>
          <h2 className={styles.title} id="showcase-title">
            A look inside.
          </h2>
          <p className={styles.support}>
            Six parts of Curio, shown as they are.
          </p>
        </header>

        <div className={styles.tour}>
          <div className={styles.tourNav}>
            <div
              className={styles.tabs}
              role="tablist"
              aria-label="Choose a product screen"
            >
              {SCENES.map((scene, index) => (
                <button
                  className={styles.tab}
                  type="button"
                  role="tab"
                  id={`showcase-tab-${scene.id}`}
                  aria-selected={active === index}
                  aria-controls={`showcase-panel-${scene.id}`}
                  tabIndex={active === index ? 0 : -1}
                  onClick={() => select(index)}
                  onKeyDown={(event) => onKeyDown(event, index)}
                  ref={(node) => {
                    tabs.current[index] = node;
                  }}
                  key={scene.id}
                >
                  <span className={styles.tabIndex} aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{scene.label}</span>
                </button>
              ))}
            </div>

            {!reduced ? (
              <button
                className={styles.autoplay}
                type="button"
                aria-pressed={auto}
                onClick={() => setAuto((value) => !value)}
              >
                {auto ? (
                  <Pause size={12} weight="fill" aria-hidden="true" />
                ) : (
                  <Play size={12} weight="fill" aria-hidden="true" />
                )}
                {auto ? "Pause tour" : "Play tour"}
              </button>
            ) : null}
          </div>

          <div className={styles.stage}>
            {SCENES.map((scene, index) => (
              <section
                className={styles.panel}
                role="tabpanel"
                id={`showcase-panel-${scene.id}`}
                aria-labelledby={`showcase-tab-${scene.id}`}
                aria-hidden={active !== index}
                data-active={active === index ? "true" : "false"}
                key={scene.id}
              >
                <div className={styles.screen}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={scene.image}
                    alt={scene.alt}
                    width={1600}
                    height={1067}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                  />
                </div>
                <div className={styles.caption}>
                  <span className={styles.captionIndex} aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3>{scene.title}</h3>
                  <p>{scene.body}</p>
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>

      <Agents />
    </section>
  );
}

const CLIENTS = [
  { name: "Claude", light: "/logos/claude.svg", href: CLAUDE_CONNECT },
  {
    name: "ChatGPT",
    light: "/logos/chatgpt-light.svg",
    dark: "/logos/chatgpt-dark.svg",
    href: CHATGPT_CONNECT,
  },
  {
    name: "Cursor",
    light: "/logos/cursor-light.svg",
    dark: "/logos/cursor-dark.svg",
    href: "/docs/connectors/local",
  },
  { name: "Gemini", light: "/logos/gemini.svg", href: "/docs/connectors/local" },
];

function Agents() {
  return (
    <section className={styles.agents} aria-labelledby="agents-title">
      <div className={styles.agentInner}>
        <div className={styles.agentCopy}>
          <h2 className={styles.agentTitle} id="agents-title">
            Connect your other tools.
          </h2>
          <p className={styles.agentBody}>
            The same library, open to the tools you already use. Search it,
            quote it, and add to it.
          </p>
          <div className={styles.agentCtas}>
            <a className={styles.agentCta} href={CLAUDE_CONNECT}>
              Connect to Claude
            </a>
            <a className={styles.agentCta} href={CHATGPT_CONNECT}>
              Connect to ChatGPT
            </a>
          </div>
          <p className={styles.agentHint}>
            One click, no API key. For Cursor, VS Code and Cline, run{" "}
            <code>curio mcp install &lt;client&gt;</code> or read the{" "}
            <a href="/docs/connectors/local">setup guide</a>.
          </p>
          <div className={styles.agentLinks}>
            <a href="/docs">
              Connect an agent
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <a href="/docs/reference/api">
              Read the API
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
        </div>

        <ul
          className={styles.clients}
          aria-label="Works with Claude, ChatGPT, Cursor and Gemini"
        >
          {CLIENTS.map((client) => (
            <li key={client.name}>
              <a
                className={styles.client}
                href={client.href}
                aria-label={`Connect ${client.name}`}
              >
                <span className={styles.clientLead}>
                  <span className={styles.clientMark} aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      className={`${styles.clientLogo} ${client.dark ? styles.clientLogoLight : ""}`}
                      src={client.light}
                      alt=""
                      width={22}
                      height={22}
                    />
                    {client.dark ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className={`${styles.clientLogo} ${styles.clientLogoDark}`}
                        src={client.dark}
                        alt=""
                        width={22}
                        height={22}
                      />
                    ) : null}
                  </span>
                  <span className={styles.clientName}>{client.name}</span>
                </span>
                <ArrowUpRight
                  className={styles.clientArrow}
                  size={16}
                  aria-hidden="true"
                />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
