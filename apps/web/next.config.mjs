/** @type {import('next').NextConfig} */
import { createMDX } from "fumadocs-mdx/next";

const apiUrl = process.env.API_URL ?? "http://localhost:8787";

/*
 * Dev and production both use Turbopack (`next dev`, `next build`).
 *
 * `agentRules: false` stops `next dev` writing a managed apps/web/AGENTS.md:
 * the repo has one real AGENTS.md at the root, and an auto-regenerated second
 * one is churn.
 */
const nextConfig = {
  reactStrictMode: true,
  agentRules: false,
  // `@curio/core` ships TypeScript source, so Next compiles it. No build step in
  // the package, no prebuilt artifacts to keep in sync.
  transpilePackages: ["@curio/core", "@curio/ui"],
  // Server-only packages that must not be bundled.
  serverExternalPackages: ["jsdom", "defuddle", "postgres", "puppeteer-core", "neatlogs"],
  // The app talks to the API at same-origin `/api/v1/*`; Next forwards it.
  // Same-origin keeps the better-auth session cookie working — cross-origin
  // cookies would need SameSite=None and a CORS dance for no benefit.
  //
  // Scoped to `/api/v1/*` on purpose: `rewrites()` is `afterFiles`, which runs
  // before *dynamic* routes, and `/api/auth/[...all]` is dynamic. A broad
  // `/api/:path*` would therefore swallow the auth handler and forward sign-in
  // to the API, which does not serve it.
  async rewrites() {
    return {
      // Runs before the filesystem, so `/.well-known/*` reaches the auth
      // handler instead of falling through. RFC 8414 discovery for the OAuth
      // provider, whose issuer is the bare origin.
      beforeFiles: [
        { source: "/.well-known/:path*", destination: "/api/auth/.well-known/:path*" },
      ],
      afterFiles: [
        { source: "/api/v1/:path*", destination: `${apiUrl}/api/v1/:path*` },
        // The MCP endpoint, so a client is pointed at the app's own origin rather
        // than at the API's own hostname. Nothing else serves `/mcp`, so unlike
        // `/api/:path*` this cannot swallow the auth handler.
        { source: "/mcp", destination: `${apiUrl}/mcp` },
      ],
      fallback: [],
    };
  },

  // The docs are grouped into folders. Redirect the flat paths a bookmark or an
  // older link might hold.
  async redirects() {
    return [
      { source: "/docs/clients", destination: "/docs", permanent: true },
      { source: "/docs/mcp", destination: "/docs/go-deeper/tools", permanent: true },
      { source: "/docs/claude", destination: "/docs/connectors/claude", permanent: true },
      { source: "/docs/chatgpt", destination: "/docs/connectors/chatgpt", permanent: true },
      { source: "/docs/local", destination: "/docs/connectors/local", permanent: true },
      { source: "/docs/examples", destination: "/docs/go-deeper/examples", permanent: true },
      { source: "/docs/tools", destination: "/docs/go-deeper/tools", permanent: true },
      { source: "/docs/permissions", destination: "/docs/go-deeper/permissions", permanent: true },
      { source: "/docs/api", destination: "/docs/reference/api", permanent: true },
      { source: "/docs/cli", destination: "/docs/reference/cli", permanent: true },
      { source: "/docs/troubleshoot", destination: "/docs/reference/troubleshoot", permanent: true },
    ];
  },

  // The service worker must never be served from cache, or a deploy would not be
  // picked up until it expired. Everything else under `/_next/static` is
  // content-hashed and can be cached forever.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default createMDX()(nextConfig);
