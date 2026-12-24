'use client';

// The sidebar of skylcn-ui's AppShell, laid out like the admin panel's
// (core-frontend AdminSidebar): the brand with the club console switcher and
// the sections. The signed-in person's menu sits at the top right
// (UserMenu, ConsoleShell), never at the foot of the sidebar.
// The menu is gated by permission (src/lib/access.ts): every section the viewer may
// open, the day's work on top, then a Yönetim section for templates, lists and
// blocked addresses, as Forms' sidebar has one. Yeni gönderim is not here: it
// is the top bar's button (ConsoleShell). An approver's Onaylar carries how
// many requests wait for them (ticket 20): one small request per page load,
// read again when the viewer changes a request.

import { usePathname } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { SidebarBrand, SidebarContent, SidebarFooter, SidebarItem, SidebarSection, useSidebar } from '@skylab-kulubu/skylcn-ui';
import { Ban, ChartColumn, ChevronRight, ClipboardCheck, FileText, Home, List, Send, UserSearch } from 'lucide-react';
import { DeveloperCredit } from '@/components/auth/DeveloperCredit';
import { useConsole } from '@/components/layout/ConsoleContext';
import { activeNavHref, navigationSections, visibleNavigation, type NavItem } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { clubConsoles as configuredConsoles } from '@/lib/club-consoles';
import { clubConsoles, launcherApps, SELF_APP, type ShellApp } from '@/lib/shell-apps';
import { APPROVAL_LIST_PATH, pendingCount } from '@/lib/mail-approvals/approvals';
import { onApprovalsChanged } from '@/lib/mail-approvals/changes';
import type { ConsoleLink } from '@/lib/runtime-config';

const NAV_ICON = {
  '/': Home,
  '/templates': FileText,
  '/mailing-lists': List,
  '/mail-tasks': Send,
  '/mail-approvals': ClipboardCheck,
  '/people': UserSearch,
  '/reports': ChartColumn,
  '/suppressions': Ban,
} as const;

/** How many requests wait for an approver; null for anyone else, or while it is not known. */
function usePendingApprovals(approver: boolean): number | null {
  const count = useApiLoad(
    (api, signal) => (approver ? pendingCount(api, signal) : Promise.resolve(null)),
    approver ? 'pending-approvals' : 'none',
  );
  const { reload } = count;
  useEffect(() => (approver ? onApprovalsChanged(() => void reload()) : undefined), [approver, reload]);
  return count.status === 'success' ? count.data : null;
}

/**
 * The count after Onaylar; screen readers hear "(n bekleyen)" with the
 * link's name. On the icon rail skylcn (0.2) keeps the label and the badge in
 * the link, faded out, and shows a dot: the name still carries the count.
 */
function PendingBadge({ count }: { count: number }) {
  return (
    <>
      <span aria-hidden>{count}</span>
      <span className="sr-only"> ({count} bekleyen)</span>
    </>
  );
}

/** Who built Notify, at the foot of the sidebar; the icon rail has no room for it. */
function SidebarCredit() {
  const { collapsed } = useSidebar();
  if (collapsed) return null;
  return (
    <p className="px-2">
      <DeveloperCredit />
    </p>
  );
}

/**
 * "SKY LAB / Notify" at the top: with the apps core says the person may open
 * (shell-apps.ts) the club's app launcher, ⌃⌄ and a row per app, Notify
 * ticked. With Notify alone, the plain brand. Without core's answer (none
 * yet, 401 until the token carries core's audience) the configured
 * consoles, as before.
 */
export function Sidebar({ apps = [], consoles: configured }: { apps?: readonly ShellApp[]; consoles: readonly ConsoleLink[] }) {
  const pathname = usePathname() || '/';
  const { access } = useConsole();
  const consoles = useMemo(
    () => (apps.length > 0 ? clubConsoles(launcherApps(apps)) : configuredConsoles(configured)),
    [apps, configured],
  );
  const items = visibleNavigation(access);
  const activeHref = activeNavHref(pathname, items);
  const pendingApprovals = usePendingApprovals(access.can['approval.decide']);
  const { main, admin } = navigationSections(items);

  const link = (item: NavItem) => {
    const waiting = item.href === APPROVAL_LIST_PATH && pendingApprovals ? pendingApprovals : 0;
    return (
      <SidebarItem
        key={item.href}
        href={item.href}
        label={item.label}
        icon={NAV_ICON[item.href as keyof typeof NAV_ICON] ?? ChevronRight}
        active={item.href === activeHref}
        badge={waiting > 0 ? <PendingBadge count={waiting} /> : undefined}
      />
    );
  };

  return (
    <>
      <SidebarBrand eyebrow="SKY LAB" name="Notify" href="/" consoles={consoles.length > 1 ? consoles : undefined} current={apps.length > 0 ? SELF_APP.id : 'mail'} />
      <SidebarContent>
        <SidebarSection>{main.map(link)}</SidebarSection>
        {admin.length > 0 ? <SidebarSection label="Yönetim">{admin.map(link)}</SidebarSection> : null}
      </SidebarContent>
      <SidebarFooter>
        <SidebarCredit />
      </SidebarFooter>
    </>
  );
}
