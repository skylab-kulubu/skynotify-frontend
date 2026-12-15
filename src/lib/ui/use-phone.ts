'use client';

import { useSyncExternalStore } from 'react';

/** Below Tailwind's sm (40rem): a phone, where a page header folds its buttons into ⋯. */
const PHONE = '(max-width: 39.99rem)';

/** Whether the window is a phone's width now; false on the server and in the first paint there. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}
