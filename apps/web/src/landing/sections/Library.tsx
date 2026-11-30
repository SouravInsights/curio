"use client";

import { Figure } from "../Figure";
import { Heading, Mark } from "../Heading";

/** Six ways in, as a ledger — rows, not tiles. */
const SOURCES: [string, string][] = [
  ["Articles", "paste a link — the text arrives, the noise doesn't"],
  ["Newsletters", "forward to Curio's own address, not your inbox"],
  ["Books & PDFs", "EPUB and PDF, chunked and searchable"],
  ["Kindle & Readwise", "clippings and marks, deduped"],
  ["Notes", "markdown is reading too"],
  ["The open web", "“find me good writing on X”"],
];

/**
 * § The shelf — one calm place for everything.
 *
 * The plate earns its width; the ledger answers the skeptical question,
 * "will it hold my stuff?", in six plain rows.
 */
export function Library() {
  return (
    <section id="library" className="l-band" aria-label="The library">
      <div className="l-run">
        <Heading>
          Everything you read, <Mark>on one shelf.</Mark>
        </Heading>
        <p className="l-lede">
          Paste a link, forward a newsletter, import a decade of Kindle and Readwise. It all
          lands as the same thing: something to read, to mark, and to find again.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "1240px" } as React.CSSProperties}>
        <Figure
          first
          src="/curio-shots/library.webp"
          alt="Curio's library: saved pieces with bylines and reading times, beside the open article and the agent's plan for the day"
          caption="the shelf, next to the open piece"
        />
      </div>

      <div className="l-run">
        <dl className="l-ledger">
          {SOURCES.map(([name, note]) => (
            <div className="l-ledger-row" key={name}>
              <dt>{name}</dt>
              <dd>{note}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
