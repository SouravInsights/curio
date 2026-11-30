"use client";

import { Figure } from "../Figure";
import { Heading, Mark } from "../Heading";
import { SOCIAL_RULES } from "../data";

/**
 * § Sharing — the line goes out, the feed stays away.
 *
 * Two movements, one idea: what leaves the app is what you chose. A
 * highlight becomes a card; a reading list becomes a public page. There is
 * no ranked feed, so the rules can be stated plainly.
 */
export function Sharing() {
  return (
    <section id="sharing" className="l-band" aria-label="Sharing">
      <div className="l-run">
        <Heading>
          <Mark>A line worth keeping</Mark> is worth sending.
        </Heading>
        <p className="l-lede">
          Any highlight becomes a card in one tap — quote, byline, your hue. The same studio is
          live on this page.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "1000px" } as React.CSSProperties}>
        <Figure
          src="/curio-shots/share-highlights-tool.webp"
          alt="The quote card studio: a highlighted sentence set as a shareable card, with themes and sizes to choose"
          caption="one tap from a mark to a card"
        />
      </div>

      <div className="l-run" style={{ marginTop: "clamp(64px, 8vw, 110px)" }}>
        <Heading as="h3" className="l-h3">
          <Mark>Shared, not fed.</Mark>
        </Heading>
        <p className="l-lede">
          Publish a reading list and it gets a public page. Follow readers whose taste you trust.
          No algorithm — so the rules can be plain:
        </p>
        <ul className="l-rules">
          {SOCIAL_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>

      <div className="l-art" style={{ "--w": "1080px" } as React.CSSProperties}>
        <Figure
          src="/curio-shots/discover-reading-lists.webp"
          alt="The Discover page: reading lists published by readers"
          caption="lists readers published — curation by people you chose"
        />
      </div>
    </section>
  );
}
