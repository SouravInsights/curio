"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";
import styles from "./Showcase.module.css";

type Chapter = {
  id: string;
  label: string;
  title: string;
  body: string;
  image: string;
  alt: string;
  width: number;
  height: number;
  inset?: {
    image: string;
    alt: string;
    width: number;
    height: number;
  };
};

const CHAPTERS: Chapter[] = [
  {
    id: "review",
    label: "Review & Today",
    title: "Remember what you read.",
    body: "Your highlights become review cards. Today adds one piece to read and one line to remember, at the hour you choose.",
    image: "/curio-shots/spaced-repetition-review-cards.webp",
    alt: "A Curio review card with a hidden highlight and four recall grades",
    width: 1600,
    height: 1067,
    inset: {
      image: "/curio-shots/daily-briefings.webp",
      alt: "Today in Curio, with one piece to read and one highlight to remember",
      width: 1600,
      height: 1067,
    },
  },
  {
    id: "reader",
    label: "Reader",
    title: "Just the article.",
    body: "Focus mode hides the rest. ⌘K opens every command, and ? shows the keys.",
    image: "/curio-shots/fullscreen-reader.webp",
    alt: "An article open in the distraction-free Curio reader",
    width: 1600,
    height: 1067,
    inset: {
      image: "/curio-shots/shortcuts.webp",
      alt: "The Curio keyboard shortcuts sheet",
      width: 1600,
      height: 1000,
    },
  },
  {
    id: "share",
    label: "Share",
    title: "Send the line.",
    body: "Make a post, story, or square. The quote, title, and source stay editable.",
    image: "/curio-shots/share-highlights-tool.webp",
    alt: "The Curio quote studio with a highlighted passage and its source",
    width: 1600,
    height: 1067,
  },
  {
    id: "discover",
    label: "Discover",
    title: "Find a list. Follow its reader.",
    body: "Browse published reading lists, save one to your library, and follow the people who made them.",
    image: "/curio-shots/discover-reading-lists.webp",
    alt: "Published reading lists in Curio Discover",
    width: 1600,
    height: 1067,
    inset: {
      image: "/curio-shots/discover-people.webp",
      alt: "Readers to follow in Curio Discover",
      width: 1600,
      height: 1067,
    },
  },
  {
    id: "co-reader",
    label: "Co-reader",
    title: "Ask. Check the source.",
    body: "Curio answers beside the article, with citations from the exact lines in your library.",
    image: "/curio-shots/co-reader.webp",
    alt: "A co-reader answer beside an article, with citations to the source",
    width: 1600,
    height: 1067,
  },
];

/**
 * The product as a film, not a feature grid. Each chapter owns a full screen:
 * one sentence, one real product surface, and room to look at it.
 */
export function Showcase() {
  const ref = useRef<HTMLElement>(null);
  const filmRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useFilm(ref, filmRef, setActive);

  return (
    <section ref={ref} className={styles.showcase} data-enhanced="false" aria-label="Curio in use">
      <div ref={filmRef} className={styles.film}>
        <div className={styles.stage} aria-hidden="true">
          {CHAPTERS.map((chapter, index) => (
            <div
              className={styles.stageScene}
              data-active={active === index ? "true" : "false"}
              key={chapter.id}
            >
              <div className={styles.stageInner}>
                <Visual chapter={chapter} decorative />
              </div>
            </div>
          ))}
        </div>

        <div className={styles.chapters}>
          {CHAPTERS.map((chapter, index) => (
            <section
              className={styles.chapter}
              data-active={active === index ? "true" : "false"}
              aria-labelledby={`${chapter.id}-title`}
              key={chapter.id}
            >
              <div className={styles.copy}>
                <p className={styles.label}>{chapter.label}</p>
                <h2 className={styles.title} id={`${chapter.id}-title`}>
                  {chapter.title}
                </h2>
                <p className={styles.body}>{chapter.body}</p>
              </div>

              <div className={styles.inlineVisual}>
                <Visual chapter={chapter} />
              </div>
            </section>
          ))}
        </div>
      </div>

      <Agents />
    </section>
  );
}

function Visual({ chapter, decorative = false }: { chapter: Chapter; decorative?: boolean }) {
  return (
    <div className={styles.visual}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={styles.screen}
        src={chapter.image}
        alt={decorative ? "" : chapter.alt}
        width={chapter.width}
        height={chapter.height}
        loading="lazy"
        decoding="async"
      />
      {chapter.inset ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.inset}
          src={chapter.inset.image}
          alt={decorative ? "" : chapter.inset.alt}
          width={chapter.inset.width}
          height={chapter.inset.height}
          loading="lazy"
          decoding="async"
        />
      ) : null}
    </div>
  );
}

/** Scroll only chooses the chapter. CSS handles the dissolve between screens. */
function useFilm(
  ref: React.RefObject<HTMLElement | null>,
  filmRef: React.RefObject<HTMLDivElement | null>,
  setActive: (index: number) => void,
) {
  useEffect(() => {
    const root = ref.current;
    const film = filmRef.current;
    if (!root || !film) return undefined;

    const media = window.matchMedia(
      "(min-width: 761px) and (prefers-reduced-motion: no-preference)",
    );
    let frame = 0;

    const update = () => {
      frame = 0;
      const enhanced = media.matches;
      root.dataset.enhanced = String(enhanced);

      if (!enhanced) {
        setActive(-1);
        return;
      }

      const top = film.getBoundingClientRect().top + window.scrollY;
      const distance = Math.max(1, film.offsetHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, (window.scrollY - top) / distance));
      const next = Math.min(CHAPTERS.length - 1, Math.floor(progress * CHAPTERS.length));
      setActive(next);
    };

    const kick = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    media.addEventListener("change", kick);

    return () => {
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      media.removeEventListener("change", kick);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, filmRef, setActive]);
}

const CLIENTS = ["Claude", "ChatGPT", "Cursor", "Gemini"];

function Agents() {
  return (
    <section className={styles.agents} aria-labelledby="agents-title">
      <div className={styles.agentInner}>
        <p className={styles.label}>MCP · CLI · HTTP API</p>
        <h2 className={styles.agentTitle} id="agents-title">
          Connect your other tools.
        </h2>
        <p className={styles.agentBody}>
          The same library, open to the tools you already use. Search it, quote it, and add to it.
        </p>

        <ul className={styles.clients} aria-label="Works with Claude, ChatGPT, Cursor and Gemini">
          {CLIENTS.map((client) => (
            <li key={client}>{client}</li>
          ))}
        </ul>

        <div className={styles.agentLinks}>
          <a href="/docs">
            Connect an agent
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
          <a href="/docs/api">
            Read the API
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
