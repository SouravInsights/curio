"use client";

import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import styles from "./LocalFirst.module.css";

/**
 * The practical answer to "do I have to sign up?" and "what happens when I
 * am offline?". Plain product facts, in the order a new reader asks them.
 */
export function LocalFirst() {
  return (
    <section className={styles.local} aria-labelledby="local-title">
      <div className={styles.inner}>
        <div className={styles.heading}>
          <h2 id="local-title">No account. No setup. Just read.</h2>
          <p className={styles.lead}>
            Open Curio in your browser and start saving articles and highlights.
            They stay in this browser, and you can keep reading when you are
            offline.
          </p>

          <div className={styles.begin}>
            <Button asChild>
              <Link href="/">
                Start reading
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <p>
              No account needed. Install Curio on your laptop or phone for quick
              access.
            </p>
          </div>
        </div>

        <div className={styles.story}>
          <div className={styles.screen}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/curio-shots/library.webp"
              alt="The Curio library with saved reading"
              width={1600}
              height={1067}
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          </div>

          <div className={styles.chapters}>
            <section className={styles.chapter}>
              <h3>Pick up without a connection</h3>
              <p>
                After your first visit, Curio opens without internet. Articles
                you have already opened are ready to read, along with your
                highlights and notes.
              </p>
            </section>

            <section className={styles.chapter}>
              <h3>Take it to another device</h3>
              <p>
                Create an account when you want your library to sync. Everything
                you saved as a guest comes with you. An account also lets you
                use the agent and follow other readers.
              </p>
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
