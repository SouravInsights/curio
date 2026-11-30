import { ImageResponse } from "next/og";
import { PWA } from "@/lib/pwa";

/**
 * The share card for Curio.
 *
 * One idea: the mascot, the name, and the hook from the README — the line that
 * makes someone want to know more. The word "four" wears a highlight mark,
 * the same warm amber the reader uses, so the card does what the product does.
 *
 * No gradient. No glow. No scattered cards. The mascot's pose is the fun, the
 * copy is the hook, the highlight is the one design detail. The rest is air.
 */

const BOT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="2 8 60 48" width="60" height="48"><g fill="#22c55e"><path d="M 25 10 L 39 10 C 47.64 10 51 13.36 51 22 L 51 32 C 51 43.52 46.52 48 35 48 L 29 48 C 17.48 48 13 43.52 13 32 L 13 22 C 13 13.36 16.36 10 25 10 Z"/><rect x="7" y="18" width="10" height="8" rx="4" transform="rotate(30 12 22)"/><rect x="47" y="18" width="10" height="8" rx="4" transform="rotate(-30 52 22)"/><rect x="18.5" y="42.5" width="11" height="11" rx="5.5" transform="rotate(-18 24 48)"/><rect x="34.5" y="42.5" width="11" height="11" rx="5.5" transform="rotate(18 40 48)"/></g><rect x="18.5" y="22" width="11" height="12" rx="5.25" fill="#21201C"/><circle cx="21.9" cy="25.6" r="1.7" fill="#FFFDF8"/><rect x="34.5" y="22" width="11" height="12" rx="5.25" fill="#21201C"/><circle cx="37.9" cy="25.6" r="1.7" fill="#FFFDF8"/></svg>`;
const BOT_URI = `data:image/svg+xml,${encodeURIComponent(BOT)}`;

export const alt = `${PWA.name} — you save forty things and read four`;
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
          alignItems: "center",
          justifyContent: "center",
          background: "#19191b",
          color: "#ececef",
          padding: "0 80px",
        }}
      >
        {/* ── mascot + wordmark ──────────────────────────────────────── */}
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <img src={BOT_URI} width={80} height={64} alt="" />
          <div
            style={{
              display: "flex",
              fontSize: 34,
              fontWeight: 700,
              letterSpacing: -1,
            }}
          >
            Curio
          </div>
        </div>

        {/* ── the hook ───────────────────────────────────────────────── */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            marginTop: 48,
            gap: 6,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 48,
              fontWeight: 600,
              letterSpacing: -1.2,
              color: "#ececef",
            }}
          >
            You save forty things
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontSize: 48,
              fontWeight: 600,
              letterSpacing: -1.2,
            }}
          >
            <span style={{ color: "#ececef" }}>and read&nbsp;</span>
            {/* The highlight: the app's own mark, on the word that matters. */}
            <span
              style={{
                display: "flex",
                background: "rgba(255,214,10,0.22)",
                borderRadius: 6,
                padding: "2px 10px",
                color: "#ececef",
              }}
            >
              four
            </span>
            <span style={{ color: "#ececef" }}>.</span>
          </div>
        </div>

        {/* ── tagline ────────────────────────────────────────────────── */}
        <div
          style={{
            display: "flex",
            marginTop: 32,
            fontSize: 21,
            color: "#63636b",
            letterSpacing: -0.3,
          }}
        >
          A reading companion with an agent that never forgets a line.
        </div>

        {/* ── URL ────────────────────────────────────────────────────── */}
        <div
          style={{
            display: "flex",
            position: "absolute",
            bottom: 40,
            fontSize: 17,
            color: "#3a3a42",
            letterSpacing: -0.2,
          }}
        >
          curio.souravinsights.com
        </div>
      </div>
    ),
    size,
  );
}
