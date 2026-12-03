import styles from "./AgentPrinciple.module.css";

/**
 * The line Curio draws with its agent. This is deliberately a typographic
 * interlude: no product shot, no feature list, and no promise that reading can
 * be outsourced.
 */
export function AgentPrinciple() {
  return (
    <section className={styles.principle} aria-labelledby="principle-title">
      <div className={styles.inner}>
        <h2 id="principle-title">The agent never reads for you.</h2>
        <p>
          Curio can find a passage, connect an idea, or answer a question with
          the exact lines it used. It does not replace an unread article with a
          summary. The last step is yours: your eyes on the page.
        </p>
      </div>
    </section>
  );
}
