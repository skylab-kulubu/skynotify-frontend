'use client';

// Notify's own site around the screens: the Auth.js session, its roles kept
// current, and the HTTP client that takes the session's token. The panel's
// module has none of this (module/src/console.tsx).

import { getSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ConsoleContextProvider, type Console, type ConsoleUser } from '@/components/layout/ConsoleContext';
import { createApiClient } from '@/lib/api/client';
import { ApiProvider } from '@/lib/api/react';
import { checkWhileShown, createRoleSync, sameRoles, type RoleSync } from '@/lib/auth/role-sync';
import type { Permission } from '@/lib/access';
import { accessOf, rolesFor } from '@/lib/roles';
import type { PublicConfig } from '@/lib/runtime-config';
import type { TeamAudience } from '@/lib/send-form/teams';

/** The API with the session's token: one client per page load. */
export function SessionApiProvider({ baseUrl, children }: { baseUrl: string; children: ReactNode }) {
  // getSession() asks /api/auth/session, which is where Auth.js refreshes an
  // expiring token — so every request carries a live one.
  const [api] = useState(() => createApiClient({ baseUrl, getSession: () => getSession() }));
  return <ApiProvider api={api}>{children}</ApiProvider>;
}

/** The session's roles as /api/auth/session gives them; null without a usable session. */
async function sessionRoles(): Promise<readonly string[] | null> {
  const session = await getSession();
  return session && !session.error && Array.isArray(session.roles) ? session.roles : null;
}

/**
 * Refreshes the token now and answers with its roles: the refreshRoles server
 * action (src/lib/auth/actions.ts). The server layout hands it down, so this
 * client module never imports the server-only auth code.
 */
export type RefreshRoles = () => Promise<readonly string[] | null>;

/**
 * Keeps `rendered` (the roles the server rendered with) in step with the
 * session: checked when the tab is shown again, on every move to another
 * page and every few minutes while the tab stays shown (role-sync.ts). A change is shown at once and the server parts are
 * rendered again (router.refresh), e.g. the layout's "Erişimin yok" screen.
 */
export function useLiveRoles(
  rendered: readonly string[],
  refreshRoles: RefreshRoles,
): readonly [readonly string[], RoleSync] {
  const router = useRouter();
  const pathname = usePathname();
  const [roles, setRoles] = useState(rendered);
  const [renderedBefore, setRenderedBefore] = useState(rendered);
  // A new server render (router.refresh, a reload of the layout) brings the roles it read.
  if (!sameRoles(renderedBefore, rendered)) {
    setRenderedBefore(rendered);
    setRoles(rendered);
  }

  const current = useRef(roles);
  useEffect(() => {
    current.current = roles;
  }, [roles]);

  const [sync] = useState(() =>
    createRoleSync({
      current: () => current.current,
      read: sessionRoles,
      refresh: refreshRoles,
      apply: (next) => {
        current.current = next;
        setRoles(next);
        router.refresh();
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

  return [roles, sync] as const;
}

const missing = (permission: Permission | null) => `Bu sayfa için ${rolesFor(permission).join(' ya da ')} rolü gerekiyor.`;

const pageAddress = (path: string) => path;

const setTabTitle = (title: string) => {
  document.title = `${title} | SKY LAB Notify`;
};

/**
 * The signed-in person, what their roles let them do (kept current, see
 * useLiveRoles) and what the runtime config says of the other consoles.
 * `teamSeat`: the Teams of a Leader without skynotify:access, as the layout's
 * check read them; null for anyone else.
 */
export function SessionConsole({
  children,
  roles: rendered,
  user,
  config,
  teamSeat = null,
  refreshRoles,
}: Readonly<{
  roles: readonly string[];
  user: ConsoleUser;
  config: PublicConfig;
  teamSeat?: readonly TeamAudience[] | null;
  refreshRoles: RefreshRoles;
  children: ReactNode;
}>) {
  const [roles, sync] = useLiveRoles(rendered, refreshRoles);
  const { sub } = user;
  // The same function while the person is the same: the Forms handoff waits on it.
  const isStillSignedIn = useCallback(async () => {
    const session = await getSession();
    return !!session && !session.error && session.subject === sub;
  }, [sub]);
  const value = useMemo<Console>(
    () => ({
      user,
      access: accessOf(roles, { teamSeat: teamSeat !== null }),
      confirmAccess: sync.confirm,
      missing,
      isStillSignedIn,
      formsUrl: config.consoles.find((item) => item.id === 'forms')?.href ?? null,
      pageAddress,
      setTabTitle,
    }),
    [roles, user, config, teamSeat, sync, isStillSignedIn],
  );
  return <ConsoleContextProvider value={value}>{children}</ConsoleContextProvider>;
}
