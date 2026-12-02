"use client";

import type { CSSProperties } from "react";
import { Check, Info, Warning, X } from "@phosphor-icons/react";
import { Toaster as Sonner, toast } from "sonner";

/**
 * Toasts, on the floating surface.
 *
 * Sonner owns the queue, the timing and the swipe; this owns the skin, and the
 * skin is the one `NoticeToast` drew by hand: `--radius-card`, the `--popover`
 * background, one `--shadow-float`, a caption line and a dismiss. No border, no
 * blur, no opaque ring: a float here is a hairline of light and one soft blur,
 * never more.
 *
 * One `Toaster` mounts at the app root. Callers pass a sentence:
 * `toast.success("…")`, `toast.error("…")`, or a nudge with one action.
 *
 * **When to toast.** Use a toast when the result is not visible where the action
 * was taken — an export, a delete, a share toggle, a name saved from a field — or
 * when it fails. When the result is in place, the change is the feedback and a
 * toast is noise: a toggle flipping, a count updating, a card leaving a queue, a
 * list row appearing. Never let a failure go quiet; that is the case a toast is
 * for.
 */
function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      offset={16}
      mobileOffset={16}
      gap={8}
      duration={4200}
      closeButton
      // Sonner reads `--width` twice: once for the fixed-position toaster, once
      // for each toast. `fit-content` looks right but cannot work — every toast
      // is `position: absolute`, so it contributes no intrinsic width to the
      // toaster, the toaster collapses to zero, and each toast then shrinks to
      // one character per line. Give the toaster a real, viewport-bounded width
      // and let the sentence wrap inside it.
      style={{ "--width": "min(100vw - 2rem, 24rem)" } as CSSProperties}
      icons={{
        success: <Check className="h-4 w-4 text-green-600 dark:text-green-500" weight="bold" />,
        error: <Warning className="h-4 w-4 text-destructive" weight="fill" />,
        info: <Info className="h-4 w-4 text-muted-foreground" weight="fill" />,
        close: <X className="h-3.5 w-3.5" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-[var(--radius-card)] bg-popover px-3.5 py-2.5 text-foreground shadow-float",
          content: "flex min-w-0 flex-1 flex-col gap-1",
          title: "type-caption text-foreground",
          description: "type-caption text-muted-foreground",
          icon: "mt-0.5 flex-none",
          actionButton:
            "mt-1.5 inline-flex h-7 items-center self-start rounded-[var(--radius-control)] bg-foreground px-2.5 text-[12px] font-medium text-background transition-opacity hover:opacity-90",
          closeButton:
            "ml-1 grid h-5 w-5 flex-none place-items-center rounded-[var(--radius-control)] text-faint-foreground transition-colors hover:bg-[var(--hover)] hover:text-foreground",
        },
      }}
    />
  );
}

export { Toaster, toast };
