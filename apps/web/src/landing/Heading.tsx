"use client";

import type { ElementType, ReactNode } from "react";
import { useInViewOnce } from "./rig";

/**
 * A section headline that marks its own point.
 *
 * The product's one gesture is the highlight: a line you mark stays. So the
 * page makes the same gesture on itself — the phrase that carries the
 * section gets the gold mark, drawn in once the headline is on screen. It
 * replaces the word-by-word narration every landing page has; one device,
 * used everywhere, is what makes a long page cohere.
 *
 * No mark means the whole headline is the point; put one inside `<Mark>`.
 */
export function Heading({
  as: Tag = "h2",
  children,
  id,
  className,
}: {
  as?: ElementType;
  children: ReactNode;
  id?: string;
  className?: string;
}) {
  const [ref, seen] = useInViewOnce<HTMLElement>(0.9);
  return (
    <Tag ref={ref} id={id} data-s={seen ? "said" : "wait"} className={className ?? "l-h2"}>
      {children}
    </Tag>
  );
}

/** The phrase the page chooses to keep. */
export function Mark({ children }: { children: ReactNode }) {
  return <span className="l-mark">{children}</span>;
}
