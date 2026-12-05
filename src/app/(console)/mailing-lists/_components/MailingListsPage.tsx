'use client';

import Link from 'next/link';
import { Plus } from 'lucide-react';
import { AppShellFill, Badge, Button, DataListFooter, FilterPills, Pagination, SearchInput, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { ROW_ACTION_CLASS, RowActions } from '@/components/tables/RowActions';
import { NavButton } from '@/components/common/NavButton';
import { ROLE, hasRole, sectionLabel } from '@/lib/access';
import { formatDateTime } from '@/lib/format';
import { LIFECYCLE_FILTERS, MAX_LIST_SEARCH, type Lifecycle } from '@/lib/list-view';
import { useAddressSearch } from '@/lib/ui/use-address-search';
import {
  LIST_PAGE_SIZE,
  fetchListPage,
  listActions,
  listHref,
  listSource,
  restoreList,
  type ListActions,
  type ListRow,
} from '@/lib/mailing-lists';
import { useArchivableList } from '@/lib/ui/use-archivable-list';
import { ArchiveListDialog, archivedNotice } from './ArchiveListDialog';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { loadFailureArt } from '@/components/common/load-failure';

const EMPTY_TEXT: Record<Lifecycle, string> = {
  current: 'Henüz liste yok.',
  inactive: 'Arşivlenmiş liste yok.',
  all: 'Hiç liste yok.',
};

export function MailingListsPage() {
  const { roles } = useConsole();
  const canWrite = hasRole(roles, ROLE.listsWrite);
  const list = useArchivableList({
    index: listHref.index,
    pageSize: LIST_PAGE_SIZE,
    load: fetchListPage,
    restore: restoreList,
    archivedNotice,
    canRestore: canWrite,
  });
  const { view, state } = list;
  const [typed, setTyped] = useAddressSearch(view.q ?? '', (q) => list.show({ ...view, q, page: 1 }));

  const columns = [
    {
      key: 'name',
      header: 'Liste',
      render: (_: unknown, row: ListRow) => <ListName row={row} actions={listActions(row, roles)} />,
    },
    { key: 'external', header: 'Kaynak', render: (_: unknown, row: ListRow) => listSource(row) },
    {
      key: 'createdAt',
      header: 'Oluşturuldu',
      render: (value: string | null) =>
        value ? formatDateTime(value) : <span className="text-subtle-foreground">—</span>,
    },
    ...(canWrite
      ? [
          {
            key: 'actions',
            header: '',
            render: (_: unknown, row: ListRow) => {
              const actions = listActions(row, roles);
              return (
                <RowActions
                  target={`“${row.name}” listesini`}
                  onArchive={actions.change ? () => list.askArchive(row) : undefined}
                  onRestore={actions.restore ? () => list.restore(row) : undefined}
                  restoring={list.isRestoring(row.id)}
                >
                  {actions.change ? (
                    <Link
                      href={listHref.edit(row.id)}
                      className={`${ROW_ACTION_CLASS} hover:text-skylab-300 text-muted-foreground`}
                      aria-label={`“${row.name}” listesini düzenle`}
                    >
                      Düzenle
                    </Link>
                  ) : null}
                </RowActions>
              );
            },
          },
        ]
      : []),
  ];

  // As in Forms, the list keeps to the screen: its rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-5">
      <PageHeader
        title={sectionLabel('/mailing-lists')}
        actions={canWrite ? <NavButton variant="primary" href={listHref.create}><Plus aria-hidden />Yeni liste</NavButton> : null}
      />

      {list.notice ? <OutcomeNotice {...list.notice} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterPills
          aria-label="Gösterilen listeler"
          value={view.lifecycle}
          options={LIFECYCLE_FILTERS}
          onValueChange={(next) => list.show({ ...view, lifecycle: next, page: 1 })}
        />
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          {state.status === 'success' ? (
            <p className="text-xs text-subtle-foreground tabular-nums">{state.data.total} liste</p>
          ) : null}
          <SearchInput
            value={typed}
            onValueChange={setTyped}
            maxLength={MAX_LIST_SEARCH}
            placeholder="Liste ya da grup ara"
            aria-label="Liste ara"
            autoComplete="off"
            className="w-full sm:w-64"
          />
        </div>
      </div>

      {state.status === 'loading' ? (
        <StateCard loading title="Listeler yükleniyor" />
      ) : state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Listeler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <DataTable fill label="Listeler" data={state.data.rows} columns={columns} emptyText={view.q ? 'Bu aramaya uyan liste yok.' : EMPTY_TEXT[view.lifecycle]} />
          {(list.lastPage ?? 1) > 1 ? (
            <DataListFooter className="justify-end">
              <Pagination
                aria-label="Liste sayfaları"
                current={view.page}
                totalPages={list.lastPage ?? 1}
                onPageChange={(next) => list.show({ ...view, page: next })}
              />
            </DataListFooter>
          ) : null}
        </>
      )}

      <ArchiveListDialog
        list={list.archiveDialog.record}
        onClose={list.archiveDialog.onClose}
        onArchived={list.archiveDialog.onArchived}
      />
    </AppShellFill>
  );
}

/**
 * The name, the Arşivli tag beside it, and under it the archive time. Where
 * the list comes from has its own column; a club group's path is on its page.
 */
function ListName({ row, actions }: { row: ListRow; actions: ListActions }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        {actions.open ? (
          <Link
            href={listHref.show(row.id)}
            className="hover:text-skylab-300 font-medium text-foreground hover:underline"
          >
            {row.name}
          </Link>
        ) : (
          <span className="font-medium text-secondary-foreground">{row.name}</span>
        )}
        {row.archivedAt ? <Badge tone="neutral" size="xs">Arşivli</Badge> : null}
      </div>
      {row.archivedAt ? (
        <p className="mt-0.5 text-xs text-subtle-foreground">Arşivlendi: {formatDateTime(row.archivedAt)}</p>
      ) : null}
    </div>
  );
}
