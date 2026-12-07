"use client";

import { Avatar } from "@blobbies/react";
import type { AvatarOptions } from "@blobbies/react";
import type { AvatarLook } from "@/data/api";

/**
 * The reader's face.
 *
 * Blobbies is a pure function of the name, so a handle gives a stable,
 * recognisable avatar for free: no upload, no object storage, no moderation of
 * images. The saved look is an override on top of the seeded one — a reader who
 * never opens the picker still has a face.
 *
 * `animate="all"` is the blink and the eye-follow; `respectReducedMotion` is on
 * by default, so a reader who asked for stillness gets it.
 */
export function ReaderAvatar({
  name,
  look,
  size = 40,
  className,
  animate = "all",
}: {
  /** The seed. A handle when there is one, else the display name. */
  name: string;
  look?: AvatarLook | null;
  size?: number;
  className?: string;
  animate?: "all" | "blink" | "follow" | false;
}) {
  return (
    <Avatar
      name={name}
      size={size}
      animate={animate}
      className={className}
      {...((look ?? {}) as AvatarOptions)}
    />
  );
}
