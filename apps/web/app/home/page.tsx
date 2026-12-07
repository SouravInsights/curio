import type { Metadata } from "next";
import { AgentPrinciple } from "@/landing/AgentPrinciple";
import { BringReading } from "@/landing/BringReading";
import { Closing } from "@/landing/Closing";
import { Hero } from "@/landing/Hero";
import { Keyboard } from "@/landing/Keyboard";
import { LocalFirst } from "@/landing/LocalFirst";
import { Newsletter } from "@/landing/Newsletter";
import { Showcase } from "@/landing/Showcase";
import { Story } from "@/landing/Story";

export const metadata: Metadata = {
  title: { absolute: "Curio — What you read should stay with you" },
  description:
    "A reading app for articles, highlights, and newsletters. Curio works offline, syncs when you choose, and never reads for you.",
  openGraph: {
    title: "Curio — What you read should stay with you",
    description:
      "Save articles, keep your highlights, and read offline. Start without an account.",
    url: "/home",
  },
};

export default function LandingPage() {
  return (
    <main>
      <Hero />
      <Story />
      <AgentPrinciple />
      <Showcase />
      <Keyboard />
      <LocalFirst />
      <BringReading />
      <Newsletter />
      <Closing />
    </main>
  );
}
