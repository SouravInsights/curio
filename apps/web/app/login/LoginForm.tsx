"use client";

import { useSearchParams } from "next/navigation";
import { SignIn } from "@/components/SignIn";

/**
 * The OAuth login route.
 *
 * better-auth redirects here from `/oauth2/authorize` when the connector has no
 * session, and appends the signed authorization query. The query is passed to the
 * sign-in call, so the provider stores the pending authorization and continues it
 * on the response. This is not a second sign-in experience: it renders the same
 * form the app opens in a dialog. See `docs/connectors.md`.
 */
export function LoginForm() {
  const search = useSearchParams();

  return (
    <div className="w-full max-w-[380px] rounded-[var(--radius-panel)] bg-popover p-6 text-popover-foreground shadow-panel">
      <SignIn
        variant="page"
        initialMode="in"
        reason="Sign in so an agent can reach your library."
        oauthQuery={search.toString()}
        onDone={() => {
          window.location.href = "/";
        }}
      />
    </div>
  );
}
