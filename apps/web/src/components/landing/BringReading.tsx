import Link from "next/link";
import styles from "./BringReading.module.css";

const SOURCES = [
  { name: "Browser bookmarks", format: "HTML" },
  { name: "Readwise library", format: "CSV" },
  { name: "Kindle clippings", format: "My Clippings.txt" },
  { name: "Notes and documents", format: "Markdown or text" },
  { name: "Any article", format: "URL" },
];

/** The practical reason to switch, without pretending a new library is free. */
export function BringReading() {
  return (
    <section className={styles.bring} aria-labelledby="bring-title">
      <div className={styles.inner}>
        <div className={styles.heading}>
          <h2 id="bring-title">Your reading doesn&apos;t start over.</h2>
        </div>

        <div className={styles.story}>
          <p className={styles.lead}>
            Moving to Curio should not mean leaving your reading behind. Bring
            your bookmarks, Readwise exports, Kindle clippings, and notes into
            one library you can read and search.
          </p>

          <ul className={styles.sources} aria-label="Supported import sources">
            {SOURCES.map((source) => (
              <li key={source.name}>
                <span>{source.name}</span>
                <span>{source.format}</span>
              </li>
            ))}
          </ul>

          <div className={styles.outro}>
            <p>
              Need a copy later? Download your whole library, including the
              text, notes, and highlights, whenever you want.
            </p>
            <Link href="/docs/cli">Read the import guide</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
