import { Fragment, type CSSProperties } from "react";

/**
 * A line split into words for a CSS stagger. The spaces remain real text nodes,
 * so wrapping and screen readers see the sentence rather than a row of boxes.
 */
export function Words({ text }: { text: string }) {
  return text.split(" ").map((word, i) => (
    <Fragment key={`${word}-${i}`}>
      {i > 0 ? " " : null}
      <span className="w" style={{ "--i": i } as CSSProperties}>
        {word}
      </span>
    </Fragment>
  ));
}
