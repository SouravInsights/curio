"use client";

import { Figure } from "../Figure";
import { Heading, Mark } from "../Heading";
import { KEY_STRIP } from "../data";

/**
 * § The reading room — the one full-width band.
 *
 * The feature is the absence: one column of text and nothing else asking.
 * So the figure is a slice across the fullscreen reader, and the keymap
 * follows as real caps, because "keyboard-first" is something this page
 * can simply demonstrate.
 */
export function ReaderSec() {
  return (
    <section id="reader" className="l-band" aria-label="The reader">
      <div className="l-run">
        <Heading>
          Built to be <Mark>read in</Mark>, not managed.
        </Heading>
        <p className="l-lede">
          One column, set the way you like it. Highlights anchor to the words, so they stay
          found — and it's local-first, so it opens instantly with the network off.
        </p>
      </div>

      <div className="l-art" style={{ "--w": "1280px" } as React.CSSProperties}>
        <Figure
          band
          src="/curio-shots/fullscreen-reader.webp"
          alt="The reader in focus mode: a serif column, one line marked gold, no chrome anywhere"
          caption="focus mode — the app leaves; the piece stays"
        />
      </div>

      <div className="l-run">
        <Heading as="h3" className="l-h3">
          Every action is a key press.
        </Heading>
        <p className="l-lede">
          <kbd className="l-kbd">F</kbd> folds the rest of the app away.{" "}
          <kbd className="l-kbd">⌘</kbd>
          <kbd className="l-kbd">K</kbd> carries everything else. These work on this page too — go
          ahead.
        </p>
        <div className="l-keystrip" role="list" aria-label="The real keymap">
          {KEY_STRIP.map((k) => (
            <span className="l-keyset" role="listitem" key={k.label}>
              <span className="l-keys-mini" aria-hidden="true">
                {k.keys.map((key) => (
                  <kbd className="l-kbd" key={key}>
                    {key}
                  </kbd>
                ))}
              </span>
              <span className="l-keyset-label">{k.label}</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
