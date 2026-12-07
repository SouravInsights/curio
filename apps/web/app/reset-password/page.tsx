"use client";

import { useEffect, useState, type FormEvent } from "react";
import { resetPassword } from "@/data/api";
import { Button } from "@curio/ui/components/button";
import { Input } from "@curio/ui/components/input";

/**
 * Where the reset email lands.
 *
 * It reads the token from the query string in an effect rather than through
 * `useSearchParams`, so the page stays a plain client route with no Suspense
 * boundary to remember. The token is single use and expires; a wrong one is a
 * sentence, not a crash.
 */
export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") ?? "");
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      await resetPassword(password, token);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reset the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 text-foreground">
      <div className="w-full max-w-[340px]">
        {token === null ? null : token === "" ? (
          <div className="flex flex-col gap-3">
            <p className="type-title">That link is incomplete</p>
            <p className="type-caption text-muted-foreground">
              It is missing its token. Ask for a new reset link from the sign-in dialog.
            </p>
          </div>
        ) : done ? (
          <div className="flex flex-col gap-3">
            <p className="type-title">Password set</p>
            <p className="type-caption text-muted-foreground">Sign in with it now.</p>
            <Button onClick={() => window.location.assign("/")}>Go to Curio</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <p className="type-title">Set a new password</p>
            <Input
              type="password"
              required
              minLength={8}
              placeholder="New password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error ? <p className="type-caption text-destructive">{error}</p> : null}
            <Button type="submit" disabled={busy}>
              {busy ? "…" : "Set password"}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
