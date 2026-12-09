import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/shell/Providers";
import { PWA, SPLASH_IMAGES } from "@/shell/pwa";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

/**
 * The canonical app origin. Crawlers require absolute asset URLs. Next resolves
 * `images` against `metadataBase`, but it does not resolve `openGraph.videos`,
 * so the video URL is built from here by hand.
 */
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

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
  metadataBase: new URL(APP_URL),
  title: { default: "Curio", template: "%s · Curio" },
  description: PWA.description,
  applicationName: PWA.name,
  // The root is the running app, so a shared link needs its own card. The image
  // is a static JPEG in `public`, referenced by an explicit path: the file-based
  // `opengraph-image` route appends a query string, and some scrapers (WhatsApp
  // in particular) will not fetch an image URL with one. JPEG, not PNG, because
  // WhatsApp rejects the size and alpha of the PNG that preceded it.
  //
  // `og:type` stays `website`. Discord reads it to pick the layout, and
  // `video.*` selects the click-to-play player (paused on the poster). The
  // plain `website` card autoplays the video as a looping preview, which is
  // what a share card wants. Both need the image: it is the poster frame.
  openGraph: {
    type: "website",
    siteName: PWA.name,
    title: PWA.name,
    description: PWA.description,
    url: "/",
    images: [
      {
        url: "/og.jpg",
        width: 1200,
        height: 630,
        alt: `${PWA.name}, a reading companion`,
      },
    ],
    videos: [
      {
        url: new URL("/og.mp4", APP_URL),
        secureUrl: new URL("/og.mp4", APP_URL),
        type: "video/mp4",
        width: 1920,
        height: 1008,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: PWA.name,
    description: PWA.description,
    images: ["/og.jpg"],
  },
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

/**
 * The install event, captured before hydration.
 *
 * Chrome fires `beforeinstallprompt` the moment the app is installable. On a
 * return visit the service worker is already active, so that can be before
 * React has attached its listener — and the event is never replayed, so a
 * missed event means no install affordance for the whole session. Stash it
 * here, in the head, and let `InstallPrompt` read the stash.
 */
const installScript = `window.__curioInstall=null;window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__curioInstall=e;window.dispatchEvent(new Event("curio:install-event"))});window.addEventListener("appinstalled",function(){window.__curioInstall=null;window.dispatchEvent(new Event("curio:install-event"))});`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: installScript }} />
        {process.env.NODE_ENV !== "production" ? (
          <script dangerouslySetInnerHTML={{ __html: devSwResetScript }} />
        ) : null}
      </head>
      <body className={`${inter.variable} font-sans antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
