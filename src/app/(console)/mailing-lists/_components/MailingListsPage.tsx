'use client';

import Link from 'next/link';
import { Archive, MoreHorizontal, Pencil, Plus, RotateCcw } from 'lucide-react';
import {
  AppShellFill,
  Badge,
  Button,
  DataList,
  DataListFooter,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  FilterPills,
  IconButton,
  MenuItem,
  MenuLinkItem,
  Pagination,
  SearchInput,
  StateCard,
  type DataListColumn,
} from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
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

  const columns: readonly DataListColumn<ListRow>[] = [
    { id: 'name', width: 'minmax(0,1.6fr)', header: 'Liste', cell: (row) => <ListName row={row} /> },
    { id: 'source', width: 'minmax(0,1fr)', from: 'sm', header: 'Kaynak', cell: (row) => <ListSourceCell row={row} /> },
    {
      id: 'createdAt',
      width: '10rem',
      from: 'md',
      header: 'Oluşturuldu',
      cell: (row) =>
        row.createdAt ? (
          <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(row.createdAt)}</span>
        ) : (
          <span className="text-xs text-subtle-foreground">—</span>
        ),
    },
    ...(canWrite
      ? [
          {
            id: 'actions',
            width: '2.5rem',
            label: 'İşlemler',
            align: 'end' as const,
            interactive: true,
            cell: (row: ListRow) => (
              <ListRowMenu
                row={row}
                actions={listActions(row, roles)}
                onArchive={() => list.askArchive(row)}
                onRestore={() => list.restore(row)}
                restoring={list.isRestoring(row.id)}
              />
            ),
          },
        ]
      : []),
  ];

  const firstAction =
    canWrite && !view.q && view.lifecycle !== 'inactive' ? (
      <NavButton variant="primary" href={listHref.create}>
        <Plus aria-hidden />
        Yeni liste
      </NavButton>
    ) : undefined;

  // As in Forms, the list keeps to the screen: its rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-4">
      <PageHeader
        title={sectionLabel('/mailing-lists')}
        actions={
          canWrite ? (
            <NavButton variant="primary" size="sm" href={listHref.create}>
              <Plus aria-hidden />
              Yeni liste
            </NavButton>
          ) : null
        }
      />

      {list.notice ? <OutcomeNotice {...list.notice} /> : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <FilterPills
          aria-label="Gösterilen listeler"
          value={view.lifecycle}
          options={LIFECYCLE_FILTERS}
          onValueChange={(next) => list.show({ ...view, lifecycle: next, page: 1 })}
        />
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

      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Listeler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <DataList
            fill
            aria-label="Listeler"
            columns={columns}
            rows={state.status === 'success' ? state.data.rows : []}
            loading={state.status === 'loading'}
            getRowId={(row) => row.id}
            rowHref={(row) => (listActions(row, roles).open ? listHref.show(row.id) : undefined)}
            rowLabel={(row) => row.name}
            empty={{ title: view.q ? 'Bu aramaya uyan liste yok.' : EMPTY_TEXT[view.lifecycle], children: firstAction }}
          />
          <DataListFooter>
            <p className="text-xs text-subtle-foreground tabular-nums" aria-live="polite">
              {state.status === 'success' ? `${state.data.total} liste` : ''}
            </p>
            {(list.lastPage ?? 1) > 1 ? (
              <Pagination
                aria-label="Liste sayfaları"
                current={view.page}
                totalPages={list.lastPage ?? 1}
                onPageChange={(next) => list.show({ ...view, page: next })}
              />
            ) : null}
          </DataListFooter>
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

/** The name and the Arşivli tag; on a phone, where the Kaynak column is gone, where it comes from under it. */
function ListName({ row }: { row: ListRow }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-foreground">{row.name}</span>
        {row.archivedAt ? <Badge tone="neutral" size="xs">Arşivli</Badge> : null}
      </div>
      {row.archivedAt ? <p className="text-2xs text-subtle-foreground">Arşivlendi: {formatDateTime(row.archivedAt)}</p> : null}
      <p className="text-2xs truncate text-subtle-foreground sm:hidden">{sourceLine(row)}</p>
    </div>
  );
}

/** İç liste, or Kulüp grubu with the group's path under it. */
function ListSourceCell({ row }: { row: ListRow }) {
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="text-sm text-secondary-foreground">{row.external ? 'Kulüp grubu' : 'İç liste'}</span>
      {row.groupPath ? <span className="text-2xs truncate font-mono text-subtle-foreground">{row.groupPath}</span> : null}
    </span>
  );
}

function sourceLine(row: ListRow): string {
  return row.external ? ['Kulüp grubu', row.groupPath].filter(Boolean).join(' · ') : 'İç liste';
}

/** A writer's ⋯ on a row: Adı değiştir and Arşivle on an internal list, Geri al on an archived one; a club group offers nothing. */
function ListRowMenu({
  row,
  actions,
  onArchive,
  onRestore,
  restoring,
}: {
  row: ListRow;
  actions: ListActions;
  onArchive: () => void;
  onRestore: () => void;
  restoring: boolean;
}) {
  if (!actions.change && !actions.restore) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<IconButton icon={MoreHorizontal} label={`“${row.name}” listesinin işlemleri`} variant="ghost" size="icon-sm" tooltip={false} />}
      />
      <DropdownMenuContent align="end">
        {actions.change ? (
          <>
            <MenuLinkItem icon={Pencil} render={<Link href={listHref.edit(row.id)} />}>
              Adı değiştir
            </MenuLinkItem>
            <MenuItem icon={Archive} destructive onClick={onArchive}>
              Arşivle
            </MenuItem>
          </>
        ) : null}
        {actions.restore ? (
          <MenuItem icon={RotateCcw} disabled={restoring} onClick={onRestore}>
            {restoring ? 'Geri alınıyor…' : 'Geri al'}
          </MenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
