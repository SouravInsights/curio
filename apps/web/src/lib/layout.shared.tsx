import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { Curio } from "@curio/ui/components/curio/mascot";

/** Shared options for the docs layout. One place, so the shell cannot drift. */
export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="flex items-center gap-2">
          <span className="text-green-600 dark:text-green-500">
            <Curio size={20} still />
          </span>
          <span>Curio</span>
        </span>
      ),
    },
    // The app owns the theme; the docs inherit it rather than switching it.
    themeSwitch: { enabled: false },
  };
}
