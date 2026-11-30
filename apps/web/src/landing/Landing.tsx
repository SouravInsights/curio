"use client";

import { Bar } from "./Bar";
import { Hero } from "./Hero";
import { Palette } from "./Palette";
import { Keep } from "./Keep";
import { Library } from "./sections/Library";
import { Reader } from "./sections/Reader";
import { Agent } from "./sections/Agent";
import { Memory } from "./sections/Memory";
import { Sharing } from "./sections/Sharing";
import { Developers } from "./sections/Developers";
import { Ending } from "./Ending";

/**
 * The landing at `/`, for the signed-out.
 *
 * One reading. The hero performs the loop — it reads the page and keeps the
 * lines. Then the shelf it lands on, the reader, the agent that speaks first,
 * the memory that brings a line back, the ways out, and the machines that can
 * read it too.
 *
 * Two live wires run through it all: the page can be highlighted (Keep), and
 * the page answers to keys (Palette).
 */
export function Landing({ onSignIn }: { onSignIn: (mode: "in" | "up") => void }) {
  const start = (): void => onSignIn("up");
  return (
    <div className="l-page" id="top">
      <Bar onSignIn={() => onSignIn("in")} onStart={start} />
      <main>
        <Hero onStart={start} />
        <Library />
        <Reader />
        <Agent />
        <Memory />
        <Sharing />
        <Developers />
        <Ending onStart={start} />
      </main>
      <Keep />
      <Palette onStart={start} onSignIn={() => onSignIn("in")} />
    </div>
  );
}
