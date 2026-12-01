"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@curio/ui/components/toast";
import { LocalProvider } from "@/lib/local/provider";
import { MigrationProgress } from "@/components/MigrationProgress";
import { ServiceWorker } from "@/components/ServiceWorker";
import { InstallPrompt } from "@/components/InstallPrompt";
import { useMe } from "@/lib/queries";
import { syncTheme } from "@/lib/theme";

/** Dev only: dead-coded out of a production build. */
const DevPanel =
  process.env.NODE_ENV !== "production"
    ? dynamic(() => import("@/components/DevPanel").then((mod) => mod.DevPanel), { ssr: false })
    : null;

/**
 * The query client — for **server-only** reads: search, the agent, topics,
 * connections. Nothing the reader owns lives here; the library list, read state
 * and marks are in IndexedDB (see `@/lib/local`).
 *
 * Nothing is persisted. The disk cache that used to sit behind this provider is
 * gone: a local row is a better cold start than a serialized cache blob, and two
 * stores for the same data was the confusion this replaced.
 *
 * `staleTime` is short and `refetchOnWindowFocus` is off: this is a reading app,
 * not a dashboard. Re-fetching because you alt-tabbed back is noise.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  // Re-apply the stored theme once mounted, so the class and storage can never
  // disagree after hydration.
  useEffect(() => {
    syncTheme();
  }, []);

  return (
    <QueryClientProvider client={client}>
      <LocalProvider>
        <Gate>{children}</Gate>
        <MigrationProgress />
        {DevPanel ? <DevPanel /> : null}
      </LocalProvider>
      <ServiceWorker />
      <InstallPrompt />
      <Toaster />
    </QueryClientProvider>
  );
}

/**
 * Hold the app until identity resolves, so a signed-in reload never flashes the
 * sign-in screen. The wait is a plain surface in the app's own background, so it
 * reads as a beat of the page, not a spinner.
 */
function Gate({ children }: { children: React.ReactNode }) {
  const account = useMe();
  if (account.isPending) return <div className="min-h-dvh bg-background" aria-hidden />;
  return <>{children}</>;
}
