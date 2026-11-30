"use client";

/**
 * § The manifesto — the whole case in one quiet take.
 *
 * No figure, nothing for sale: a last stretch of good type before the
 * ask. One drop cap, three paragraphs, and the name lands at the end.
 */
export function Manifesto() {
  return (
    <section className="l-band l-manifesto" aria-label="The manifesto">
      <div className="l-manifesto-body">
        <p>
          Feeding is not reading. A feed keeps you occupied; reading is supposed to keep
          <em> you</em>.
        </p>
        <p>
          Highlighting was never the point — remembering was. So Curio does the quiet work:
          keeps the line, brings it back as it fades, finds where it argues with the rest, and
          lets reading compound.
        </p>
        <p>
          Reading that vanishes was entertainment. <em>Curio is for the reading that stays.</em>
        </p>
      </div>
    </section>
  );
}
