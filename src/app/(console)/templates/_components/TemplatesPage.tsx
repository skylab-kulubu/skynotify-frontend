'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { ArchiveDialog } from '@/components/common/ArchiveDialog';
import { AppShellFill, Button, DataListFooter, FilterPills, Pagination, SearchInput, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { ResponsiveTable } from '@/components/tables/ResponsiveTable';
import { RowActions } from '@/components/tables/RowActions';
import { NavButton } from '@/components/common/NavButton';
import { ROLE, hasRole, sectionLabel } from '@/lib/access';
import { useApi } from '@/lib/api/react';
import { LIFECYCLE_FILTERS, MAX_LIST_SEARCH, type Lifecycle } from '@/lib/list-view';
import type { NoticeData } from '@/lib/notice';
import { fetchNotificationTypes, type NotificationTypeSummary } from '@/lib/notification-types';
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
  type TemplateActions,
  type TemplateRow,
} from '@/lib/templates';
import { useArchivableList, type ArchivableRecord } from '@/lib/ui/use-archivable-list';
import { useAddressSearch } from '@/lib/ui/use-address-search';
import { SystemNote, TemplateName, TemplateStatus } from './TemplateRowParts';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { loadFailureArt } from '@/components/common/load-failure';

const EMPTY_TEXT: Readonly<Record<Lifecycle, string>> = {
  current: 'Henüz şablon yok.',
  inactive: 'Arşivlenmiş şablon yok.',
  all: 'Hiç şablon yok.',
};

/** What the page says after an archive: the template is kept, and can come back. */
function archivedNotice(template: ArchivableRecord): NoticeData {
  return {
    tone: 'success',
    text: `“${template.name}” arşivlendi. Sürümleri ve geçmiş gönderimleri korunuyor.`,
    restore: { id: template.id, name: template.name },
  };
}

export function TemplatesPage() {
  const api = useApi();
  const { roles, user } = useConsole();
  const canWrite = hasRole(roles, ROLE.templatesWrite);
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

  const rowActions = (row: TemplateRow) => {
    const actions = templateActions(row, roles);
    // Said only where Arşivle would be: a reader is offered nothing either way.
    if (actions.systemNote) return canWrite ? <SystemNote /> : null;
    return (
      <RowActions
        target={`“${row.name}” şablonunu`}
        onArchive={actions.archive ? () => list.askArchive(row) : undefined}
        onRestore={actions.restore ? () => list.restore(row) : undefined}
        restoring={list.isRestoring(row.id)}
      />
    );
  };

  const columns = [
    {
      key: 'name',
      header: 'Şablon',
      render: (_: unknown, row: TemplateRow) => (
        <div className="max-w-[20rem] min-w-[14rem]">
          <TemplateName row={row} actions={templateActions(row, roles)} notification={typeOf(row)} />
        </div>
      ),
    },
    {
      key: 'subject',
      header: 'Konu',
      render: (value: string) => (
        <span className="block max-w-[15rem] truncate text-secondary-foreground" title={value}>
          {value}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Durum',
      render: (_: unknown, row: TemplateRow) => <TemplateStatus row={row} />,
    },
    {
      key: 'updatedAt',
      header: 'Güncellendi',
      render: (value: string) => <span className="text-xs whitespace-nowrap text-secondary-foreground">{formatClubTime(value)}</span>,
    },
    ...(canWrite ? [{ key: 'actions', header: '', render: (_: unknown, row: TemplateRow) => rowActions(row) }] : []),
  ];

  // As in Forms, the list keeps to the screen: its rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-5">
      <PageHeader
        title={sectionLabel('/templates')}
        actions={canWrite ? <NavButton variant="primary" href={templateHref.create}><Plus aria-hidden />Yeni şablon</NavButton> : null}
      />

      {list.notice ? <OutcomeNotice {...list.notice} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterPills
          aria-label="Gösterilen şablonlar"
          value={view.lifecycle}
          options={LIFECYCLE_FILTERS}
          onValueChange={(next) => list.show({ ...view, lifecycle: next, page: 1 })}
        />
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          {/* Present from the start, so a screen reader hears the count change with the filter. */}
          <p className="text-xs text-subtle-foreground tabular-nums" aria-live="polite">
            {state.status === 'success' ? `${state.data.total} şablon` : ''}
          </p>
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
      </div>

      {state.status === 'loading' ? (
        <StateCard loading title="Şablonlar yükleniyor" />
      ) : state.status === 'error' ? (
        <StateCard
          {...loadFailureArt(state.error)}
          tone="danger"
          title="Şablonlar yüklenemedi"
          description={state.error.message}
        >
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <ResponsiveTable
            fill
            label="Şablonlar"
            rows={rows}
            columns={columns}
            emptyText={view.q ? 'Bu aramaya uyan şablon yok.' : EMPTY_TEXT[view.lifecycle]}
            renderItem={(row) => (
              <TemplateItem row={row} actions={templateActions(row, roles)} notification={typeOf(row)}>
                {rowActions(row)}
              </TemplateItem>
            )}
          />
          {(list.lastPage ?? 1) > 1 ? (
            <DataListFooter className="justify-end">
              <Pagination
                aria-label="Şablon sayfaları"
                current={view.page}
                totalPages={list.lastPage ?? 1}
                onPageChange={(next) => list.show({ ...view, page: next })}
              />
            </DataListFooter>
          ) : null}
        </>
      )}

      <ArchiveDialog
        {...list.archiveDialog}
        title="Şablonu arşivle"
        archive={archive}
        isFinalRefusal={isSystemArchiveRefusal}
      >
        {(template) => (
          <p className="leading-relaxed">
            <strong className="font-medium text-foreground">“{template.name}”</strong> arşivlenecek ve onunla gönderim
            yapılamayacak. Sürümleri ve geçmiş gönderimleri silinmez; Arşivli süzgecinden geri alabilirsin.
          </p>
        )}
      </ArchiveDialog>
    </AppShellFill>
  );
}

/** One template as a phone shows it: the table's columns, stacked, then its actions. */
function TemplateItem({
  row,
  actions,
  notification,
  children,
}: {
  row: TemplateRow;
  actions: TemplateActions;
  notification?: NotificationTypeSummary;
  children: ReactNode;
}) {
  return (
    <li className="space-y-2 px-3.5 py-3 text-sm">
      <TemplateName row={row} actions={actions} notification={notification} />
      <p className="text-xs break-words text-secondary-foreground">
        <span className="text-subtle-foreground">Konu: </span>
        {row.subject}
      </p>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 text-xs">
        <TemplateStatus row={row} />
        <span className="text-subtle-foreground">
          Güncellendi: <span className="text-secondary-foreground">{formatClubTime(row.updatedAt)}</span>
        </span>
      </div>
      {children}
    </li>
  );
}
