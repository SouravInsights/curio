/**
 * Text helpers shared across domains. Small and general, so they belong to the
 * platform, not to any one domain.
 */

/** URL- and handle-safe: lowercase, alphanumerics and single dashes. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
