'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AlertTriangle, Archive, Lock, Pencil, Send, UserPlus } from 'lucide-react';
import { AppShellFill, Button, DataListFooter, Notice, Pagination, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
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
  listSource,
  removeRecipient,
  restoreList,
  toListRow,
  type MailingList,
  type Recipient,
} from '@/lib/mailing-lists';
import { AddRecipientModal } from './AddRecipientModal';
import { ArchiveListDialog, archivedNotice } from './ArchiveListDialog';
import { flashNotice, useFlashNotice, type NoticeData } from '@/lib/notice';
import { formatDateTime } from '@/lib/format';
import { composeHref } from '@/lib/sends';
import { ListLoadFailure } from './ListLoadFailure';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { NavButton } from '@/components/common/NavButton';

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

/** Says the list is archived, and lets a writer bring it back. */
function ArchivedListNotice({ list, canRestore, onRestored }: { list: MailingList; canRestore: boolean; onRestored: () => void }) {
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
    <Notice
      tone="warning"
      icon={Archive}
      title={`Bu liste arşivlendi${list.archived_at ? ` · ${formatDateTime(list.archived_at)}` : ''}`}
      action={
        canRestore ? (
          <Button variant="outline" size="sm" onClick={() => void restore()} disabled={busy}>
            {busy ? 'Geri alınıyor…' : 'Geri al'}
          </Button>
        ) : undefined
      }
    >
      Ona gönderilemez. Geri alınmadan değiştirilemez; alıcıları burada olduğu gibi okunur.
      {error ? <span className="mt-1 block text-destructive">{error}</span> : null}
    </Notice>
  );
}

function ListDetail({ list, onRestored }: { list: MailingList; onRestored: () => void }) {
  const router = useRouter();
  const { roles } = useConsole();
  const row = toListRow(list);
  const actions = listActions(row, roles);

  const [notice, setNotice] = useFlashNotice(listHref.show(list.id));
  const [archiveOpen, setArchiveOpen] = useState(false);

  // One line under the name: the club group and its path, or when the list was made.
  const about = row.external
    ? [listSource(row), row.groupPath].filter(Boolean).join(' · ')
    : row.createdAt
      ? `Elle oluşturuldu · ${formatDateTime(row.createdAt)}`
      : 'Elle oluşturuldu';

  const buttons =
    actions.compose || actions.change ? (
      <div className="flex flex-wrap gap-2">
        {actions.compose ? (
          <NavButton variant="primary" href={composeHref(list.id)}>
            <Send className="h-4 w-4" aria-hidden />
            Yeni gönderim
          </NavButton>
        ) : null}
        {actions.change ? (
          <>
            <NavButton variant="outline" href={listHref.edit(list.id)}>
              <Pencil className="h-4 w-4" aria-hidden />
              Düzenle
            </NavButton>
            <Button variant="outline" onClick={() => setArchiveOpen(true)}>
              <Archive className="h-4 w-4" aria-hidden />
              Arşivle
            </Button>
          </>
        ) : null}
      </div>
    ) : null;

  // As in Forms, the recipients keep to the screen: their rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-6">
      {/* The buttons sit on their own row under the title, so a phone keeps the list's name. */}
      <PageHeader title={list.name} description={<span className="break-all">{about}</span>}>
        {buttons}
      </PageHeader>

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      {row.archivedAt ? <ArchivedListNotice list={list} canRestore={actions.restore} onRestored={onRestored} /> : null}

      {actions.readOnly ? (
        <p className="inline-flex items-center gap-2 text-sm text-subtle-foreground">
          <Lock className="h-4 w-4 shrink-0" aria-hidden />
          {GROUP_READ_ONLY_REASON}
        </p>
      ) : null}

      <Recipients list={list} external={row.external} archived={row.archivedAt !== null} editable={actions.change} />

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

function Recipients({ list, external, archived, editable }: { list: MailingList; external: boolean; archived: boolean; editable: boolean }) {
  const api = useApi();
  const [page, setPage] = useState(1);
  // Said next to the table it changed, not at the top of a page scrolled past.
  const [notice, setNotice] = useState<NoticeData | null>(null);
  const [adding, setAdding] = useState(false);
  const [toRemove, setToRemove] = useState<Recipient | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const state = useApiLoad(
    (client, signal) => fetchRecipientPage(client, { id: list.id, external, archived }, page, signal),
    `${list.id}:${page}`,
  );
  const lastPage = state.status === 'success' ? pageCount(state.data.total, RECIPIENT_PAGE_SIZE) : null;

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

  // Name, address and the one action: never more than the reader needs to find a person.
  const columns = [
    { key: 'full_name', header: 'Ad soyad', render: (value: string) => <span className="text-foreground">{value}</span> },
    { key: 'email', header: 'E-posta', render: (value: string) => <span className="break-all">{value}</span> },
    ...(editable
      ? [
          {
            key: 'actions',
            header: '',
            render: (_: unknown, recipient: Recipient) => (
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
                Çıkar
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <section aria-labelledby="recipients-heading" className="flex flex-col gap-3 md:min-h-0 md:flex-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="recipients-heading" className="text-base font-medium text-foreground">
          Alıcılar
          {state.status === 'success' ? (
            <span className="ml-2 text-sm font-normal text-subtle-foreground tabular-nums">{state.data.total}</span>
          ) : null}
        </h2>
        {editable ? (
          <Button variant="primary" onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" aria-hidden />
            Alıcı ekle
          </Button>
        ) : null}
      </div>

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      {state.status === 'loading' ? (
        <StateCard loading title="Alıcılar yükleniyor" />
      ) : state.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title="Alıcılar yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <DataTable
            fill
            label="Alıcılar"
            data={state.data.recipients}
            columns={columns}
            emptyText={external ? 'Bu grupta e-posta adresi olan üye yok.' : 'Bu listede henüz alıcı yok.'}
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
        onClose={() => setAdding(false)}
        onAdded={async (recipient) => {
          // The API answers 201 whether the address was added or already on
          // the list, and orders recipients by when the recipient record was
          // first created, so the row may be on any page: refresh this one
          // (and the total) and say only what is sure.
          await state.reload();
          setAdding(false);
          setNotice({ tone: 'success', text: `${recipient.full_name} (${recipient.email}) listede.` });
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
