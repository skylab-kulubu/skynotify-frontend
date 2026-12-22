import type { PanelContext, PanelModuleLink, PanelModuleMenu } from '@skylab-kulubu/panel-modul';
import { composeAction, visibleNavigation } from '@/lib/access';
import { APPROVAL_LIST_PATH, pendingCount } from '@/lib/mail-approvals/approvals';
import { fetchAccess, panelApi } from './api';

/** The sections whose pages the module has (pages.tsx). Not read from there: the menu must not bring the pages with it. */
const DRAWN: ReadonlySet<string> = new Set(['/', '/mail-tasks', '/mail-approvals', '/people', '/mailing-lists', '/suppressions']);

/** The panel's names for the icons SkyNotify's own menu has (src/components/layout/Sidebar.tsx). */
const ICON: Readonly<Record<string, string>> = {
  '/': 'house',
  '/mail-tasks': 'send',
  '/mail-approvals': 'clipboard-check',
  '/people': 'user-search',
  '/templates': 'file-text',
  '/mailing-lists': 'list',
  '/suppressions': 'ban',
};

/** How many requests wait for this approver; none when it cannot be read, as on SkyNotify's own site: the link still leads there. */
async function pending(ctx: PanelContext): Promise<number | undefined> {
  const count = await pendingCount(panelApi(ctx.bff)).catch(() => null);
  return count || undefined;
}

export default {
  section: { id: 'notify', label: 'Notify' },
  async links(ctx) {
    const { access } = await fetchAccess(ctx.bff);
    const items = visibleNavigation(access).filter(({ href }) => DRAWN.has(href));
    const badge = access.can['approval.decide'] && items.some(({ href }) => href === APPROVAL_LIST_PATH) ? await pending(ctx) : undefined;
    const sections = items.map(
      ({ href, label, admin }): PanelModuleLink => ({
        path: href,
        label,
        icon: ICON[href],
        ...(admin ? { group: 'Yönetim' } : {}),
        ...(href === APPROVAL_LIST_PATH && badge ? { badge } : {}),
      }),
    );
    // On SkyNotify's own site the top bar's button; the top bar here is the panel's
    const compose = composeAction(access);
    return compose ? [{ path: compose.href, label: compose.label, icon: 'mail' }, ...sections] : sections;
  },
} satisfies PanelModuleMenu;
