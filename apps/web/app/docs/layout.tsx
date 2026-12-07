import type { ReactNode } from "react";
import { RootProvider } from "fumadocs-ui/provider/next";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { source } from "@/docs/source";
import { baseOptions } from "@/docs/layout.shared";

/**
 * The docs shell, set up the way Fumadocs documents it: the framework owns the
 * sidebar, the table of contents, the breadcrumbs and the search, and the pages
 * are MDX under `content/docs`.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RootProvider>
      <DocsLayout tree={source.getPageTree()} {...baseOptions()}>
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
