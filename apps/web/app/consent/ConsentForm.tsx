"use client";

import { useState } from "react";
import { Button } from "@curio/ui/components/ui/button";

/** Scope → the sentence a reader understands. */
const PLAIN: Record<string, string> = {
  "curio:read": "Read the pieces, highlights and notes you have saved",
  "curio:write": "Add and edit highlights, notes and reading state",
  offline_access: "Stay connected, so you do not sign in again next time",
};

/**
 * Allow or deny, then follow the provider's redirect.
 *
 * Deny is a real answer: the provider returns `access_denied` to the client, and
 * any consent given earlier is left as it was.
 */
export function ConsentForm({
  clientName,
  scopes,
  oauthQuery,
  email,
}: {
  clientName: string;
  scopes: string[];
  oauthQuery: string;
  email: string | null;
}) {
  const [busy, setBusy] = useState<"accept" | "deny" | null>(null);
  const [error, setError] = useState("");

  async function decide(accept: boolean) {
    setBusy(accept ? "accept" : "deny");
    setError("");
    try {
      const response = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accept, oauth_query: oauthQuery }),
      });
      const data = (await response.json().catch(() => null)) as { url?: string } | null;
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      setError("The decision could not be sent. Try again.");
    } catch {
      setError("The decision could not be sent. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="w-full max-w-[420px] rounded-[var(--radius-panel)] bg-popover p-6 text-popover-foreground shadow-panel">
      <h1 className="type-title">{clientName} wants to use your Curio library</h1>
      <p className="type-caption mt-2 text-muted-foreground">
        {email ? `Signed in as ${email}.` : "You are signed in."}
      </p>

      <ul className="mt-5 flex flex-col gap-2">
        {(scopes.length ? scopes : ["curio:read"]).map((scope) => (
          <li key={scope} className="type-caption flex gap-2 text-foreground">
            <span aria-hidden className="text-faint-foreground">
              ·
            </span>
            <span>{PLAIN[scope] ?? scope}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex gap-2">
        <Button onClick={() => void decide(true)} disabled={busy !== null}>
          {busy === "accept" ? "…" : "Allow"}
        </Button>
        <Button variant="ghost" onClick={() => void decide(false)} disabled={busy !== null}>
          {busy === "deny" ? "…" : "Deny"}
        </Button>
      </div>

      {error ? <p className="type-caption mt-3 text-destructive">{error}</p> : null}
    </div>
  );
}
