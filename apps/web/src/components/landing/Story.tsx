"use client";

import { useEffect, useRef, useState } from "react";
import { Curio } from "@curio/ui/components/curio/mascot";
import { Words } from "./Words";
import styles from "./Story.module.css";

const LINES = [
  "A book can change your mind.",
  "An essay can find you at the right time.",
  "A line can stay with you for years.",
];

/**
 * The promise, made human. Not a list of things Curio accepts and not a demo
 * of what it can do: three ordinary ways reading becomes part of a life.
 *
 * The scroll lights one line at a time. Curio sits beside the line being read,
 * the way it sits beside everything else you read in the app.
 */
export function Story() {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    const update = () => {
      frame = 0;

      if (reduced.matches) {
        el.dataset.enhanced = "false";
        setActive(-1);
        return;
      }

      el.dataset.enhanced = "true";
      const distance = Math.max(1, el.offsetHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, -el.getBoundingClientRect().top / distance));
      const next = Math.min(LINES.length - 1, Math.floor(p * LINES.length));
      setActive((current) => (current === next ? current : next));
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
  }, []);

  return (
    <section ref={ref} className={styles.story} aria-label="A reading life">
      <div className={styles.sticky}>
        <div className={styles.lines}>
          {LINES.map((line, i) => (
            <div
              className={styles.line}
              data-active={active === i ? "true" : "false"}
              key={line}
            >
              <span className={styles.marker} aria-hidden="true">
                {active === i ? <Curio size={32} /> : <span className={styles.dot} />}
              </span>
              <p className={styles.text}>
                <Words text={line} />
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
