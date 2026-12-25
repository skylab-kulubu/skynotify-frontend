'use client';

// Notify's own site around the screens: the Auth.js session, its roles kept
// current, and the HTTP client that takes the session's token. The panel's
// module has none of this (module/src/console.tsx).

import { getSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ConsoleContextProvider, type Console, type ConsoleUser } from '@/components/layout/ConsoleContext';
import { useLive } from '@/components/layout/use-live';
import { createApiClient } from '@/lib/api/client';
import { ApiProvider } from '@/lib/api/react';
import { sameRoles, type RoleSync } from '@/lib/auth/role-sync';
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
 * The session's roles, kept in step with it (useLive) from those the server
 * rendered with. A change also renders the server parts again
 * (router.refresh), e.g. the layout's "Erişimin yok" screen.
 */
export function useLiveRoles(
  rendered: readonly string[],
  refreshRoles: RefreshRoles,
): readonly [readonly string[], RoleSync] {
  const router = useRouter();
  return useLive({
    given: rendered,
    same: sameRoles,
    read: sessionRoles,
    refresh: refreshRoles,
    changed: () => router.refresh(),
  });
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
      // A dialog that can be closed says it (SessionEndedDialog.tsx)
      leavesByItself: false,
      formsUrl: config.consoles.find((item) => item.id === 'forms')?.href ?? null,
      pageAddress,
      // The site's own policy lets a preview's styles and pictures through (content-security-policy.ts)
      mailFrameUrl: null,
      renderSandboxUrl: '/render-sandbox/',
      setTabTitle,
    }),
    [roles, user, config, teamSeat, sync, isStillSignedIn],
  );
  return <ConsoleContextProvider value={value}>{children}</ConsoleContextProvider>;
}
