"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { toggleTheme } from "@/lib/theme";

/** Palette.tsx listens for this — the chip is a button-shaped shortcut. */
export const OPEN_PALETTE = "curio:open-lift";

const SECTIONS: [string, string][] = [
  ["#library", "Library"],
  ["#reader", "Reader"],
  ["#agent", "Agent"],
  ["#memory", "Review"],
  ["#sharing", "Sharing"],
  ["#agents", "API"],
];

/**
 * The bar is not a slab. It is a row of floating things over the page, with a
 * wash of the page's own colour fading out underneath — so the content scrolls
 * behind the links rather than being cut off by a bar.
 */
export function Bar({ onSignIn, onStart }: { onSignIn: () => void; onStart: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const onScroll = (): void => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The menu is a sheet over the page: it gives way to anything that means the
  // visitor has moved on.
  useEffect(() => {
    if (!menu) return undefined;
    const close = (): void => setMenu(false);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close);
    };
  }, [menu]);

  return (
    <header className="l-bar" data-scrolled={scrolled ? "1" : "0"} data-menu={menu ? "1" : "0"}>
      <a className="l-brand" href="#top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/curio-logo.png" alt="" width={22} height={22} />
        <span>curio</span>
        <span className="l-version">v0.1</span>
      </a>

      <nav aria-label="Sections">
        {SECTIONS.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
      </nav>

      <div className="l-bar-end">
        <button
          type="button"
          className="l-icon-btn l-theme"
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
        <button type="button" className="l-btn small" onClick={onSignIn}>
          Sign in
        </button>
        <button type="button" className="l-btn small primary" onClick={onStart}>
          Start reading
        </button>
      </div>
    </header>
  );
}
