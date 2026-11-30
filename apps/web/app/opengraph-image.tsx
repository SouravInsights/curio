import { ImageResponse } from "next/og";
import { PWA } from "@/lib/pwa";

/**
 * The share card for the app root.
 *
 * The landing is the running product, so a link to `/` used to render nothing
 * for a crawler. This is the root's card, and it is a fragment of the app
 * itself: the library list, on its own surface, with the real type hierarchy.
 * No gradient, no tagline, no hero. It looks like the product because it is the
 * product, which is the whole idea of the landing.
 *
 * The bot is inlined as an SVG data URI so the image needs no asset fetch and
 * its geometry cannot drift from the real mascot.
 */
const BOT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="2 8 60 48" width="60" height="48"><g fill="#22c55e"><path d="M 25 10 L 39 10 C 47.64 10 51 13.36 51 22 L 51 32 C 51 43.52 46.52 48 35 48 L 29 48 C 17.48 48 13 43.52 13 32 L 13 22 C 13 13.36 16.36 10 25 10 Z"/><rect x="7" y="18" width="10" height="8" rx="4" transform="rotate(30 12 22)"/><rect x="47" y="18" width="10" height="8" rx="4" transform="rotate(-30 52 22)"/><rect x="18.5" y="42.5" width="11" height="11" rx="5.5" transform="rotate(-18 24 48)"/><rect x="34.5" y="42.5" width="11" height="11" rx="5.5" transform="rotate(18 40 48)"/></g><rect x="18.5" y="22" width="11" height="12" rx="5.25" fill="#21201C"/><circle cx="21.9" cy="25.6" r="1.7" fill="#FFFDF8"/><rect x="34.5" y="22" width="11" height="12" rx="5.25" fill="#21201C"/><circle cx="37.9" cy="25.6" r="1.7" fill="#FFFDF8"/></svg>`;
const BOT_URI = `data:image/svg+xml,${encodeURIComponent(BOT)}`;

const ROWS = [
  { title: "What it feels like building with Stripe Projects", site: "Stripe", time: "6 min", hue: "#635bff" },
  { title: "The Value of Things", site: "journal.stuffwithstuff.com", time: "12 min", hue: "#e5b567" },
  { title: "How to Research Anything", site: "Polymath Investor", time: "16 min", hue: "#4f8ef7" },
  { title: "Train Your Judgement", site: "Emil Kowalski", time: "1 min", hue: "#e06a6a" },
];

export const alt = `${PWA.name}, a reading companion`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#0e0e10",
          color: "#ececef",
          padding: "56px 64px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <img src={BOT_URI} width={34} height={27} alt="" />
          <div style={{ display: "flex", fontSize: 25, fontWeight: 600, letterSpacing: -0.3 }}>
            Curio
          </div>
          <div style={{ display: "flex", marginLeft: "auto", fontSize: 19, color: "#63636b" }}>
            curio.souravinsights.com
          </div>
        </div>

        <div style={{ display: "flex", marginTop: "46px", fontSize: 19, color: "#8a8a93" }}>
          Library
        </div>
        <div style={{ display: "flex", marginTop: "14px", height: 1, background: "#ffffff16" }} />

        {ROWS.map((row, i) => (
          <div key={row.title} style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "22px", padding: "19px 0" }}>
              <div
                style={{
                  display: "flex",
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  background: row.hue,
                  opacity: 0.85,
                }}
              />
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ display: "flex", fontSize: 29, color: "#ececef" }}>{row.title}</div>
                <div style={{ display: "flex", marginTop: 3, fontSize: 19, color: "#7a7a82" }}>
                  {row.site}
                </div>
              </div>
              <div style={{ display: "flex", fontSize: 19, color: "#63636b" }}>{row.time}</div>
            </div>
            {i < ROWS.length - 1 ? (
              <div style={{ display: "flex", height: 1, background: "#ffffff12" }} />
            ) : null}
          </div>
        ))}
      </div>
    ),
    size,
  );
}
