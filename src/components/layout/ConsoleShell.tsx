'use client';

// skylcn-ui's AppShell, as the admin panel uses it (core-frontend
// AuthenticatedChrome): the sidebar that collapses to an icon rail (Ctrl/⌘+B),
// the rounded content panel with the breadcrumb row, and on phones a sticky
// top bar with the sidebar in a drawer. The top bar's right end carries the
// sandbox badge, Yeni gönderim for whoever may compose a send (where
// SkyMail has Yeni posta) and the person's menu, as in every console; the
// sidebar has no account row.

import { AppShell, AppShellActions, Breadcrumbs, buttonVariants, cn } from '@skylab-kulubu/skylcn-ui';
import { SquarePen } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import type { ConsoleUser } from './ConsoleContext';
import { EnvironmentBadge, EnvironmentStrip } from './EnvironmentStrip';
import { RecordTitleProvider, useRecordTitleFor } from './RecordTitle';
import { PermissionGate } from './PermissionGate';
import { SessionApiProvider, SessionConsole, type RefreshRoles } from './SessionConsole';
import { SessionEndedDialog } from './SessionEndedDialog';
import { Sidebar } from './Sidebar';
import { UserMenu } from './UserMenu';
import { composeAction, seesOwnRequestsOnly, type Access } from '@/lib/access';
import { shellCrumbs } from '@/lib/chrome-breadcrumbs';
import { isSandbox } from '@/lib/environment';
import { accessOf } from '@/lib/roles';
import type { PublicConfig } from '@/lib/runtime-config';
import type { TeamAudience } from '@/lib/send-form/teams';
import { NO_SHELL, type Shell } from '@/lib/shell-apps';

type ConsoleShellProps = Readonly<{
  children: ReactNode;
  roles: readonly string[];
  user: ConsoleUser;
  config: PublicConfig;
  /** The refreshRoles server action, from the layout. */
  refreshRoles: RefreshRoles;
  /** A Leader without skynotify:access: their Teams (TeamSeatGate). */
  teamSeat?: readonly TeamAudience[] | null;
  /** core's app launcher and the person's photo (shell-apps.ts); NO_SHELL: the plain brand and initials. */
  shell?: Shell;
}>;

/** The breadcrumb row: a record's page ends the trail in the heading it shows (RecordTitle). */
function ShellCrumbs({ teamSeat, access: { can } }: { teamSeat: boolean; access: Access }) {
  const pathname = usePathname() || '/';
  const recordTitle = useRecordTitleFor(pathname);
  // The News send's own form: with a record, or to one who may not compose (who gets Kime's Haber otherwise; SendForm).
  const params = useSearchParams();
  const newsSend = params.get('source') === 'news' && (Boolean(params.get('slug')) || !can['approval.submit']);
  return <Breadcrumbs items={shellCrumbs(pathname, { teamSeat, ownRequests: seesOwnRequestsOnly(can), recordTitle, newsSend })} />;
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
      title={label}
      className={cn(buttonVariants({ variant: 'primary', size: iconOnly ? 'icon-sm' : 'sm' }), 'shrink-0')}
    >
      <SquarePen aria-hidden />
      {iconOnly ? null : <span className="max-lg:sr-only">{label}</span>}
    </Link>
  );
}

export function ConsoleShell({ children, roles, user, config, refreshRoles, teamSeat = null, shell = NO_SHELL }: ConsoleShellProps) {
  const sandbox = isSandbox(config.apiUrl);
  const access = accessOf(roles, { teamSeat: teamSeat !== null });
  const compose = composeAction(access);
  const account = <UserMenu name={user.name} email={user.email} accountUrl={config.accountUrl} pictureUrl={shell.pictureUrl} />;
  return (
    <SessionConsole roles={roles} user={user} config={config} teamSeat={teamSeat} refreshRoles={refreshRoles}>
      <SessionApiProvider baseUrl={config.apiUrl}>
        <RecordTitleProvider>
          <EnvironmentStrip sandbox={sandbox} />
          <AppShell
            // Keeps the collapsed choice people made before the move to skylcn-ui
            storageKey="skylab.mail.sidebar-collapsed"
            sidebar={<Sidebar apps={shell.apps} consoles={config.consoles} />}
            header={<ShellCrumbs teamSeat={teamSeat !== null} access={access} />}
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
            <PermissionGate>{children}</PermissionGate>
          </AppShell>
          <Suspense fallback={null}>
            <SessionEndedDialog />
          </Suspense>
        </RecordTitleProvider>
      </SessionApiProvider>
    </SessionConsole>
  );
}
