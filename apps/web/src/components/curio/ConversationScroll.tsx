"use client";

import type { ReactNode } from "react";
import { ArrowDown } from "@phosphor-icons/react";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";
import { cn } from "@curio/ui/lib/utils";

/**
 * A scrolling transcript that follows its own tail.
 *
 * A streaming answer grows the row as it arrives, and the row around it changes
 * too: the waiting line disappears, sources appear. `use-stick-to-bottom` keeps
 * the newest line in view through both without fighting a reader who has
 * scrolled up — it stops following the moment they do, and the button brings
 * them back.
 */
export function ConversationScroll({
  children,
  className,
  contentClassName,
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <StickToBottom
      className={cn("relative min-h-0 flex-1", className)}
      initial="smooth"
      resize="smooth"
      role="log"
    >
      <StickToBottom.Content className={cn("flex flex-col", contentClassName)}>
        {children}
      </StickToBottom.Content>
      <ScrollToBottom />
    </StickToBottom>
  );
}

/** Shown only once the reader has scrolled away from the tail. */
function ScrollToBottom() {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();
  if (isAtBottom) return null;
  return (
    <button
      type="button"
      onClick={() => void scrollToBottom()}
      aria-label="Scroll to the latest"
      className="absolute bottom-3 left-1/2 z-10 grid h-8 w-8 -translate-x-1/2 place-items-center rounded-full border border-border bg-popover text-muted-foreground shadow-tip transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      <ArrowDown className="h-4 w-4" />
    </button>
  );
}
