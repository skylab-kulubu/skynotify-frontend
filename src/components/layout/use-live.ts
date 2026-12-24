import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { checkWhileShown, createRoleSync, type RoleSync, type RoleSyncOptions } from '@/lib/auth/role-sync';

/**
 * Keeps what the person may do current while the page is open (role-sync.ts):
 * `given` is what the page started with, checked when the tab is shown again,
 * on every move to another page and every few minutes while the tab stays
 * shown. A change is shown at once, and `changed` is told. The functions are
 * those of the first render. Notify's own site keeps the session's roles this
 * way, the admin panel's module the permissions SkyNotify answers with.
 */
export function useLive<T>({
  given,
  changed,
  same,
  ...options
}: Pick<RoleSyncOptions<T>, 'read' | 'refresh' | 'same' | 'readAt'> & {
  given: T;
  changed: () => void;
}): readonly [T, RoleSync<T>] {
  const pathname = usePathname();
  const [live, setLive] = useState(given);
  const [givenBefore, setGivenBefore] = useState(given);
  // A new one from outside (on the site a server render: router.refresh, a reload of the layout) counts from then on.
  if (!same(givenBefore, given)) {
    setGivenBefore(given);
    setLive(given);
  }

  const current = useRef(live);
  useEffect(() => {
    current.current = live;
  }, [live]);

  const [sync] = useState(() =>
    createRoleSync<T>({
      ...options,
      same,
      current: () => current.current,
      apply: (next) => {
        current.current = next;
        setLive(next);
        changed();
      },
    }),
  );

  useEffect(() => {
    void sync.check();
  }, [sync, pathname]);

  useEffect(() => {
    const isShown = () => document.visibilityState !== 'hidden';
    const shown = () => {
      if (isShown()) void sync.check();
    };
    window.addEventListener('focus', shown);
    document.addEventListener('visibilitychange', shown);
    const stop = checkWhileShown(() => void sync.check(), isShown);
    return () => {
      stop();
      window.removeEventListener('focus', shown);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [sync]);

  return [live, sync] as const;
}
