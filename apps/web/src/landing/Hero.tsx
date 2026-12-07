"use client";

import { Fragment, useLayoutEffect, useRef, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { Curio } from "@curio/ui/components/curio/mascot";
import { CurioWordmark } from "@curio/ui/components/curio/wordmark";
import styles from "./Hero.module.css";

const FIRST_LINE = "What you read";
const SECOND_LINE = "should stay with you.";

/**
 * The hero's whole argument is the sentence changing state. The first line
 * leaves the way most reading does; the second stays and comes into focus.
 * Curio is the only other actor, and it answers the last word with a hop.
 */
export function Hero() {
  const ref = useRef<HTMLElement>(null);

  useHeroScroll(ref);

  return (
    <section ref={ref} className={styles.hero} aria-label="Welcome to Curio">
      <div className={styles.sticky}>
        <header className={styles.header}>
          <Link href="/home" className={styles.brand} aria-label="Curio home">
            <Curio size={26} still />
            <CurioWordmark size="md" />
          </Link>
          <Button asChild variant="outline" size="sm" className={styles.open}>
            <Link href="/">
              Open Curio
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        </header>

        <div className={styles.stage}>
          <div className={styles.content}>
            <div className={styles.mascot} aria-hidden="true">
              <div className={styles.mascotEnter}>
                <Curio size={80} />
              </div>
            </div>

            <h1 className={styles.title} aria-label={`${FIRST_LINE} ${SECOND_LINE}`}>
              <span className={`${styles.line} ${styles.lineOne}`} aria-hidden="true">
                <Words text={FIRST_LINE} drift />
              </span>
              {" "}
              <span className={`${styles.line} ${styles.lineTwo}`} aria-hidden="true">
                <Words text={SECOND_LINE} />
              </span>
            </h1>

            <p className={styles.support}>
              Curio is a quiet companion for your reading life, so the ideas that
              matter are there when you need them.
            </p>

            <div className={styles.cta}>
              <Button asChild>
                <Link href="/">
                  Start reading
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </div>

        <div className={styles.cue} aria-hidden="true">
          <ArrowDown size={16} weight="bold" />
        </div>
      </div>
    </section>
  );
}

function Words({ text, drift = false }: { text: string; drift?: boolean }) {
  const words = text.split(" ");

  return words.map((word, i) => (
    <Fragment key={`${word}-${i}`}>
      {i > 0 ? " " : null}
      <span
        className={styles.word}
        style={
          {
            "--i": i,
            "--drift": drift ? i - 1 : 0,
          } as CSSProperties
        }
      >
        <span className={styles.wordInner}>{word}</span>
      </span>
    </Fragment>
  ));
}

/**
 * Writes the scroll position once per frame and nothing else. The layout is
 * CSS from there. The scene is only enhanced when motion is welcome; reduced
 * motion gets the complete, still sentence and a normal one-screen hero.
 */
function useHeroScroll(ref: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    const update = () => {
      frame = 0;

      if (reduced.matches) {
        el.dataset.enhanced = "false";
        el.style.removeProperty("--p");
        el.style.removeProperty("--hop");
        return;
      }

      el.dataset.enhanced = "true";
      const distance = Math.max(1, el.offsetHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, -el.getBoundingClientRect().top / distance));
      const hop =
        p < 0.52 || p > 0.86 ? 0 : Math.sin(((p - 0.52) / 0.34) * Math.PI);

      el.style.setProperty("--p", p.toFixed(4));
      el.style.setProperty("--hop", hop.toFixed(4));
    };

    const kick = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    reduced.addEventListener("change", kick);

    return () => {
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      reduced.removeEventListener("change", kick);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref]);
}
