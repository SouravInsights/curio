"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toggleTheme } from "@/lib/theme";

/**
 * The page's own ⌘K — and the keymap sheet behind `?`.
 *
 * Keyboard-first is a claim every reader app makes; this page proves it on
 * itself. The palette jumps to any section and runs the page's actions
 * (start reading, sign in, light/dark, back to top). `?` shows the keys
 * the page answers to, and points at the app's full map.
 *
 * The rules the app's command surface lives by apply here too: opening is
 * instant-on-the-key, the panel's motion is small and single-purpose, and
 * typing into any real dialog (the quote studio) never falls through to
 * these bindings.
 */
export function Palette({
  onStart,
  onSignIn,
}: {
  onStart: () => void;
  onSignIn: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [keys, setKeys] = useState(false);

  useEffect(() => {
    // The bar's chip and the keys are the same door.
    const onOpen = (): void => setOpen(true);
    window.addEventListener("curio:open-lift", onOpen);
    return () => window.removeEventListener("curio:open-lift", onOpen);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const isPalette = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      // Our own dialogs are up: ⌘K closes them, every other key is theirs.
      if (open || keys) {
        if (isPalette) {
          e.preventDefault();
          setOpen(false);
          setKeys(false);
        }
        return;
      }
      // Another modal (the quote studio) owns the keyboard entirely.
      if (anotherModalUp()) return;
      if (isPalette) {
        e.preventDefault();
        setOpen(true);
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "?") {
        e.preventDefault();
        setKeys(true);
      } else if (e.key.toLowerCase() === "t") {
        toggleTheme();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, keys]);

  return (
    <>
      {open ? (
        <PalettePanel
          onClose={() => setOpen(false)}
          onStart={() => {
            setOpen(false);
            onStart();
          }}
          onSignIn={() => {
            setOpen(false);
            onSignIn();
          }}
        />
      ) : null}
      {keys ? <KeysSheet onClose={() => setKeys(false)} /> : null}
    </>
  );
}

/** True while a real modal (the quote studio) is up — its keys are its own. */
function anotherModalUp(): boolean {
  return Boolean(document.querySelector('[role="dialog"]'));
}

/* ── the panel ─────────────────────────────────────────────────────────── */

interface Command {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

const SECTIONS: [string, string][] = [
  ["The shelf", "#library"],
  ["The reader", "#reader"],
  ["The morning briefing", "#agent"],
  ["Reading beside you", "#beside"],
  ["Memory, kept", "#memory"],
  ["Sharing", "#sharing"],
  ["For other agents", "#agents"],
];

function PalettePanel({
  onClose,
  onStart,
  onSignIn,
}: {
  onClose: () => void;
  onStart: () => void;
  onSignIn: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [closing, setClosing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<Element | null>(null);

  const close = useCallback((): void => {
    setClosing(true);
    window.setTimeout(() => {
      (restoreRef.current as HTMLElement | null)?.focus?.();
      onClose();
    }, 130);
  }, [onClose]);

  useEffect(() => {
    restoreRef.current = document.activeElement;
    inputRef.current?.focus();
  }, []);

  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const commands = useMemo<Command[]>(() => {
    const go = (hash: string) => () => {
      close();
      window.setTimeout(() => {
        document
          .querySelector(hash)
          ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
      }, 140);
    };
    const list: Command[] = [
      ...SECTIONS.map(([label, hash]) => ({ id: hash, label, hint: "jump to", run: go(hash) })),
      { id: "start", label: "Start reading", hint: "sign up", run: onStart },
      { id: "signin", label: "Sign in", hint: "", run: onSignIn },
      { id: "theme", label: "Toggle light and dark", hint: "t", run: toggleTheme },
      { id: "top", label: "Back to top", hint: "", run: go("#top") },
    ];
    return list;
  }, [close, onStart, onSignIn, reduced]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => setActive(0), [query]);

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (shown.length === 0) return;
      const dir = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (a + dir + shown.length) % shown.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      shown[active]?.run();
    } else if (e.key === "Tab") {
      e.preventDefault(); // the panel owns focus while it lives
    }
  };

  return (
    <div
      className="l-lift"
      data-state={closing ? "closed" : "open"}
      role="dialog"
      aria-modal="true"
      aria-label="Go anywhere"
      onKeyDown={onKeyDown}
    >
      <button type="button" className="l-scrim" aria-label="Close" onClick={close} />
      <div className="l-lift-panel">
        {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
        <label htmlFor="l-lift-input" className="sr-only">
          Search this page
        </label>
        <input
          id="l-lift-input"
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Go anywhere — try “briefing”"
          autoComplete="off"
          spellCheck={false}
          aria-activedescendant={shown[active] ? `l-opt-${shown[active].id}` : undefined}
          aria-controls="l-lift-list"
          role="combobox"
          aria-expanded="true"
        />
        <div className="l-lift-list" id="l-lift-list" role="listbox">
          {shown.map((c, i) => (
            <button
              type="button"
              role="option"
              aria-selected={i === active}
              id={`l-opt-${c.id}`}
              key={c.id}
              className="l-lift-row"
              data-active={i === active ? "1" : "0"}
              onPointerMove={() => setActive(i)}
              onClick={() => c.run()}
            >
              <span>{c.label}</span>
              {c.hint ? <span className="l-lift-hint">{c.hint}</span> : null}
            </button>
          ))}
          {shown.length === 0 ? <p className="l-lift-empty">Nothing on this page by that name.</p> : null}
        </div>
        <div className="l-lift-foot" aria-hidden="true">
          <span>
            <kbd>↑↓</kbd> move · <kbd>⏎</kbd> open · <kbd>esc</kbd> close
          </span>
          <span>press ? for every key</span>
        </div>
      </div>
    </div>
  );
}

/* ── the `?` sheet ─────────────────────────────────────────────────────── */

const PAGE_KEYS: [string, string][] = [
  ["⌘K or /", "go anywhere"],
  ["?", "this sheet"],
  ["t", "light ↔ dark"],
  ["esc", "close anything"],
];

/* The page binds four keys; the app binds the rest — the sheet says so. */

function KeysSheet({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="l-lift" data-state="open" role="dialog" aria-modal="true" aria-label="Page keys">
      <button type="button" className="l-scrim" aria-label="Close" onClick={onClose} />
      <div className="l-lift-panel l-keys-sheet">
        <p className="l-lift-title">This page answers to keys</p>
        {PAGE_KEYS.map(([k, label]) => (
          <div className="l-keyrow" key={k}>
            <span>{label}</span>
            <span className="l-keys-mini">
              {k.split(" or ").map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
          </div>
        ))}
        <p className="l-lift-note">
          The app goes further — A asks, F hides the chrome, J and K walk the pile, G then a
          letter jumps anywhere. Twenty-three keys; the whole map is one ? away inside.
        </p>
        <button type="button" ref={closeRef} className="l-btn l-btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
