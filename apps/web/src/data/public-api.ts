import { headers } from "next/headers";

/**
 * A read of the public API from a server component.
 *
 * The pages that use this — a shared list, a profile — are public and must stand
 * alone. They resolve the request's own origin and go through the web's
 * `/api/v1/*` rewrite, so there is no second base URL to configure and the
 * request never leaves the app's origin. The pages are dynamic; a shared list
 * that changed under a reader is exactly what a cache would hide.
 */
export async function fetchPublic<T>(path: string): Promise<T | null> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
  const base = host ? `${proto}://${host}` : (process.env.API_URL ?? "http://localhost:8787");
  try {
    const response = await fetch(`${base}${path}`, { cache: "no-store" });
    if (!response.ok) return null;
    const body = (await response.json()) as { data: T };
    return body.data;
  } catch {
    return null;
  }
}
