"use client";

import { Bar } from "./Bar";
import { Hero } from "./Hero";
import { Palette } from "./Palette";
import { Keep } from "./Keep";
import { Library } from "./sections/Library";
import { ReaderSec } from "./sections/ReaderSec";
import { Today } from "./sections/Today";
import { CoReader } from "./sections/CoReader";
import { Remember } from "./sections/Remember";
import { Sharing } from "./sections/Sharing";
import { Agents } from "./sections/Agents";
import { Manifesto } from "./sections/Manifesto";
import { Ending } from "./sections/Ending";

/**
 * The landing at `/`, for the signed-out.
 *
 * One unbroken read, eight beats and no filler. The page forgets itself
 * under your eyes (hero) → the place (library, reader) → the companion
 * (the morning, beside you) → memory (review) → the ways out (cards,
 * readers, other agents) → the case, and the proof it worked on you
 * (ending).
 *
 * Text runs down a single essay column; the product breaks out of it as
 * plates at widths that vary. Two live wires run through it all: the page
 * can be highlighted (Keep), and the page answers to keys (Palette).
 */
export function Landing({ onSignIn }: { onSignIn: (mode: "in" | "up") => void }) {
  const start = (): void => onSignIn("up");

  return (
    <div className="l-page" id="top">
      <Bar onSignIn={() => onSignIn("in")} onStart={start} />
      <main>
        <Hero onStart={start} />
        <Library />
        <ReaderSec />
        <Today />
        <CoReader />
        <Remember />
        <Sharing />
        <Agents />
        <Manifesto />
        <Ending onStart={start} />
      </main>
      <Keep />
      <Palette onStart={start} onSignIn={() => onSignIn("in")} />
    </div>
  );
}
