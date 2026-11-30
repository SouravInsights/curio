"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { toggleTheme } from "@/lib/theme";

/**
 * The landing, in one screen.
 *
 * There is nowhere to scroll, so the page has to say the whole thing at once:
 * the promise, the proof of it, and the two ways in. The proof is the headline
 * performing the product on itself — the word "leaving" fades the way reading
 * does, and "stays" takes the mark the way a kept line does. Everything else
 * is the app's own chrome and the app's own tokens.
 */
export function Landing({ onSignIn }: { onSignIn: (mode: "in" | "up") => void }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep(4);
      return undefined;
    }
    const timers = [
      window.setTimeout(() => setStep(1), 140), // the first line arrives
      window.setTimeout(() => setStep(2), 1150), // "leaving" begins to go
      window.setTimeout(() => setStep(3), 1560), // the answer, and the mark
      window.setTimeout(() => setStep(4), 2050), // the way in
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  return (
    <div
      className="l-page"
      data-l1={step >= 1 ? "true" : "false"}
      data-gone={step >= 2 ? "true" : "false"}
      data-l2={step >= 3 ? "true" : "false"}
      data-kept={step >= 3 ? "true" : "false"}
      data-cta={step >= 4 ? "true" : "false"}
    >
      <header className="l-head">
        <span className="l-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/curio-logo.png" alt="" width={22} height={22} />
          <span>Curio</span>
        </span>
        <button
          type="button"
          className="l-theme"
          aria-label="Toggle light and dark"
          onClick={toggleTheme}
        >
          <span className="dark-only" aria-hidden="true">
            <Sun size={15} />
          </span>
          <span className="light-only" aria-hidden="true">
            <Moon size={15} />
          </span>
        </button>
      </header>

      <main className="l-main">
        <h1 className="l-h1">
          <span className="l-l1">
            Everything you read is <span className="l-leaving">leaving</span>.
          </span>
          <span className="l-l2">
            Curio is where it <span className="l-kept">stays</span>.
          </span>
        </h1>

        <p className="l-sub">A reading app, with an agent that never forgets a line of it.</p>

        <div className="l-cta">
          <button type="button" className="l-btn primary" onClick={() => onSignIn("up")}>
            Start reading
          </button>
          <button type="button" className="l-btn" onClick={() => onSignIn("in")}>
            Sign in
          </button>
        </div>
      </main>

      <footer className="l-foot">
        <span>Local-first</span>
        <i aria-hidden="true">·</i>
        <span>MCP + CLI + API</span>
        <i aria-hidden="true">·</i>
        <span>Your data, exportable</span>
      </footer>
    </div>
  );
}
