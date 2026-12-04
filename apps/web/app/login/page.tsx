import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

/**
 * The OAuth login route.
 *
 * better-auth redirects here from `/oauth2/authorize` when the connector has no
 * session, and appends the signed authorization query. This is not a second
 * sign-in experience: it renders the same form the app opens in a dialog, then
 * resumes the authorization request. See `docs/connectors.md`.
 */
export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 py-16">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
