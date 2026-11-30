"use client";

import { useEffect, useState } from "react";

/** Palette.tsx listens for this — the chip is a button-shaped shortcut. */
export const OPEN_PALETTE = "curio:open-lift";

/**
 * The chrome is a mark and a way in. No centered link list, no full-width
 * strip of navigation — the sections are reached from ⌘K, which is how the
 * app is reached too. It is bare over the hero and materialises as the page
 * scrolls under it.
 */
export function Bar({ onSignIn, onStart }: { onSignIn: () => void; onStart: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = (): void => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="l-nav" data-scrolled={scrolled ? "1" : "0"}>
      <a className="l-nav-mark" href="#top" aria-label="Curio — back to top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/curio-logo.png" alt="" width={22} height={22} />
        <span>Curio</span>
      </a>
      <div className="l-nav-actions">
        <button
          type="button"
          className="l-nav-cmd"
          aria-label="Go anywhere — press ⌘K"
          title="Go anywhere"
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_PALETTE))}
        >
          ⌘K
        </button>
        <button type="button" className="l-nav-link" onClick={onSignIn}>
          Sign in
        </button>
        <button type="button" className="l-btn l-btn-primary" onClick={onStart}>
          Start reading
        </button>
      </div>
    </header>
  );
}
