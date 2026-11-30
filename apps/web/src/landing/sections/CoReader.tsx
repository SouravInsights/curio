"use client";

import { Figure } from "../Figure";
import { Heading, Mark } from "../Heading";

/** The three edges a placement can record. Glyphs stay plain on purpose. */
const EDGES = [
  { glyph: "⌁", kind: "agrees with", note: "the same claim, another voice" },
  { glyph: "⧉", kind: "extends", note: "the argument, taken further" },
  { glyph: "≠", kind: "contradicts", note: "the honest collision" },
];

/**
 * § Beside you — proof, then placement.
 *
 * Every claim arrives as a passage from your library, one tap from the
 * exact line — the model can't bluff, because citations are tool output,
 * not prose it hopes is real. Asking "place this" holds the piece against
 * everything else you've read and records the edges, so a year of reading
 * becomes a map, not a pile.
 */
export function CoReader() {
  return (
    <section id="beside" className="l-band" aria-label="Answers with proof, and the co-reader">
      <div className="l-run">
        <Heading>
          It answers with proof, <Mark>and reads beside you.</Mark>
        </Heading>
        <p className="l-lede">
          Ask a question and every claim comes back as a passage from your own library, one tap
          from the exact line. Ask it to place a piece, and it records what agrees, what extends,
          what contradicts.
        </p>

        <div className="l-chat">
          <p className="l-chat-q">you — “place this against the rest of my library”</p>
          <div className="l-chat-cites" aria-label="The answer's citations">
            <span>SQLite: one file, no excuses · lines 112–119</span>
            <span>The Design of Everyday Things · lines 88–94</span>
            <span>Keeping software simple · lines 40–44</span>
          </div>
        </div>

        <ul className="l-edges">
          {EDGES.map((e) => (
            <li key={e.kind}>
              <span className="l-edge-glyph" aria-hidden="true">
                {e.glyph}
              </span>
              <span>
                <b>{e.kind}</b>
                <em>{e.note}</em>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="l-art" style={{ "--w": "1080px" } as React.CSSProperties}>
        <Figure
          src="/curio-shots/co-reader.webp"
          alt="The co-reader: the piece placed against the library — what agrees, what contradicts, what extends — with the conversation beside it"
          caption="one piece, placed against the whole library"
        />
      </div>
    </section>
  );
}
