import { loader } from "fumadocs-core/source";
import { docs } from "@source/server";

/**
 * The docs source. Pages are MDX under `content/docs`, compiled by
 * `fumadocs-mdx` at build time, so writing docs is writing markdown rather than
 * JSX and a sidebar to go with it.
 */
export const source = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
});
