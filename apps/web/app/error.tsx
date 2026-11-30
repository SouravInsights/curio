"use client";

import { useEffect } from "react";
import { Button } from "@curio/ui/components/button";
import { Curio } from "@curio/ui/components/curio/mascot";

/**
 * The app's error boundary.
 *
 * Without one, a single render error blanks the whole app to a white page, and
 * the reader has no way back. This catches it, says so plainly, and offers the
 * one action that helps: try again. The reading is in IndexedDB and on the
 * server, so nothing is lost by a reset.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6">
      <div className="flex max-w-xs flex-col items-center gap-3 text-center">
        <Curio size={30} still />
        <p className="type-heading">Something went wrong</p>
        <p className="type-caption text-muted-foreground">
          Curio hit an error. Your reading is safe. Try again.
        </p>
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
