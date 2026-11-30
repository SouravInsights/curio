import { Fragment, useMemo, type CSSProperties } from "react";

/** Eight words' worth of wait, which is the pause a full stop makes. */
const STOP = 8;

/**
 * A line, split into words so CSS can stagger them.
 *
 * Each word is its own inline-block with an index, which is all the narration
 * needs: the line's parent carries the state, and every word reads `--i` for
 * its place in the queue. The spaces stay as text nodes between the words, so
 * the line breaks between words and the words never run together.
 *
 * The line is laid out from the first frame — only opacity, blur and offset
 * change — so nothing reflows as it is said.
 */
export function Words({ text }: { text: string }) {
  const words = useMemo(() => {
    const out: Array<{ word: string; i: number }> = [];
    let i = 0;
    for (const sentence of text.match(/[^.!?]+[.!?]*/g) ?? [text]) {
      for (const word of sentence.trim().split(/\s+/).filter(Boolean)) {
        out.push({ word, i: i++ });
      }
      i += STOP;
    }
    return out;
  }, [text]);

  return (
    <>
      {words.map(({ word, i }, k) => (
        <Fragment key={`${word}-${i}`}>
          {k > 0 ? " " : null}
          <span className="w" style={{ "--i": i } as CSSProperties}>
            {word}
          </span>
        </Fragment>
      ))}
    </>
  );
}
