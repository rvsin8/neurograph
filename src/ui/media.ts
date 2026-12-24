import { useSyncExternalStore } from 'react';

/** Phones, upright or sideways: panels become sheets. Matches the style sheet. */
export const COMPACT = '(max-width: 899px), (max-height: 520px)';
/** The visitor asked for less motion */
export const STILL = '(prefers-reduced-motion: reduce)';
/** Room for the scene and one side panel, not two */
export const NARROW = '(max-width: 1179px)';

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = matchMedia(query);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
