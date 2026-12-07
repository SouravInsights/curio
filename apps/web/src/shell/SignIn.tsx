import { useState, type FormEvent } from "react";
import { forgotPassword, me, signIn, signUp, type Me } from "@/data/api";
import { Button } from "@curio/ui/components/button";
import { DialogDescription, DialogTitle } from "@curio/ui/components/ui/dialog";
import { Input } from "@curio/ui/components/input";

/**
 * Creating an account, as a dialog body, never a page.
 *
 * It opens over the app, not in place of it: the guest keeps the piece they
 * were reading and the room they were in, and the account is an addition to
 * that. The parent supplies the `DialogContent` and owns the open state; this
 * owns only the form.
 *
 * Three faces: sign in, sign up, and reset. Reset lives here rather than on its
 * own route because it starts from the same email field, and a person who
 * forgot their password is already looking at this dialog.
 */
type Mode = "in" | "up" | "reset";

export function SignIn({
  onDone,
  onCancel,
  initialMode = "up",
  reason,
  variant = "dialog",
  oauthQuery,
}: {
  onDone: (user: Me) => void;
  /** A guest can decline: the app is still usable without an account. */
  onCancel?: () => void;
  initialMode?: "in" | "up";
  /** Why the dialog opened, the thing the guest just reached for. */
  reason?: string;
  /**
   * `dialog` renders the title for a Radix dialog; `page` renders it as plain
   * headings. The OAuth login route uses `page`, so the modal stays the app's
   * only in-app sign-in surface.
   */
  variant?: "dialog" | "page";
  /**
   * The signed OAuth query, when this sign-in is resuming a connector. Passing
   * it makes the provider continue the authorization on the sign-in response.
   */
  oauthQuery?: string;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "reset") {
        await forgotPassword(email);
        setSent(true);
        return;
      }
      const next =
        mode === "in"
          ? await signIn(email, password, oauthQuery)
          : await signUp(email, password, name || email.split("@")[0]!, oauthQuery);
      // A connector sign-in hands back where to go next; follow it.
      if (next?.url) {
        window.location.href = next.url;
        return;
      }
      const user = await me();
      if (user) onDone(user);
      else setError("Signed in, but the session could not be read.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  const title =
    mode === "in" ? "Sign in to Curio" : mode === "reset" ? "Reset your password" : "Create your account";
  const description =
    mode === "in"
      ? "Welcome back."
      : mode === "reset"
        ? "We will email you a link to set a new one."
        : (reason ?? "So Curio can answer from everything you read.");

  return (
    <>
      {variant === "page" ? (
        <>
          <h1 className="type-title">{title}</h1>
          <p className="type-caption text-muted-foreground">{description}</p>
        </>
      ) : (
        <>
          <DialogTitle className="type-title">{title}</DialogTitle>
          <DialogDescription className="type-caption text-muted-foreground">
            {description}
          </DialogDescription>
        </>
      )}

      <form onSubmit={submit} className="flex flex-col gap-3">
        {mode === "up" ? (
          <Input
            placeholder="Name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        ) : null}
        <Input
          type="email"
          required
          placeholder="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {mode === "reset" ? null : (
          <Input
            type="password"
            required
            minLength={8}
            placeholder="Password"
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        {error ? <p className="type-caption text-destructive">{error}</p> : null}
        {sent ? (
          <p className="type-caption text-muted-foreground">
            Check your email for the link. It works once, and expires in an hour.
          </p>
        ) : null}
        <Button type="submit" disabled={busy || sent}>
          {busy ? "…" : mode === "in" ? "Sign in" : mode === "reset" ? "Send reset link" : "Create account"}
        </Button>

        {mode === "in" ? (
          <button
            type="button"
            className="type-caption text-center text-faint-foreground underline-offset-4 hover:text-foreground hover:underline"
            onClick={() => {
              setMode("reset");
              setError("");
              setSent(false);
            }}
          >
            Forgot password?
          </button>
        ) : null}

        <p className="type-caption text-center">
          {mode === "in" ? "No account yet? " : "Already have one? "}
          <button
            type="button"
            className="text-foreground underline underline-offset-4"
            onClick={() => {
              setMode(mode === "in" ? "up" : "in");
              setError("");
              setSent(false);
            }}
          >
            {mode === "in" ? "Create one" : "Sign in"}
          </button>
        </p>

        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="type-caption w-full text-center text-faint-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Keep reading as a guest
          </button>
        ) : null}
      </form>
    </>
  );
}
