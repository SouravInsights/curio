"use client";

import { useState } from "react";
import { cn } from "@curio/ui/lib/utils";

/** A stable 0–359 hue from a string, so the same site always wears the same
 *  colour and two sites rarely share one. */
function hueOf(seed: string): number {
  let hue = 0;
  for (let i = 0; i < seed.length; i++) hue = (hue * 31 + seed.charCodeAt(i)) % 360;
  return hue;
}

/**
 * The letter a site is recognised by. The name, not the subdomain: `en.` and
 * `news.` are how a site is reached, not what it is called.
 */
function initialOf(host: string): string {
  const labels = host.replace(/^www\./, "").split(".");
  const name = labels.length >= 2 ? labels[labels.length - 2]! : labels[0]!;
  return (name[0] ?? "?").toUpperCase();
}

/**
 * A site's favicon, with a mark of our own when there is none.
 *
 * The favicon services answer a site that has no icon with a valid image of
 * their own — Google's is a 16×16 globe — so `error` never fires and a row of
 * missing icons becomes a row of globes. The globe is the one size a real icon
 * is never scaled to, so a 16px answer is read as "no icon" and the mark takes
 * its place. It follows the book cover's rule, a gradient keyed off the name,
 * so the same site is the same colour wherever it appears and a shelf of
 * missing icons reads as a set of marks.
 *
 * `className` carries the size and corner, merged into both faces so the mark
 * is never a different shape from the favicon it stands in for.
 */
export function SiteIcon({
  host,
  className,
  loading = "lazy",
}: {
  host: string;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const [missing, setMissing] = useState(false);
  const size = cn(
    "h-4 w-4 flex-none rounded-[var(--radius-sm)] ring-1 ring-inset ring-black/10 dark:ring-white/10",
    className,
  );

  if (missing) {
    const hue = hueOf(host);
    return (
      <span
        aria-hidden
        className={cn(size, "grid place-items-center overflow-hidden [container-type:inline-size]")}
        style={{
          backgroundImage: `linear-gradient(150deg, hsl(${hue} 32% 40%), hsl(${(hue + 45) % 360} 36% 22%))`,
        }}
      >
        <span
          className="font-semibold uppercase leading-none text-white/90"
          style={{ fontSize: "54cqw" }}
        >
          {initialOf(host)}
        </span>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?sz=64&domain=${host}`}
      alt=""
      loading={loading}
      decoding="async"
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth <= 16) setMissing(true);
      }}
      onError={() => setMissing(true)}
      className={cn(size, "bg-muted object-cover")}
    />
  );
}
