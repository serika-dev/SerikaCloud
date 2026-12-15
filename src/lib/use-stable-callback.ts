import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";

/**
 * A function whose identity never changes but that always runs the latest `fn`. Lets
 * memoised children (canvas, slide sorter, toolbars) skip re-rendering when a parent
 * re-renders for something unrelated, such as a keystroke in a title field.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

/** Whether a media query matches, kept up to date. `fallback` is used on the server. */
export function useMediaQuery(query: string, fallback = true): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}
