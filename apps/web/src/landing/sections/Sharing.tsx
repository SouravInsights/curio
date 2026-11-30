"use client";

import { Lead } from "../Lead";
import { RECALL_QUOTE, SOCIAL_RULES } from "../data";

/**
 * § Sharing — what leaves the app is what you chose. A line becomes a card; a
 * reading list becomes a public page. There is no ranked feed, so the rules can
 * be stated plainly.
 */
export function Sharing() {
  return (
    <section id="sharing" className="l-scene" aria-label="Sharing">
      <Lead a="A line worth keeping" b="is worth sending." />

      <figure className="l-quote">
        <p>
          <span className="l-quote-mark">{RECALL_QUOTE}</span>
        </p>
        <footer>
          <span>In Pursuit of Production Minimalism</span>
          <span>curio</span>
        </footer>
      </figure>

      <div className="l-wide l-plate">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/curio-shots/share-highlights-tool.webp"
          alt="The quote card studio: a highlighted sentence set as a shareable card"
          loading="lazy"
          decoding="async"
        />
      </div>

      <Lead a="Shared, not fed." b="No algorithm, so the rules can be plain." />

      <ul className="l-rules">
        {SOCIAL_RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </section>
  );
}
