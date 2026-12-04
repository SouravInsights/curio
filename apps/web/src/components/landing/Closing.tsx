"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { Curio } from "@curio/ui/components/curio/mascot";
import { CurioWordmark } from "@curio/ui/components/curio/wordmark";
import { Words } from "./Words";
import styles from "./Closing.module.css";

/** The invitation, not another pitch. The page ends where the app begins. */
export function Closing() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    el.dataset.ready = "true";
    el.dataset.shown = "false";

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.dataset.shown = "true";
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        el.dataset.shown = "true";
        observer.disconnect();
      },
      { threshold: 0.35 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} className={styles.closing} aria-label="Begin reading with Curio">
      <div className={styles.main}>
        <div className={styles.mascot} aria-hidden="true">
          <Curio size={88} />
        </div>

        <h2 className={styles.title} aria-label="Let what you read leave something behind.">
          <span className={styles.line} aria-hidden="true">
            <Words text="Let what you read" />
          </span>
          {" "}
          <span className={styles.line} aria-hidden="true">
            <Words text="leave something behind." />
          </span>
        </h2>

        <div className={styles.cta}>
          <Button asChild>
            <Link href="/">
              Start reading
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      <footer className={styles.footer}>
        <div className={styles.footerBrand}>
          <Curio size={20} still />
          <CurioWordmark size="sm" />
        </div>
        <nav className="type-caption flex items-center gap-5 text-muted-foreground">
          <Link href="/docs/clients" className="hover:text-foreground">
            Agents
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
        </nav>
        <Button asChild variant="ghost" size="sm">
          <Link href="/">Open Curio</Link>
        </Button>
      </footer>
    </section>
  );
}
