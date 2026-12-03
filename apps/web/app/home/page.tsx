import type { Metadata } from "next";
import { Closing } from "@/components/landing/Closing";
import { Hero } from "@/components/landing/Hero";
import { LocalFirst } from "@/components/landing/LocalFirst";
import { Showcase } from "@/components/landing/Showcase";
import { Story } from "@/components/landing/Story";

export const metadata: Metadata = {
  title: { absolute: "Curio — What you read should stay with you" },
  description:
    "Curio is a quiet companion for your reading life, so the ideas that matter are there when you need them.",
  openGraph: {
    title: "Curio — What you read should stay with you",
    description:
      "A quiet companion for your reading life, so the ideas that matter are there when you need them.",
    url: "/home",
  },
};

export default function LandingPage() {
  return (
    <main>
      <Hero />
      <Story />
      <Showcase />
      <LocalFirst />
      <Closing />
    </main>
  );
}
