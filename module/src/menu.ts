import type { PanelModuleMenu } from '@skylab-kulubu/panel-modul';
import { sectionLabel } from '@/lib/access';
import { listHref } from '@/lib/mailing-lists';
import { fetchAccess } from './api';

export default {
  section: { id: 'notify', label: 'Notify' },
  async links(ctx) {
    const { can } = await fetchAccess(ctx);
    return can['list.read'] ? [{ path: listHref.index, label: sectionLabel('/mailing-lists'), icon: 'list', group: 'Yönetim' }] : [];
  },
} satisfies PanelModuleMenu;
