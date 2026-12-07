"use client";

import { trackEvent } from "@/data/api";

/**
 * Client events, for the guest funnel.
 *
 * Fire-and-forget: an event is never worth a spinner, an error, or a retry, so
 * failures are swallowed. `trackOnce` de-duplicates by key, which is how a
 * "shown" event is sent one time for one note rather than on every render.
 *
 * Nothing here identifies a person. The names are a closed list on the server,
 * and the props are the note's key and the surface it was on.
 */
const seen = new Set<string>();

type Props = Record<string, string | number | boolean>;

export function track(name: string, props?: Props): void {
  void trackEvent(name, props).catch(() => {});
}

export function trackOnce(key: string, name: string, props?: Props): void {
  if (seen.has(key)) return;
  seen.add(key);
  track(name, props);
}
