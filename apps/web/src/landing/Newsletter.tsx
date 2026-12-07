import Link from "next/link";
import styles from "./Newsletter.module.css";

/** One distinctive intake path, told as an escape from the inbox. */
export function Newsletter() {
  return (
    <section className={styles.newsletter} aria-labelledby="newsletter-title">
      <div className={styles.inner}>
        <h2 id="newsletter-title">
          Newsletters, <span>without the inbox.</span>
        </h2>

        <div className={styles.story}>
          <p>
            Use your Curio address when you subscribe. Each issue arrives in your library instead of
            your inbox, ready to read, highlight, and search.
          </p>
          <p>
            You can forward something worth reading the same way. It lands beside everything else
            you saved.
          </p>
          <Link href="/?settings=briefing">Get your Curio address</Link>
        </div>
      </div>
    </section>
  );
}
