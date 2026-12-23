'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AppShellFill, Button, DataList, DataListFooter, FilterPills, Pagination, SearchInput, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { NavButton } from '@/components/common/NavButton';
import { sectionLabel } from '@/lib/access';
import { useApi } from '@/lib/api/react';
import { LIFECYCLE_FILTERS, MAX_LIST_SEARCH, type Lifecycle } from '@/lib/list-view';
import { fetchNotificationTypes, notificationTypeHref, type NotificationTypeSummary } from '@/lib/notification-types';
import { formatClubTime } from '@/lib/format';
import {
  TEMPLATE_PAGE_SIZE,
  archiveTemplate,
  fetchTemplatePage,
  isSystemArchiveRefusal,
  restoreTemplate,
  templateActions,
  templateHref,
  toTemplateRow,
  type TemplateRow,
} from '@/lib/templates';
import { useArchivableList, type ArchivableRecord } from '@/lib/ui/use-archivable-list';
import { useAddressSearch } from '@/lib/ui/use-address-search';
import { ArchiveTemplateDialog, archivedNotice } from './ArchiveTemplateDialog';
import { TemplateName, TemplateRowMenu, TemplateStatus } from './TemplateRowParts';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { loadFailureArt } from '@/components/common/load-failure';

const EMPTY_TEXT: Readonly<Record<Lifecycle, string>> = {
  current: 'Henüz şablon yok.',
  inactive: 'Arşivlenmiş şablon yok.',
  all: 'Hiç şablon yok.',
};

export function TemplatesPage() {
  const api = useApi();
  const { access: { can }, user } = useConsole();
  const canWrite = can['template.write'];
  const viewerSub = user.sub ?? null;
  const list = useArchivableList({
    index: templateHref.index,
    pageSize: TEMPLATE_PAGE_SIZE,
    load: fetchTemplatePage,
    restore: restoreTemplate,
    archivedNotice,
    canRestore: canWrite,
  });
  const { view, state } = list;
  const [typed, setTyped] = useAddressSearch(view.q ?? '', (q) => list.show({ ...view, q, page: 1 }));
  // The templates' Notification types, beside the list: a failure leaves the lines out, the list stands.
  const [types, setTypes] = useState<ReadonlyMap<string, NotificationTypeSummary>>(new Map());
  useEffect(() => {
    const controller = new AbortController();
    fetchNotificationTypes(api, controller.signal).then(setTypes, () => undefined);
    return () => controller.abort();
  }, [api]);
  const typeOf = (row: TemplateRow) => (row.key ? types.get(row.key) : undefined);
  const rows = state.status === 'success' ? state.data.templates.map((item) => toTemplateRow(item, viewerSub)) : [];

  async function archive(template: ArchivableRecord) {
    try {
      await archiveTemplate(api, template.id);
    } catch (error) {
      // It became a System template after the list loaded: show it as one.
      if (isSystemArchiveRefusal(error)) void state.reload();
      throw error;
    }
  }

  const columns: readonly DataListColumn<TemplateRow>[] = [
    {
      id: 'name',
      width: 'minmax(0,1.6fr)',
      header: 'Şablon',
      cell: (row) => <TemplateName row={row} notification={typeOf(row)} />,
    },
    {
      id: 'subject',
      width: 'minmax(0,1.4fr)',
      from: 'md',
      header: 'Konu',
      cell: (row) => (
        <span className="block truncate text-sm text-secondary-foreground" title={row.subject}>
          {row.subject}
        </span>
      ),
    },
    { id: 'status', width: '15rem', from: 'sm', header: 'Durum', interactive: true, cell: (row) => <TemplateStatus row={row} /> },
    {
      id: 'updatedAt',
      width: '9rem',
      from: 'lg',
      header: 'Güncellendi',
      cell: (row) => <span className="text-xs text-muted-foreground tabular-nums">{formatClubTime(row.updatedAt)}</span>,
    },
    {
      id: 'actions',
      width: '2.5rem',
      label: 'İşlemler',
      align: 'end',
      interactive: true,
      cell: (row) => {
        const actions = templateActions(row, can);
        return (
          <TemplateRowMenu
            row={row}
            notification={typeOf(row)}
            actions={actions}
            onArchive={() => list.askArchive(row)}
            onRestore={() => list.restore(row)}
            restoring={list.isRestoring(row.id)}
          />
        );
      },
    },
  ];

  const emptyTitle = view.q ? 'Bu aramaya uyan şablon yok.' : EMPTY_TEXT[view.lifecycle];
  // The first template, from an empty list: for whoever may write one.
  const firstAction = canWrite && !view.q && view.lifecycle !== 'inactive' ? (
    <NavButton variant="primary" href={templateHref.create}>
      <Plus aria-hidden />
      Yeni şablon
    </NavButton>
  ) : undefined;

  // As in Forms, the list keeps to the screen: its rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-4">
      <PageHeader
        title={sectionLabel('/templates')}
        actions={
          <div className="flex flex-wrap gap-2">
            <NavButton variant="outline" size="sm" href={notificationTypeHref.index}>
              Bildirim türleri
            </NavButton>
            {canWrite ? (
              <NavButton variant="primary" size="sm" href={templateHref.create}>
                <Plus aria-hidden />
                Yeni şablon
              </NavButton>
            ) : null}
          </div>
        }
      />

      {list.notice ? <OutcomeNotice {...list.notice} /> : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <FilterPills
          aria-label="Gösterilen şablonlar"
          value={view.lifecycle}
          options={LIFECYCLE_FILTERS}
          onValueChange={(next) => list.show({ ...view, lifecycle: next, page: 1 })}
        />
        <SearchInput
          value={typed}
          onValueChange={setTyped}
          maxLength={MAX_LIST_SEARCH}
          placeholder="Ad, anahtar ya da konu ara"
          aria-label="Şablon ara"
          autoComplete="off"
          className="w-full sm:w-64"
        />
      </div>

      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Şablonlar yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <DataList
            fill
            aria-label="Şablonlar"
            columns={columns}
            rows={rows}
            loading={state.status === 'loading'}
            getRowId={(row) => row.id}
            rowHref={(row) => templateActions(row, can).href ?? undefined}
            rowLabel={(row) => row.name}
            empty={{ title: emptyTitle, children: firstAction }}
          />
          <DataListFooter>
            {/* Present from the start, so a screen reader hears the count change with the filter. */}
            <p className="text-xs text-subtle-foreground tabular-nums" aria-live="polite">
              {state.status === 'success' ? `${state.data.total} şablon` : ''}
            </p>
            {(list.lastPage ?? 1) > 1 ? (
              <Pagination
                aria-label="Şablon sayfaları"
                current={view.page}
                totalPages={list.lastPage ?? 1}
                onPageChange={(next) => list.show({ ...view, page: next })}
              />
            ) : null}
          </DataListFooter>
        </>
      )}

      <ArchiveTemplateDialog
        template={list.archiveDialog.record}
        archive={archive}
        onClose={list.archiveDialog.onClose}
        onArchived={list.archiveDialog.onArchived}
      />
    </AppShellFill>
  );
}
