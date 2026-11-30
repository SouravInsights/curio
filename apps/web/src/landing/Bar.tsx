"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { toggleTheme } from "@/lib/theme";

/** Palette.tsx listens for this — the chip is a button-shaped shortcut. */
export const OPEN_PALETTE = "curio:open-lift";

/**
 * The fixed bar: the mark, the chapter anchors, the ⌘K chip, theme, and
 * the way in. The chip advertises the binding once, plainly; pressing it
 * behaves exactly like the keys.
 */
export function Bar({ onSignIn, onStart }: { onSignIn: () => void; onStart: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = (): void => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="l-bar" data-scrolled={scrolled ? "1" : "0"}>
      <a href="#top" style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/curio-logo.png" alt="" width={22} height={22} />
        <span style={{ fontWeight: 600, fontSize: "var(--text-strong)" }}>Curio</span>
      </a>
      <nav aria-label="Sections">
        <a href="#library">Library</a>
        <a href="#reader">Reader</a>
        <a href="#agent">The agent</a>
        <a href="#sharing">Sharing</a>
        <a href="#agents">Developers</a>
      </nav>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          type="button"
          className="l-btn l-btn-ghost l-bar-pal"
          aria-label="Go anywhere — press ⌘K"
          title="Go anywhere"
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_PALETTE))}
        >
          <kbd className="l-kbd">⌘</kbd>
          <kbd className="l-kbd">K</kbd>
        </button>
        <button
          type="button"
          className="l-btn l-btn-ghost"
          aria-label="Toggle light and dark"
          onClick={toggleTheme}
          style={{ width: "var(--h-control)", paddingInline: 0 }}
        >
          <span className="dark-only" aria-hidden="true">
            <Sun size={15} />
          </span>
          <span className="light-only" aria-hidden="true">
            <Moon size={15} />
          </span>
        </button>
        <button type="button" className="l-btn l-btn-ghost" onClick={onSignIn}>
          Sign in
        </button>
        <button type="button" className="l-btn l-btn-primary" onClick={onStart}>
          Start reading
        </button>
      </div>
    </header>
  );
}
