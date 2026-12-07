"use client";

import { memo } from "react";
import { Streamdown } from "streamdown";
import { cn } from "@curio/ui/lib/utils";

/**
 * The agent's answer, rendered as it arrives.
 *
 * `react-markdown` re-parsed the whole answer on every token, which is fine for
 * a paragraph and visibly heavy for a long one. `streamdown` parses markdown by
 * block as it streams: finished blocks are kept, only the tail is re-parsed, and
 * an incomplete fence, table or bold run renders as text instead of being
 * swallowed until the closing mark arrives.
 *
 * `isAnimating` is what makes it read as writing: the block fade and a caret
 * run only while the answer is still coming, so a finished turn sits still.
 */
export const StreamingAnswer = memo(function StreamingAnswer({
  text,
  live = false,
  className,
}: {
  text: string;
  /** Still arriving. Turns on the caret and the block animation. */
  live?: boolean;
  className?: string;
}) {
  return (
    <Streamdown
      mode={live ? "streaming" : "static"}
      isAnimating={live}
      caret="block"
      className={cn("answer-prose prose prose-neutral max-w-none dark:prose-invert", className)}
    >
      {text}
    </Streamdown>
  );
});
