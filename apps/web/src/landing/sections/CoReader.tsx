"use client";

import { Figure } from "../Figure";
import { Heading, Mark } from "../Heading";

/**
 * § Beside you — proof, then placement.
 *
 * Every claim arrives as a passage from your library, one tap from the
 * exact line: citations are tool output, not prose the model hopes is real.
 * Asking "place this" holds the piece against everything else you've read.
 */
export function CoReader() {
  return (
    <section id="beside" className="l-band" aria-label="Answers with proof, and the co-reader">
      <div className="l-split l-split-rev">
        <div className="l-split-media">
          <Figure
            src="/curio-shots/curio-agent.webp"
            alt="Ask Curio: a question, with the answers drawn from what has been read"
          />
        </div>
        <div className="l-split-copy">
          <Heading>
            Ask it anything. <Mark>Every answer is a passage.</Mark>
          </Heading>
          <p className="l-lede">
            The reply comes back as passages from your own library, one tap from the exact line.
            Nothing in the library, nothing to cite — it cannot make something up.
          </p>
        </div>
      </div>

      <div className="l-run l-run-after">
        <Heading as="h3" className="l-h3">
          And it reads beside you.
        </Heading>
        <p className="l-lede">
          Ask it to place a piece and it records what agrees, what extends, what contradicts — so
          a year of reading becomes a map, not a pile.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "1180px" } as React.CSSProperties}>
        <Figure
          src="/curio-shots/co-reader.webp"
          alt="The piece placed against the library — what agrees, what contradicts, what extends — with the conversation beside it"
        />
      </div>
    </section>
  );
}
