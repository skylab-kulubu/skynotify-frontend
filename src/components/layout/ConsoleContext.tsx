'use client';

// What a screen knows of where it runs. The same screens are drawn in two
// places: Notify's own site, whose session gives this (SessionConsole), and
// the club's admin panel, which loads them as a module (module/). A screen
// asks here and never which of the two it is in; it imports nothing of the
// session (next-auth, a Server Action), which the panel's build cannot carry.

import { createContext, useContext, type ReactNode } from 'react';
import type { Access, Permission } from '@/lib/access';

export type ConsoleUser = Readonly<{
  name?: string | null;
  email?: string | null;
  /** The Keycloak subject; the API records it as the author of what this person writes. */
  sub?: string | null;
}>;

export type Console = Readonly<{
  user: ConsoleUser;
  /** What `user` may do here. */
  access: Access;
  /** Reads `access` again now, for what was granted since; PermissionGate asks before it says no. */
  confirmAccess: () => Promise<unknown>;
  /** What a page that takes `permission` tells one who does not have it, before where to ask for it; null where roles have no names to say. */
  missing: (permission: Permission | null) => string | null;
  /** Whether the session is still `user`'s, read now; rejects when it cannot be read. */
  isStillSignedIn: () => Promise<boolean>;
  /** Forms in this environment, for the links to a form's answers and the Forms handoff's origin; null draws no link. */
  formsUrl: string | null;
  /** Whether the page goes to the sign-in by itself once the session ends; what a form holds is asked for then (useAskBeforeLosing). */
  leavesByItself: boolean;
  /** A page's address as the browser's bar has it, for `window.location` and `window.history`; a link and the router take the path itself. */
  pageAddress: (path: string) => string;
  /** The page a mail's preview is shown in, where the page's own content policy would spoil it; null draws the preview in place (srcdoc). */
  mailFrameUrl: string | null;
  /** The folder of what a template is rendered with and its sample values (scripts/build-editor-assets.ts), with its slash. */
  renderSandboxUrl: string;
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

/** Whether the signed-in person has `permission`. */
export function useCan(permission: Permission): boolean {
  return useConsole().access.can[permission];
}
