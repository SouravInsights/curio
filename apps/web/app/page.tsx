"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Shell } from "@/components/Shell";
import { SignIn } from "@/components/SignIn";
import { useMe } from "@/lib/queries";
import { Landing } from "@/landing/Landing";
import "./landing.css";

/**
 * The home route. Signed in: the reading app. Signed out: the landing page,
 * the argument for the reading app. There is no /landing route — `/` is it.
 *
 * While the session is unknown, render the quiet mark rather than the wrong
 * half: a flash of landing to a signed-in reader is worse than a beat of
 * stillness.
 */
export default function Page() {
  const client = useQueryClient();
  const account = useMe();
  const user = account.data;
  const [door, setDoor] = useState<"landing" | "in" | "up">("landing");

  if (user === undefined && !account.isError) {
    return (
      <div
        style={{
          display: "grid",
          placeItems: "center",
          height: "100svh",
          background: "hsl(var(--background))",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/curio-logo.png" alt="Curio" width={44} height={44} />
      </div>
    );
  }
  if (user) return <Shell />;
  if (door !== "landing") {
    return <SignIn initialMode={door} onDone={() => void client.invalidateQueries()} />;
  }
  return <Landing onSignIn={(mode) => setDoor(mode)} />;
}
