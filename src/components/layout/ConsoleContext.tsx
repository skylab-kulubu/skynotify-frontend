'use client';

// What a screen knows of where it runs. The same screens are drawn in two
// places: Notify's own site, whose session gives this (SessionConsole), and
// the club's admin panel, which loads them as a module (module/). A screen
// asks here and never which of the two it is in; it imports nothing of the
// session (next-auth, a Server Action), which the panel's build cannot carry.

import { createContext, useContext, type ReactNode } from 'react';
import { hasRole, type Role } from '@/lib/access';
import type { TeamAudience } from '@/lib/send-form/teams';

export type ConsoleUser = Readonly<{
  name?: string | null;
  email?: string | null;
  /** The Keycloak subject; the API records it as the author of what this person writes. */
  sub?: string | null;
}>;

export type Console = Readonly<{
  roles: readonly string[];
  user: ConsoleUser;
  /**
   * A Leader without skynotify:access (ekip-postasi 06): the Teams they lead,
   * as the layout's check read them. Null for anyone with access. They get
   * the team seat: their Teams, a free announcement and their own requests.
   */
  teamSeat: readonly TeamAudience[] | null;
  /**
   * Refreshes the token now and resolves to the roles held afterwards; at most
   * once a minute (role-sync.ts). RoleGate asks before it says no.
   */
  confirmRoles: () => Promise<readonly string[]>;
  /** Whether the session is still `user`'s, read now; rejects when it cannot be read. */
  isStillSignedIn: () => Promise<boolean>;
  /** Forms in this environment, for the links to a form's answers and the Forms handoff's origin; null draws no link. */
  formsUrl: string | null;
  /** A page's address as the browser's bar has it, for `window.location` and `window.history`; a link and the router take the path itself. */
  pageAddress: (path: string) => string;
  /** Names the browser tab for a viewer who calls the page otherwise than its address does. */
  setTabTitle: (title: string) => void;
}>;

const ConsoleContext = createContext<Console | null>(null);

export function ConsoleContextProvider({ value, children }: { value: Console; children: ReactNode }) {
  return <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>;
}

export function useConsole(): Console {
  const value = useContext(ConsoleContext);
  if (!value) throw new Error('useConsole must be used inside a ConsoleContextProvider');
  return value;
}

/** Whether the signed-in person holds `role` (and `skynotify:access`). */
export function useCan(role: Role): boolean {
  return hasRole(useConsole().roles, role);
}
