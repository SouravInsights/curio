"use client";

import { DownloadSimple, Export, X } from "@phosphor-icons/react";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@curio/ui/components/ui/button";
import { Curio } from "@curio/ui/components/curio/mascot";

/**
 * The install affordance.
 *
 * There is no single install path, so this is not one banner. Chrome and
 * Android fire `beforeinstallprompt`, and that event is the only way to open the
 * native install sheet — so it is captured and stashed rather than left to the
 * browser's own mini-infobar.
 *
 * iOS is the other half. Safari does not implement `beforeinstallprompt`, and
 * neither do Chrome, Firefox or Edge on iOS, because every browser there is
 * WebKit underneath. Waiting on the event meant iOS saw nothing at all. The API
 * does not exist, so the honest affordance is the instruction Apple actually
 * supports: Share → Add to Home Screen. And because that is a Safari feature,
 * Chrome on iOS is told to open in Safari rather than left waiting for a button
 * that will never appear.
 *
 * Chrome promotes installs once, then not again for a long while — so after
 * someone installs and later removes the app, the event may not fire for
 * months. On Android the browser menu can always install, so the prompt falls
 * back to that instruction instead of going silent. `getInstalledRelatedApps`
 * says whether the app is really installed, so the fallback never shows to a
 * phone that still has it.
 *
 * A dismissal is not written down: it hides the banner for the open page and
 * comes back on the next load. An install ask that can hide for good is a dead
 * end, and the reader should never have to clear site data to see it again.
 */

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    /** Stashed by the head script in `app/layout.tsx`, before React mounts. */
    __curioInstall?: InstallEvent | null;
  }
}

type Mode = "native" | "ios-safari" | "ios-other" | "android-manual";

/** Fired by the head script when a `beforeinstallprompt` is captured. */
const INSTALL_EVENT = "curio:install-event";

/** iPadOS reports itself as a Macintosh; touch points are what give it away. */
function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/** Only Safari can add a web app to the Home Screen on iOS. */
function isIosSafari() {
  if (!isIos()) return false;
  return !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(navigator.userAgent);
}

/**
 * Chrome, Edge, Samsung Internet and the rest of Chromium on Android can
 * install from the browser's own menu, whether or not the app is offered
 * `beforeinstallprompt`.
 */
function isAndroidChromium() {
  const ua = navigator.userAgent;
  return /Android/.test(ua) && /Chrome|EdgA|SamsungBrowser|OPR/.test(ua);
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

/** Which install affordance this browser gets, or null when there is none. */
function installMode(event: InstallEvent | null): Mode | null {
  if (event) return "native";
  if (isIosSafari()) return "ios-safari";
  if (isIos()) return "ios-other";
  if (isAndroidChromium()) return "android-manual";
  return null;
}

const subscribeToMount = () => () => {};

export function InstallPrompt() {
  const pathname = usePathname();
  const [event, setEvent] = useState<InstallEvent | null>(null);
  // null until the browser answers: false is "installable", true is "installed".
  const [installed, setInstalled] = useState<boolean | null>(null);
  // Dismissed for the open page only; a reload brings the banner back.
  const [dismissed, setDismissed] = useState(false);
  // False during SSR and the first client render, so the markup matches; true
  // once mounted, which is when `navigator` can be read.
  const mounted = useSyncExternalStore(
    subscribeToMount,
    () => true,
    () => false,
  );

  // Is the app installed? `display-mode` answers only inside the installed
  // window; a browser tab gets the answer from the browser itself. Chrome
  // withholds `beforeinstallprompt` for a while after a prior install, so this
  // is the only reliable yes/no, and the gate on the manual fallback.
  useEffect(() => {
    let cancelled = false;
    const nav = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<unknown[]>;
    };
    if (!nav.getInstalledRelatedApps) {
      setInstalled(false);
      return;
    }
    nav
      .getInstalledRelatedApps()
      .then((apps) => {
        if (!cancelled) setInstalled(apps.length > 0);
      })
      .catch(() => {
        if (!cancelled) setInstalled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The event is captured in the head (`app/layout.tsx`) before React mounts,
  // because Chrome can fire it before this effect runs and never replays it.
  // Read the stash, then follow it as the head script changes it.
  useEffect(() => {
    const sync = () => {
      setEvent(window.__curioInstall ?? null);
      // A captured event is the browser offering the install: it is not installed.
      if (window.__curioInstall) setInstalled(false);
    };
    const onInstalled = () => setInstalled(true);
    sync();
    window.addEventListener(INSTALL_EVENT, sync);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener(INSTALL_EVENT, sync);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!event) return;
    await event.prompt();
    const choice = await event.userChoice;
    // The browser's sheet was closed without installing. Put the banner away
    // for the visit; the next visit can ask again.
    if (choice.outcome === "dismissed") dismiss();
    else setEvent(null);
  }

  function dismiss() {
    setDismissed(true);
    setEvent(null);
  }

  // Stay quiet while hydrating, after a dismissal, once the app is installed,
  // inside the installed window, or on the landing page.
  const installable = installed === false;
  const hidden =
    !mounted || dismissed || !installable || isStandalone() || pathname === "/home";
  const mode = hidden ? null : installMode(event);

  if (!mode) return null;

  return (
    <div className="fixed inset-x-3 bottom-[calc(var(--tabbar-space)+0.5rem)] z-50 md:inset-x-auto md:right-5 md:bottom-5 md:w-[364px]">
      <div className="flex items-start gap-3 rounded-[var(--radius-card)] bg-popover p-3 shadow-popover">
        <Curio size={34} still />

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="type-strong">
            {mode === "ios-other" ? "Open in Safari to install" : "Install Curio"}
          </span>
          {mode === "native" ? (
            <span className="type-caption text-muted-foreground">
              Your reading, offline, one tap away.
            </span>
          ) : mode === "ios-safari" ? (
            <span className="type-caption text-muted-foreground">
              Tap <Export className="inline-block size-3 -translate-y-px" weight="bold" /> Share,
              then <span className="font-medium text-foreground">Add to Home Screen</span>.
            </span>
          ) : mode === "android-manual" ? (
            <span className="type-caption text-muted-foreground">
              Open your browser menu, then choose{" "}
              <span className="font-medium text-foreground">Install app</span>.
            </span>
          ) : (
            <span className="type-caption text-muted-foreground">
              Chrome on iOS cannot install web apps. Open Curio in Safari, then Share → Add to Home
              Screen.
            </span>
          )}
        </div>

        {mode === "native" ? (
          <Button size="sm" onClick={install}>
            <DownloadSimple className="size-3.5" weight="bold" />
            Install
          </Button>
        ) : null}

        <Button
          variant="ghost"
          size="icon-sm"
          onClick={dismiss}
          aria-label="Dismiss install prompt"
        >
          <X className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
