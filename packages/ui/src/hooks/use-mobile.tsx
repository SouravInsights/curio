import * as React from "react";

export const MOBILE_BREAKPOINT = 768;

/**
 * Whether this is a phone, right now.
 *
 * `useIsMobile` answers after mount, because the server has no viewport and a
 * client value on the first render would break hydration. Code that runs on the
 * client before React (the UI store's initial state) needs the answer already,
 * so this reads the viewport directly. One breakpoint, two readers.
 */
export function isPhone(): boolean {
  return typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT;
}

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    mql.addEventListener("change", onChange);
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return !!isMobile;
}
