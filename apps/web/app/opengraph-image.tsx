import { ImageResponse } from "next/og";
import { PWA } from "@/lib/pwa";

/**
 * The share card for the app root.
 *
 * The landing is the running product, so a link to `/` rendered nothing for a
 * crawler or a preview: no Open Graph image, and no server-rendered copy to
 * scrape. Public lists and profiles already had cards; this is the root's. It is
 * generated rather than shipped as a binary, so the tagline cannot drift from
 * the manifest's.
 */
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
          justifyContent: "center",
          background: PWA.chrome.dark,
          color: "#f4f4f5",
          padding: "96px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 28, height: 28, borderRadius: 999, background: "#16a34a" }} />
          <div style={{ fontSize: 84, fontWeight: 600, letterSpacing: -2 }}>{PWA.name}</div>
        </div>
        <div
          style={{
            marginTop: 28,
            fontSize: 34,
            lineHeight: 1.35,
            color: "#a1a1aa",
            maxWidth: 860,
          }}
        >
          {PWA.description}
        </div>
      </div>
    ),
    size,
  );
}
