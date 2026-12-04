"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { SignIn } from "@/components/SignIn";

/**
 * The app's sign-in form, then the OAuth continuation.
 *
 * The app signs in through `src/lib/api.ts`, not the better-auth client, so the
 * provider plugin does not resume on its own. The signed query on this URL is
 * what lets `/oauth2/continue` pick the authorization request back up.
 */
export function LoginForm() {
  const search = useSearchParams();
  const [error, setError] = useState("");
  const oauthQuery = search.toString();

  async function resume() {
    setError("");
    const response = await fetch("/api/auth/oauth2/continue", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ oauth_query: oauthQuery }),
    });
    const data = (await response.json().catch(() => null)) as { url?: string } | null;
    if (data?.url) {
      window.location.href = data.url;
      return;
    }
    setError("Signed in, but the connection could not continue. Close this and start again.");
  }

  return (
    <div className="w-full max-w-[380px] rounded-[var(--radius-panel)] bg-popover p-6 text-popover-foreground shadow-panel">
      <SignIn
        variant="page"
        initialMode="in"
        reason="Sign in so an agent can reach your library."
        onDone={() => void resume()}
      />
      {error ? <p className="type-caption mt-3 text-destructive">{error}</p> : null}
    </div>
  );
}
