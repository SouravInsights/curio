import type { Metadata } from "next";
import { AgentPrinciple } from "@/components/landing/AgentPrinciple";
import { BringReading } from "@/components/landing/BringReading";
import { Closing } from "@/components/landing/Closing";
import { Hero } from "@/components/landing/Hero";
import { Keyboard } from "@/components/landing/Keyboard";
import { LocalFirst } from "@/components/landing/LocalFirst";
import { Newsletter } from "@/components/landing/Newsletter";
import { Showcase } from "@/components/landing/Showcase";
import { Story } from "@/components/landing/Story";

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
