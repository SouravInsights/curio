"use client";

import type { CSSProperties } from "react";
import { useInViewOnce } from "./rig";

/**
 * A plate: the app, photographed, framed with one hairline and the panel's
 * elevation — like a figure set into an essay. It settles in once when it
 * enters view (a short rise, the system's curve) and then holds still —
 * a plate you already saw does not perform again.
 *
 * The box is reserved by aspect-ratio, so the page never shifts when the
 * capture lands. `band` crops the plate to a wide slice of the shot (the
 * reader's fullscreen capture reads best that way). Hover leans in a
 * touch, like picking the page up. Plates below the fold arrive lazily;
 * the first is fetched eagerly.
 */
export function Figure({
  src,
  alt,
  caption,
  first,
  band,
}: {
  src: string;
  alt: string;
  caption?: string;
  first?: boolean;
  band?: boolean;
}) {
  const [ref, seen] = useInViewOnce<HTMLDivElement>(0.88);
  return (
    <figure className="l-figure" data-s={seen ? "said" : "wait"} ref={ref}>
      <div
        className="l-shot"
        style={{ aspectRatio: band ? "2.35 / 1" : "3 / 2" } as CSSProperties}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          width={1600}
          height={1067}
          loading={first ? "eager" : "lazy"}
          fetchPriority={first ? "high" : "auto"}
          decoding="async"
        />
      </div>
      {caption ? <figcaption className="l-figcap">{caption}</figcaption> : null}
    </figure>
  );
}
