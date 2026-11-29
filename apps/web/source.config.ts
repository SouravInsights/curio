import { defineConfig, defineDocs } from "fumadocs-mdx/config";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";

/**
 * The docs live in MDX under `content/docs`, not in hand-written JSX. The
 * schemas are declared explicitly so a page's `body` and `toc` are typed.
 */
export const docs = defineDocs({
  dir: "content/docs",
  docs: { schema: pageSchema },
  meta: { schema: metaSchema },
});

export default defineConfig();
