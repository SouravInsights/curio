"use client";

import { useInView } from "./rig";
import { Words } from "./Words";

/**
 * A section intro: two lines, the same size, the second one quiet. A smaller
 * second line would read as a caption; the same size reads as one thought in
 * two tones. The lines say themselves once, when they arrive.
 */
export function Lead({ a, b }: { a: string; b: string }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.6);
  return (
    <div className="l-lead" ref={ref}>
      <h2 className="says" data-s={seen ? "said" : "wait"}>
        <Words text={a} />
      </h2>
      <p className="says" data-s={seen ? "said" : "wait"}>
        <Words text={b} />
      </p>
    </div>
  );
}
