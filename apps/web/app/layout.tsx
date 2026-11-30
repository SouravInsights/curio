import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/lib/providers";
import { PWA, SPLASH_IMAGES } from "@/lib/pwa";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

/* The landing's display voice: one modern sans for headlines and body, with
   its own mono for labels and keys. The app keeps Inter; the landing reads
   in Geist, so the page has a voice of its own without a second download
   for anyone who never leaves the app. */
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

/**
 * `viewport-fit=cover` lets the app paint under the notch; `interactive-widget`
 * resizes the layout when the keyboard opens instead of covering the field.
 * `themeColor` is per scheme, so the status bar follows the reader's theme; the
 * manifest's single colour cannot, which is why it takes the dark default.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  colorScheme: "light dark",
  // The chrome colour, not the page: the status and navigation bars must meet
  // the list, the panes and the nav. The inline theme script keeps it in step.
  themeColor: PWA.chrome.dark,
};

export const metadata: Metadata = {
  // Makes file-based icons and social images absolute, which crawlers require.
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: { default: "Curio", template: "%s · Curio" },
  description: PWA.description,
  applicationName: PWA.name,
  // Installed on iOS the app runs full-screen from the home screen. iOS has no
  // manifest field for a launch screen: it wants one image per device geometry
  // and theme, matched by media query. The table and the files live in
  // lib/pwa.ts and public/splash.
  appleWebApp: {
    capable: true,
    title: PWA.shortName,
    statusBarStyle: "default",
    startupImage: SPLASH_IMAGES,
  },
  formatDetection: { telephone: false },
};

/**
 * The theme is set before paint, from localStorage, so there is no flash of the
 * wrong surface. Dark is the default: this is a reading app and the reference is
 * a dark reader.
 */
const themeScript = `try{var t=localStorage.getItem("curio-theme");var d=t?t==="dark":true;var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",d?"${PWA.chrome.dark}":"${PWA.chrome.light}");}catch(err){document.documentElement.classList.add("dark");}`;

/**
 * Dev only. A service worker left by an earlier production run serves
 * `/_next/static/*` cache-first, so it keeps serving the old bundle — and the
 * "unregister in dev" code lives inside that bundle, so it never runs. The
 * shell is network-first, so this inline script always arrives fresh and breaks
 * the cycle before the app boots. Production registers its worker normally.
 */
const devSwResetScript = `if("serviceWorker" in navigator){navigator.serviceWorker.getRegistrations().then(function(rs){rs.forEach(function(r){r.unregister()})}).catch(function(){});if("caches" in self){caches.keys().then(function(ks){ks.forEach(function(k){caches.delete(k)})}).catch(function(){})}}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {process.env.NODE_ENV !== "production" ? (
          <script dangerouslySetInnerHTML={{ __html: devSwResetScript }} />
        ) : null}
      </head>
      <body
        className={`${inter.variable} ${geist.variable} ${geistMono.variable} font-sans antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
