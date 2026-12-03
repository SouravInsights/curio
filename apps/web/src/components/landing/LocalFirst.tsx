"use client";

import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import styles from "./LocalFirst.module.css";

/**
 * The account is an addition, not the entrance fee. This section says what a
 * reader can do before signing up, what stays on the device, and what an
 * account adds later. No architecture lesson and no comparison table.
 */
export function LocalFirst() {
  return (
    <section className={styles.local} aria-labelledby="local-title">
      <div className={styles.inner}>
        <div className={styles.heading}>
          <h2 id="local-title">
            Start reading. <span>The account can wait.</span>
          </h2>
        </div>

        <div className={styles.story}>
          <p className={styles.lead}>
            Curio opens with a library that is already yours. Save a piece, mark
            a line, and come back tomorrow. No sign-up between you and the page.
          </p>

          <div className={styles.chapters}>
            <section className={styles.chapter}>
              <h3>Here, even offline.</h3>
              <p>
                Your library and highlights live in this browser. Curio opens
                without a connection, and the pieces you have opened are ready
                to read again.
              </p>
            </section>

            <section className={styles.chapter}>
              <h3>Everywhere, when you choose.</h3>
              <p>
                Create an account to carry your reading across devices, use the
                agent, and follow other readers. Everything you saved here comes
                with you.
              </p>
            </section>
          </div>

          <div className={styles.begin}>
            <Button asChild>
              <Link href="/">
                Start reading
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <p>No account needed. Add Curio to your laptop or phone.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
