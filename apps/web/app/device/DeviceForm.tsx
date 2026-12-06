"use client";

import { useState } from "react";
import { Button } from "@curio/ui/components/ui/button";
import { Input } from "@curio/ui/components/ui/input";
import { SignIn } from "@/components/SignIn";

/**
 * Approve or deny a device login.
 *
 * Signing in comes first: the approval is tied to an account, so a reader who
 * is not signed in gets the same form the app opens in a dialog, and the page
 * reloads into the code once the session exists.
 */
export function DeviceForm({ userCode, email }: { userCode: string; email: string | null }) {
  const [code, setCode] = useState(userCode);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"approved" | "denied" | null>(null);
  const [error, setError] = useState("");

  if (!email) {
    return (
      <div className="w-full max-w-[380px] rounded-[var(--radius-panel)] bg-popover p-6 text-popover-foreground shadow-panel">
        <p className="type-caption mb-4 text-muted-foreground">
          Sign in to approve this request.
        </p>
        <SignIn
          variant="page"
          initialMode="in"
          reason="Sign in to approve this request."
          onDone={() => window.location.reload()}
        />
      </div>
    );
  }

  if (done) {
    return (
      <div className="w-full max-w-[380px] rounded-[var(--radius-panel)] bg-popover p-6 text-center text-popover-foreground shadow-panel">
        <p className="type-title">{done === "approved" ? "Device approved" : "Request denied"}</p>
        <p className="type-caption mt-2 text-muted-foreground">You can close this window.</p>
      </div>
    );
  }

  async function decide(approve: boolean) {
    setBusy(true);
    setError("");
    const value = code.trim();
    try {
      // The provider ties the code to this session first: `GET /device` claims
      // it, and only then does approve or deny work. See the plugin's message.
      const claim = await fetch(`/api/auth/device?user_code=${encodeURIComponent(value)}`, {
        headers: { accept: "application/json" },
      });
      if (!claim.ok) {
        setError("That code did not work. Check it and try again.");
        return;
      }
      const response = await fetch(`/api/auth/device/${approve ? "approve" : "deny"}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode: value }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { message?: string } | null;
        setError(data?.message ?? "That code did not work. Check it and try again.");
        return;
      }
      setDone(approve ? "approved" : "denied");
    } catch {
      setError("Could not reach Curio. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-[380px] rounded-[var(--radius-panel)] bg-popover p-6 text-popover-foreground shadow-panel">
      <h1 className="type-title">Approve sign-in</h1>
      <p className="type-caption mt-2 text-muted-foreground">
        Enter the code shown in your terminal.
      </p>
      <p className="type-caption mt-1 text-faint-foreground">Signed in as {email}.</p>
      <Input
        className="mt-4 text-center font-mono tracking-[0.2em]"
        placeholder="XXXX-XXXX"
        autoFocus
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      {error ? <p className="type-caption mt-3 text-destructive">{error}</p> : null}
      <div className="mt-4 flex gap-2">
        <Button className="flex-1" onClick={() => void decide(true)} disabled={busy || !code.trim()}>
          {busy ? "…" : "Approve"}
        </Button>
        <Button variant="ghost" onClick={() => void decide(false)} disabled={busy || !code.trim()}>
          Deny
        </Button>
      </div>
    </div>
  );
}
