'use client';

// skylcn-ui's AppShell, as the admin panel uses it (core-frontend
// AuthenticatedChrome): the sidebar that collapses to an icon rail (Ctrl/⌘+B),
// the rounded content panel with the breadcrumb row, and on phones a sticky
// top bar with the sidebar in a drawer. The top bar's right end carries the
// sandbox badge, Yeni gönderim for whoever may compose a send (where SkyMail
// has Yeni posta; hub spec skynotify-frontend-rewrite §6) and the person's
// menu, as in every console; the sidebar has no account row.

import { AppShell, AppShellActions, Breadcrumbs, buttonVariants, cn } from '@skylab-kulubu/skylcn-ui';
import { SquarePen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { ConsoleProvider, type ConsoleUser, type RefreshRoles } from './ConsoleContext';
import { EnvironmentBadge, EnvironmentStrip } from './EnvironmentStrip';
import { RecordTitleProvider, useRecordTitleFor } from './RecordTitle';
import { RoleGate } from './RoleGate';
import { SessionEndedDialog } from './SessionEndedDialog';
import { Sidebar } from './Sidebar';
import { UserMenu } from './UserMenu';
import { composeAction, seesOwnRequestsOnly } from '@/lib/access';
import { ApiProvider } from '@/lib/api/react';
import { shellCrumbs } from '@/lib/chrome-breadcrumbs';
import { isSandbox } from '@/lib/environment';
import type { PublicConfig } from '@/lib/runtime-config';
import type { TeamAudience } from '@/lib/send-form/teams';

type ConsoleShellProps = Readonly<{
  children: ReactNode;
  roles: readonly string[];
  user: ConsoleUser;
  config: PublicConfig;
  /** The refreshRoles server action, from the layout. */
  refreshRoles: RefreshRoles;
  /** A Leader without skynotify:access: their Teams (TeamSeatGate). */
  teamSeat?: readonly TeamAudience[] | null;
}>;

/** The breadcrumb row: a record's page ends the trail in the heading it shows (RecordTitle). */
function ShellCrumbs({ teamSeat, roles }: { teamSeat: boolean; roles: readonly string[] }) {
  const pathname = usePathname() || '/';
  const recordTitle = useRecordTitleFor(pathname);
  return <Breadcrumbs items={shellCrumbs(pathname, { teamSeat, ownRequests: seesOwnRequestsOnly(roles), recordTitle })} />;
}

/**
 * The top bar's way to the send form (access.ts composeAction): Yeni gönderim,
 * or Ekibime gönder for the team seat. On a phone the icon alone, named; up
 * to lg its words are for screen readers only, so the button leaves the
 * breadcrumbs their room (at 768 px it ran over them).
 */
function ComposeLink({ href, label, iconOnly = false }: { href: string; label: string; iconOnly?: boolean }) {
  return (
    <Link
      href={href}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      className={cn(buttonVariants({ variant: 'primary', size: iconOnly ? 'icon-sm' : 'sm' }), 'shrink-0')}
    >
      <SquarePen aria-hidden />
      {iconOnly ? null : <span className="max-lg:sr-only">{label}</span>}
    </Link>
  );
}

export function ConsoleShell({ children, roles, user, config, refreshRoles, teamSeat = null }: ConsoleShellProps) {
  const sandbox = isSandbox(config.apiUrl);
  const compose = composeAction(roles, { teamSeat: teamSeat !== null });
  const account = <UserMenu name={user.name} email={user.email} accountUrl={config.accountUrl} />;
  return (
    <ConsoleProvider roles={roles} user={user} config={config} teamSeat={teamSeat} refreshRoles={refreshRoles}>
      <ApiProvider baseUrl={config.apiUrl}>
        <RecordTitleProvider>
          <EnvironmentStrip sandbox={sandbox} />
          <AppShell
            // Keeps the collapsed choice people made before the move to skylcn-ui
            storageKey="skylab.mail.sidebar-collapsed"
            sidebar={<Sidebar />}
            header={<ShellCrumbs teamSeat={teamSeat !== null} roles={roles} />}
          >
            <AppShellActions
              phone={
                <>
                  <EnvironmentBadge sandbox={sandbox} />
                  {compose ? <ComposeLink {...compose} iconOnly /> : null}
                  {account}
                </>
              }
            >
              <EnvironmentBadge sandbox={sandbox} />
              {compose ? <ComposeLink {...compose} /> : null}
              {account}
            </AppShellActions>
            <RoleGate>{children}</RoleGate>
          </AppShell>
          <Suspense fallback={null}>
            <SessionEndedDialog />
          </Suspense>
        </RecordTitleProvider>
      </ApiProvider>
    </ConsoleProvider>
  );
}
