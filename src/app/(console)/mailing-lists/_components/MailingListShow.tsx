'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AlertTriangle, Archive, Lock, MoreHorizontal, Pencil, RotateCcw, Send, UserPlus } from 'lucide-react';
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
  Notice,
  Pagination,
  SearchInput,
  StateCard,
  type DataListColumn,
} from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { PanelDialog } from '@/components/common/PanelDialog';
import { DangerActions } from '@/components/common/PanelDialog';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { pageCount } from '@/lib/list-view';
import { useLastPage } from '@/lib/ui/use-last-page';
import {
  GROUP_READ_ONLY_REASON,
  RECIPIENT_PAGE_SIZE,
  fetchList,
  fetchRecipientPage,
  listActions,
  listHref,
  removeRecipient,
  restoreList,
  toListRow,
  type MailingList,
  type Recipient,
  listSource,
} from '@/lib/mailing-lists';
import { AddRecipientModal } from './AddRecipientModal';
import { ArchiveListDialog, archivedNotice } from './ArchiveListDialog';
import { flashNotice, useFlashNotice, type NoticeData } from '@/lib/notice';
import { formatDateTime } from '@/lib/format';
import { composeHref } from '@/lib/sends';
import { ListLoadFailure } from './ListLoadFailure';
import { ListSends } from './ListSends';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { NavButton } from '@/components/common/NavButton';
import { usePhone } from '@/lib/ui/use-phone';

/**
 * One list: what it is, who is on it, and — for an internal list — changing
 * both. An archived list opens too, read as it was (`lifecycle=all`): no
 * send, no change, and Geri al for whoever may write lists.
 */
export function MailingListShow({ id }: { id: string }) {
  const state = useApiLoad((api, signal) => fetchList(api, id, signal, { archived: true }), id);

  if (state.status === 'loading') return <StateCard loading title="Liste yükleniyor" />;
  if (state.status === 'error') return <ListLoadFailure error={state.error} onRetry={() => void state.reload()} />;
  return <ListDetail key={state.data.archived_at ?? 'current'} list={state.data} onRestored={() => void state.reload()} />;
}

/** The list's parts: its recipients, and with `?tab=gonderimler` the sends that went to it. */
const PARTS = [
  { value: 'recipients', label: 'Alıcılar' },
  { value: 'sends', label: 'Gönderimler' },
] as const;
type ListPart = (typeof PARTS)[number]['value'];

/** Says the list is archived: no send to it, nothing on it changes until it is restored. */
function ArchivedListNotice({ list }: { list: MailingList }) {
  return (
    <Notice tone="warning" icon={Archive} title={`Bu liste arşivlendi${list.archived_at ? ` · ${formatDateTime(list.archived_at)}` : ''}`}>
      Ona gönderilemez; geri alınana kadar değiştirilemez.
    </Notice>
  );
}

/** A writer brings an archived list back. */
function RestoreListButton({ list, onRestored }: { list: MailingList; onRestored: () => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function restore() {
    setBusy(true);
    setError(null);
    try {
      await restoreList(api, list.id);
      flashNotice(listHref.show(list.id), { tone: 'success', text: `“${list.name}” geri alındı; yeniden aktif.` });
      onRestored();
    } catch (reason) {
      setError(`Geri alınamadı. ${apiErrorMessage(reason)}`);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="primary" size="sm" onClick={() => void restore()} disabled={busy}>
        <RotateCcw className="h-4 w-4" aria-hidden />
        {busy ? 'Geri alınıyor…' : 'Geri al'}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ListDetail({ list, onRestored }: { list: MailingList; onRestored: () => void }) {
  const router = useRouter();
  const { can } = useConsole().access;
  const row = toListRow(list);
  const actions = listActions(row, can);

  const [notice, setNotice] = useFlashNotice(listHref.show(list.id));
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const phone = usePhone();

  // Who reads no sends has the recipients alone, and nothing to choose.
  const tab = useSearchParams().get('tab');
  const part: ListPart = can['send.read'] && tab === 'gonderimler' ? 'sends' : 'recipients';
  const showPart = (next: ListPart) => router.push(`${listHref.show(list.id)}${next === 'sends' ? '?tab=gonderimler' : ''}`, { scroll: false });
  // The window opens over the recipients.
  const add = () => {
    if (part !== 'recipients') showPart('recipients');
    setAdding(true);
  };
  // The part shown says how many it has.
  const [recipientTotal, setRecipientTotal] = useState<number | null>(null);
  const [sendTotal, setSendTotal] = useState<number | null>(null);
  const total = part === 'sends' ? sendTotal : recipientTotal;
  // Looks through the page of recipients shown: the API pages them and searches none.
  const [query, setQuery] = useState('');

  const header =
    actions.compose || actions.change || actions.restore ? (
      <div className="flex items-center gap-2">
        {actions.restore ? <RestoreListButton list={list} onRestored={onRestored} /> : null}
        {/* A writer's phone keeps the name: Bu listeye gönder and Alıcı ekle fold into ⋯ there. */}
        {actions.compose ? (
          <NavButton
            variant={actions.change ? 'outline' : 'primary'}
            size="sm"
            href={composeHref(list.id)}
            className={actions.change ? 'hidden sm:inline-flex' : undefined}
          >
            <Send className="h-4 w-4" aria-hidden />
            {/* A phone keeps the icon, so the list's name keeps its room. */}
            <span className="max-sm:sr-only">Bu listeye gönder</span>
          </NavButton>
        ) : null}
        {actions.change ? (
          <>
            <Button variant="primary" size="sm" className="hidden sm:inline-flex" onClick={add}>
              <UserPlus className="h-4 w-4" aria-hidden />
              Alıcı ekle
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<IconButton icon={MoreHorizontal} label="Listenin öteki işlemleri" variant="outline" size="icon-sm" />}
              />
              <DropdownMenuContent align="end">
                {/* Only on a phone, and left out elsewhere rather than hidden: the menu's keyboard focus would land on them. */}
                {phone && actions.compose ? (
                  <MenuLinkItem icon={Send} render={<Link href={composeHref(list.id)} />}>
                    Bu listeye gönder
                  </MenuLinkItem>
                ) : null}
                {phone ? (
                  <MenuItem icon={UserPlus} onClick={add}>
                    Alıcı ekle
                  </MenuItem>
                ) : null}
                <MenuLinkItem icon={Pencil} render={<Link href={listHref.edit(list.id)} />}>
                  Adı değiştir
                </MenuLinkItem>
                <MenuItem icon={Archive} destructive onClick={() => setArchiveOpen(true)}>
                  Arşivle
                </MenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}
      </div>
    ) : undefined;

  // As in Forms, the recipients keep to the screen: their rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-4">
      <PageHeader
        title={list.name}
        meta={
          <>
            <Badge tone={row.external ? 'brand' : 'neutral'} size="xs">
              {listSource(row)}
            </Badge>
            {row.groupPath ? <span className="font-mono text-xs break-all text-muted-foreground">{row.groupPath}</span> : null}
            {row.createdAt ? <span className="text-xs text-muted-foreground">Oluşturuldu {formatDateTime(row.createdAt)}</span> : null}
          </>
        }
        actions={header}
      />

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      {row.archivedAt ? <ArchivedListNotice list={list} /> : null}

      {actions.readOnly ? (
        <p className="inline-flex items-center gap-2 text-sm text-subtle-foreground">
          <Lock className="h-4 w-4 shrink-0" aria-hidden />
          {GROUP_READ_ONLY_REASON}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 md:min-h-0 md:flex-1">
        {/* Drawn once for both parts, so the focus stays on the choice. */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {can['send.read'] ? (
            <FilterPills
              aria-label="Listenin bölümleri"
              value={part}
              options={PARTS.map((option) => ({ ...option, count: option.value === part ? (total ?? undefined) : undefined }))}
              onValueChange={showPart}
            />
          ) : null}
          {part === 'recipients' ? (
            <>
              <h2 id="recipients-heading" className={can['send.read'] ? 'sr-only' : 'text-sm font-medium text-foreground'}>
                Alıcılar
                {total !== null ? <span className="ml-2 font-normal text-subtle-foreground tabular-nums">{total}</span> : null}
              </h2>
              <SearchInput
                value={query}
                onValueChange={setQuery}
                placeholder="Bu sayfada ad ya da e-posta ara"
                aria-label="Alıcı ara"
                autoComplete="off"
                className="w-full sm:w-64"
              />
            </>
          ) : null}
        </div>
        {part === 'sends' ? (
          <ListSends listId={list.id} onTotal={setSendTotal} />
        ) : (
          <Recipients
            list={list}
            external={row.external}
            archived={row.archivedAt !== null}
            editable={actions.change}
            adding={adding}
            onAdding={setAdding}
            query={query}
            onTotal={setRecipientTotal}
          />
        )}
      </div>

      <ArchiveListDialog
        list={archiveOpen ? list : null}
        onClose={() => setArchiveOpen(false)}
        onArchived={(archived) => {
          flashNotice(listHref.index, archivedNotice(archived));
          router.push(listHref.index);
        }}
      />
    </AppShellFill>
  );
}

function Recipients({
  list,
  external,
  archived,
  editable,
  adding,
  onAdding,
  query,
  onTotal,
}: {
  list: MailingList;
  external: boolean;
  archived: boolean;
  editable: boolean;
  /** Alıcı ekle, opened from the header. */
  adding: boolean;
  onAdding: (open: boolean) => void;
  /** What is looked for in the page shown. */
  query: string;
  onTotal: (total: number) => void;
}) {
  const api = useApi();
  const [page, setPage] = useState(1);
  // Said next to the table it changed, not at the top of a page scrolled past.
  const [notice, setNotice] = useState<NoticeData | null>(null);
  const [toRemove, setToRemove] = useState<Recipient | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const state = useApiLoad(
    (client, signal) => fetchRecipientPage(client, { id: list.id, external, archived }, page, signal),
    `${list.id}:${page}`,
  );
  const lastPage = state.status === 'success' ? pageCount(state.data.total, RECIPIENT_PAGE_SIZE) : null;

  const total = state.status === 'success' ? state.data.total : null;
  useEffect(() => {
    if (total !== null) onTotal(total);
  }, [total, onTotal]);

  // Removing the last recipient on a later page moves back to the last page there is.
  useLastPage(page, lastPage, setPage);

  async function remove(recipient: Recipient) {
    setRemoving(true);
    setRemoveError(null);
    try {
      await removeRecipient(api, list.id, recipient.id);
      await state.reload();
      setToRemove(null);
      setNotice({ tone: 'success', text: `${recipient.full_name} (${recipient.email}) listeden çıkarıldı.` });
    } catch (error) {
      setRemoveError(apiErrorMessage(error));
    } finally {
      setRemoving(false);
    }
  }

  // Name, address, when added, and the one action: never more than the reader needs to find a person.
  const columns: readonly DataListColumn<Recipient>[] = [
    {
      id: 'full_name',
      width: 'minmax(0,1fr)',
      header: 'Ad soyad',
      cell: (recipient) => (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm text-foreground">{recipient.full_name}</span>
          <span className="text-2xs truncate text-subtle-foreground sm:hidden">{recipient.email}</span>
        </span>
      ),
    },
    { id: 'email', width: 'minmax(0,1.2fr)', from: 'sm', header: 'E-posta', cell: (recipient) => <span className="text-sm break-all text-secondary-foreground">{recipient.email}</span> },
    {
      id: 'created_at',
      width: '10rem',
      from: 'md',
      header: 'Eklendi',
      cell: (recipient) => <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(recipient.created_at)}</span>,
    },
    ...(editable
      ? [
          {
            id: 'actions',
            // A fixed track: every row is its own grid, so an auto track would shift the header off the cells.
            width: '7.5rem',
            label: 'İşlemler',
            align: 'end' as const,
            interactive: true,
            cell: (recipient: Recipient) => (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setRemoveError(null);
                  setToRemove(recipient);
                }}
                aria-label={`${recipient.full_name} alıcısını listeden çıkar`}
                className="hover:text-destructive"
              >
                Listeden çıkar
              </Button>
            ),
          },
        ]
      : []),
  ];

  const needle = query.trim().toLocaleLowerCase('tr-TR');
  const shown =
    state.status === 'success'
      ? state.data.recipients.filter(
          (recipient) =>
            needle === '' ||
            recipient.full_name.toLocaleLowerCase('tr-TR').includes(needle) ||
            recipient.email.toLocaleLowerCase('tr-TR').includes(needle),
        )
      : [];
  const emptyTitle =
    needle !== '' ? 'Bu sayfada aramaya uyan alıcı yok.' : external ? 'Bu grupta posta gönderilebilecek kimse yok (hesap kapalı, e-posta yok ya da doğrulanmamış).' : 'Bu listede henüz alıcı yok.';

  return (
    <section aria-labelledby="recipients-heading" className="flex flex-col gap-3 md:min-h-0 md:flex-1">
      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      {state.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title="Alıcılar yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <DataList
            fill
            aria-label="Alıcılar"
            columns={columns}
            rows={shown}
            loading={state.status === 'loading'}
            getRowId={(recipient) => recipient.id}
            empty={{
              title: emptyTitle,
              children:
                editable && needle === '' ? (
                  <Button variant="primary" onClick={() => onAdding(true)}>
                    <UserPlus className="h-4 w-4" aria-hidden />
                    Alıcı ekle
                  </Button>
                ) : undefined,
            }}
          />
          {(lastPage ?? 1) > 1 ? (
            <DataListFooter className="justify-end">
              <Pagination aria-label="Alıcı sayfaları" current={page} totalPages={lastPage ?? 1} onPageChange={setPage} />
            </DataListFooter>
          ) : null}
        </>
      )}

      <AddRecipientModal
        isOpen={adding}
        listId={list.id}
        onClose={() => onAdding(false)}
        onChanged={() => state.reload()}
        onAdded={async (text) => {
          // The API answers 201 whether the address was added or already on
          // the list, and orders recipients by when the recipient record was
          // first created, so the row may be on any page: refresh this one
          // (and the total) and say only what is sure.
          await state.reload();
          onAdding(false);
          setNotice({ tone: 'success', text });
        }}
      />

      <PanelDialog
        isOpen={toRemove !== null}
        onClose={() => (removing ? undefined : setToRemove(null))}
        title="Listeden çıkar"
      >
        {toRemove ? (
          <>
            <p className="leading-relaxed">
              <strong className="font-medium text-foreground">{toRemove.full_name}</strong> ({toRemove.email}) bu
              listeden çıkarılacak. Başka listelerde kalır.
            </p>
            {removeError ? (
              <p role="alert" className="mt-3 text-destructive">
                {removeError}
              </p>
            ) : null}
            <DangerActions
              onCancel={() => setToRemove(null)}
              onConfirm={() => void remove(toRemove)}
              confirmLabel="Çıkar"
              pendingLabel="Çıkarılıyor…"
              isPending={removing}
            />
          </>
        ) : null}
      </PanelDialog>
    </section>
  );
}
