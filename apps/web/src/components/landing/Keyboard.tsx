"use client";

import { memo, useEffect, useRef, useState } from "react";
import { CornersOut, Star } from "@phosphor-icons/react";
import { Kbd } from "@curio/ui/components/ui/kbd";
import { keyFor } from "@/lib/shortcuts";
import { Markdown } from "@/components/Markdown";
import { APPEARANCE_DEFAULT, appearanceStyle } from "@/components/ReaderAppearance";
import { KEYBOARD_ARTICLES } from "./keyboardArticles";
import styles from "./Keyboard.module.css";

const ACTIONS = [
  { id: "next", key: keyFor("next") },
  { id: "previous", key: keyFor("previous") },
  { id: "star", key: keyFor("star") },
  { id: "focus", key: keyFor("focus") },
] as const;

type Action = (typeof ACTIONS)[number]["id"];

// A slow, nearly continuous typing pass keeps the controls discoverable.
// After real input, give the reader a little more quiet before it resumes.
const KEY_HINT_MS = 1800;
const KEY_HINT_INTERVAL_MS = 2200;
const KEY_HINT_QUIET_AFTER_INPUT_MS = 4000;

// The reader's remote images reserve their intrinsic box before the bytes
// arrive. Without this, a picture landing halfway down an article moves every
// paragraph below it.
const IMAGE_SIZES = {
  "https://brandur.org/assets/images/minimalism/sr71.jpg": {
    width: 650,
    height: 436,
  },
  "https://brandur.org/assets/images/minimalism/fire.jpg": {
    width: 650,
    height: 430,
  },
  "https://brandur.org/assets/images/minimalism/sea.jpg": {
    width: 650,
    height: 430,
  },
  "https://fs.blog/wp-content/uploads/2018/04/first-principles-white.jpg": {
    width: 600,
    height: 600,
  },
} as const;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function articleMarkdown(markdown: string, title: string): string {
  return markdown.replace(/^#\s+(.+?)\s*\n+/, (match, text: string) =>
    text.trim().toLowerCase() === title.trim().toLowerCase() ? "" : match,
  );
}

// A star or a keycap press must not re-parse a 12,000-word article. The
// controls change around the body, not the body itself.
const ArticleBody = memo(function ArticleBody({
  markdown,
  title,
}: {
  markdown: string;
  title: string;
}) {
  return <Markdown imageSizes={IMAGE_SIZES}>{articleMarkdown(markdown, title)}</Markdown>;
});

/**
 * A reading surface, not a shortcut cheat-sheet. The complete articles, their
 * navigation, star, and focus mode are real; the keys are the app's bindings.
 */
export function Keyboard() {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<"next" | "previous">("next");
  const [starred, setStarred] = useState<Record<number, boolean>>({});
  const [focus, setFocus] = useState(false);
  const [status, setStatus] = useState("Reader ready.");
  const [pressed, setPressed] = useState<Action | null>(null);
  const [keyHint, setKeyHint] = useState(false);
  const [readerVisible, setReaderVisible] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const onScreen = useRef(false);
  const pauseHintsUntil = useRef(0);
  const piece = KEYBOARD_ARTICLES[index]!;
  const isStarred = Boolean(starred[piece.id]);
  const host = hostOf(piece.url);
  const source = piece.site || host;
  const readMinutes = Math.max(1, Math.round(piece.wordCount / 200));
  const saved = new Date(piece.addedAt).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const meta = [piece.author, `${readMinutes} min read`, `saved ${saved}`]
    .filter(Boolean)
    .join(" · ");

  function tap(action: Action) {
    // A real press takes over from the demonstration immediately.
    pauseHintsUntil.current = Date.now() + KEY_HINT_QUIET_AFTER_INPUT_MS;
    setKeyHint(false);
    setPressed(action);
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => setPressed(null), 160);
  }

  function run(action: Action) {
    tap(action);
    if (action === "next" || action === "previous") {
      const delta = action === "next" ? 1 : -1;
      const next = (index + delta + KEYBOARD_ARTICLES.length) % KEYBOARD_ARTICLES.length;
      const nextPiece = KEYBOARD_ARTICLES[next]!;
      if (scroller.current) scroller.current.scrollTop = 0;
      if (progress.current) progress.current.style.transform = "scaleX(0)";
      setDirection(action);
      setIndex(next);
      setStatus(
        `${nextPiece.title}, by ${nextPiece.author || hostOf(nextPiece.url)}. ${
          starred[nextPiece.id] ? "Starred." : "Not starred."
        }`,
      );
      return;
    }

    if (action === "star") {
      const next = !isStarred;
      setStarred((current) => ({ ...current, [piece.id]: next }));
      setStatus(next ? `${piece.title} starred.` : `${piece.title} unstarred.`);
      return;
    }

    setFocus((current) => !current);
    setStatus(focus ? "Focus mode off." : "Focus mode on. Press F or Escape to return.");
  }

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry && entry.intersectionRatio >= 0.45);
        onScreen.current = visible;
        setReaderVisible(visible);
        if (!visible) setKeyHint(false);
      },
      { threshold: 0.45 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  // Autoplay the affordance. It does not depend on hover, focus, or a first
  // click, and it keeps coming back after the reader has looked away.
  useEffect(() => {
    if (!readerVisible) return;
    let cycleTimer: number | undefined;
    let stopTimer: number | undefined;

    const queue = (delay: number) => {
      cycleTimer = window.setTimeout(() => {
        const quietFor = pauseHintsUntil.current - Date.now();
        if (quietFor > 0) {
          queue(quietFor + 100);
          return;
        }
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (!reduced) {
          setKeyHint(true);
          stopTimer = window.setTimeout(() => setKeyHint(false), KEY_HINT_MS);
        }
        queue(KEY_HINT_INTERVAL_MS);
      }, delay);
    };

    queue(450);
    return () => {
      if (cycleTimer !== undefined) window.clearTimeout(cycleTimer);
      if (stopTimer !== undefined) window.clearTimeout(stopTimer);
    };
  }, [readerVisible]);

  useEffect(
    () => () => {
      if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    },
    [],
  );

  function onArticleScroll() {
    const element = scroller.current;
    if (!element || !progress.current) return;
    const max = element.scrollHeight - element.clientHeight;
    progress.current.style.transform = `scaleX(${max <= 0 ? 0 : element.scrollTop / max})`;
  }

  // Once the reader is on screen, its keys should just work. Requiring a
  // particular child to be focused makes the demo feel broken.
  useEffect(() => {
    function onWindowKeyDown(event: globalThis.KeyboardEvent) {
      if (
        !onScreen.current ||
        event.defaultPrevented ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      if (event.key === "Escape" && focus) {
        event.preventDefault();
        setFocus(false);
        setStatus("Focus mode off.");
        return;
      }

      const key = event.key.toLowerCase();
      const action = ACTIONS.find((item) => item.key.toLowerCase() === key)?.id;
      if (!action) return;
      event.preventDefault();
      run(action);
    }

    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [focus, index, isStarred, piece, starred]);

  return (
    <section ref={sectionRef} className={styles.keyboard} aria-labelledby="keyboard-title">
      <div className={styles.inner}>
        <header className={styles.header}>
          <h2 id="keyboard-title">The next piece is one key away.</h2>
          <p id="keyboard-help">Move, keep, and focus with the same keys Curio uses.</p>
        </header>

        <div className={styles.reader} data-focus={focus ? "true" : "false"}>
          <div className={styles.progressTrack} aria-hidden="true">
            <div ref={progress} className={styles.progress} />
          </div>
          <div className={styles.readerTop}>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.starAction}
                onClick={() => run("star")}
                aria-label={isStarred ? "Unstar" : "Star"}
                aria-pressed={isStarred}
                aria-keyshortcuts={keyFor("star")}
                data-order="0"
                data-hint={keyHint ? "true" : "false"}
              >
                <Kbd
                  className={styles.keycap}
                  data-order="0"
                  data-hint={keyHint ? "true" : "false"}
                  data-pressed={pressed === "star" ? "true" : "false"}
                >
                  {keyFor("star")}
                </Kbd>
                <Star size={15} weight={isStarred ? "fill" : "regular"} aria-hidden="true" />
                <span className={styles.actionLabels} aria-hidden="true">
                  <span data-hidden={isStarred ? "true" : "false"}>Star</span>
                  <span data-hidden={isStarred ? "false" : "true"}>Starred</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => run("focus")}
                aria-label={focus ? "Exit focus mode" : "Focus mode"}
                aria-pressed={focus}
                aria-keyshortcuts={keyFor("focus")}
                data-order="1"
                data-hint={keyHint ? "true" : "false"}
              >
                <Kbd
                  className={styles.keycap}
                  data-order="1"
                  data-hint={keyHint ? "true" : "false"}
                  data-pressed={pressed === "focus" ? "true" : "false"}
                >
                  {keyFor("focus")}
                </Kbd>
                <CornersOut size={15} aria-hidden="true" />
                <span className={styles.actionLabels} aria-hidden="true">
                  <span data-hidden={focus ? "true" : "false"}>Focus</span>
                  <span data-hidden={focus ? "false" : "true"}>Exit focus</span>
                </span>
              </button>
            </div>
          </div>

          <div
            ref={scroller}
            className={styles.articleScroller}
            onScroll={onArticleScroll}
            tabIndex={0}
            role="region"
            aria-label={`${piece.title}, by ${piece.author || source}. Full article.`}
            aria-describedby="keyboard-help"
          >
            <article
              className={`${styles.article} reader-prose prose prose-neutral dark:prose-invert`}
              key={piece.id}
              data-direction={direction}
              style={appearanceStyle(APPEARANCE_DEFAULT)}
            >
              <header className="not-prose border-b border-border/60 pb-4">
                <h3 className="reader-title m-0" data-width="wide">
                  {piece.title}
                </h3>
                <a
                  className="mb-0 mt-2 inline-flex items-center gap-1.5 type-caption font-medium text-green-600 underline-offset-2 hover:underline dark:text-green-500"
                  href={piece.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`https://www.google.com/s2/favicons?sz=64&domain=${host}`}
                    alt=""
                    width={16}
                    height={16}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-4 w-4 shrink-0 rounded-[3px] bg-muted object-cover ring-1 ring-inset ring-black/5 dark:ring-white/10"
                  />
                  {source}
                </a>
                <p className="mb-0 mt-1 type-caption text-faint-foreground">{meta}</p>
              </header>
              <div data-reader key={piece.id} className={styles.prose}>
                <ArticleBody markdown={piece.markdown} title={piece.title} />
              </div>
            </article>
          </div>

          <div className={styles.readerNav}>
            <button
              type="button"
              onClick={() => run("previous")}
              aria-keyshortcuts={keyFor("previous")}
              data-order="2"
              data-hint={keyHint ? "true" : "false"}
            >
              <Kbd
                className={styles.keycap}
                data-order="2"
                data-hint={keyHint ? "true" : "false"}
                data-pressed={pressed === "previous" ? "true" : "false"}
              >
                {keyFor("previous")}
              </Kbd>
              <span>Previous</span>
            </button>
            <button
              type="button"
              onClick={() => run("next")}
              aria-keyshortcuts={keyFor("next")}
              data-order="3"
              data-hint={keyHint ? "true" : "false"}
            >
              <Kbd
                className={styles.keycap}
                data-order="3"
                data-hint={keyHint ? "true" : "false"}
                data-pressed={pressed === "next" ? "true" : "false"}
              >
                {keyFor("next")}
              </Kbd>
              <span>Next piece</span>
            </button>
          </div>
        </div>

        <p className={styles.status} aria-live="polite" aria-atomic="true">
          {status}
        </p>
      </div>
    </section>
  );
}
