"use client";

import type { CSSProperties } from "react";

/**
 * A plate is the product, full-bleed in its own width. The captures are
 * already photographic objects with their own depth — no frame, no shadow,
 * no caption. The box is reserved by aspect-ratio, so the page never shifts
 * when the capture lands.
 *
 * `band` crops to a wide slice (the fullscreen reader reads best that way).
 * `fit` shows the whole capture instead of cropping to the top.
 */
export function Figure({
  src,
  alt,
  first,
  band,
  fit,
}: {
  src: string;
  alt: string;
  first?: boolean;
  band?: boolean;
  fit?: boolean;
}) {
  return (
    <figure className="l-figure">
      <div
        className="l-shot"
        data-fit={fit ? "1" : "0"}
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
    </figure>
  );
}
