'use client';

// The suppression list and the reversals of unsubscribes (abonelik-cikisi
// 04; src/lib/suppressions.ts). The section needs
// skynotify:suppressions:manage or skynotify:unsubscribes:reactivate
// (src/lib/access.ts): the first removes a bounce and reads the bounce rate
// (skymail-bounce-isleme 08) and the addresses with repeated soft bounces
// (ADR 0073 decision 5), the second reverses an unsubscribe and reads the
// reversals.

import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { AppShellFill, Button, DataListFooter, FilterPills, Notice, Pagination, SearchInput, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useCan } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { PersonHistoryLink } from '@/components/people/PersonHistoryLink';
import { DataTable } from '@/components/tables/DataTable';
import { FormField } from '@/components/common/FormField';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { DangerActions, PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { ROLE, sectionLabel } from '@/lib/access';
import { useApi, useApiLoad, type Query } from '@/lib/api/react';
import { pageCount } from '@/lib/list-view';
import type { NoticeData } from '@/lib/notice';
import {
  BOUNCE_DAYS,
  REACTIVATE_WARNING,
  REMOVE_WARNING,
  REASON_FILTERS,
  REASON_LENGTH,
  SOFT_BOUNCE_PAGE_SIZE,
  SOFT_BOUNCE_RULE,
  SUPPRESSION_PAGE_SIZE,
  bounceRateLine,
  exemptNote,
  fetchBounceSummary,
  fetchReactivationPage,
  fetchSoftBouncePage,
  fetchSuppressionPage,
  reactivate,
  reactivateRefusal,
  reactivatedBy,
  readerProblem,
  reasonProblem,
  reasonText,
  removeRefusal,
  removeSuppression,
  rowAction,
  rowDetail,
  sectionParts,
  shortTime,
  softBounceReason,
  type Page,
  type ReasonFilter,
  type Reactivation,
  type SoftBounce,
  type Suppression,
} from '@/lib/suppressions';
import { loadFailureArt } from '@/components/common/load-failure';

/**
 * One row of pills: the blocked addresses by reason, then (to manage) the
 * addresses with repeated soft bounces, which are not blocked, and (to
 * reactivate) the reversed unsubscribes.
 */
type View = ReasonFilter | 'soft' | 'reactivations';

const SOFT_VIEW = { value: 'soft', label: 'Tekrarlayan yumuşak ret' } as const;
const REACTIVATIONS_VIEW = { value: 'reactivations', label: 'Geri alınanlar' } as const;

// Tailwind's sm: a phone keeps the address and the reason, and leaves the time out.
const WIDE = '(min-width: 40rem)';

function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

const dash = <span className="text-subtle-foreground">—</span>;

function Loaded<T>({ query, title, children }: { query: Query<Page<T>>; title: string; children: (page: Page<T>) => React.ReactNode }) {
  if (query.status === 'loading') return <StateCard loading title={`${title} yükleniyor`} />;
  if (query.status === 'error') {
    return (
      <StateCard {...loadFailureArt(query.error)} tone="danger" title={`${title} yüklenemedi`} description={query.error.message}>
        <Button variant="outline" onClick={() => void query.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return <>{children(query.data)}</>;
}

export function SuppressionsPage() {
  const canReactivate = useCan(ROLE.unsubscribesReactivate);
  const canManage = useCan(ROLE.suppressionsManage);
  // One who reads the sends (DK) reads the section and changes nothing in it.
  const canRead = useCan(ROLE.mailsRead);
  const powers = { canManage, canReactivate, canRead };
  const parts = sectionParts(powers);
  const wide = useWide();
  const [view, setView] = useState<'list' | 'soft' | 'reactivations'>('list');
  const [reason, setReason] = useState<ReasonFilter>('all');
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<NoticeData | null>(null);
  const [asked, setAsked] = useState<Suppression | null>(null);
  const [removing, setRemoving] = useState<Suppression | null>(null);

  const suppressions = useApiLoad(
    (api, signal) => fetchSuppressionPage(api, { reason, page, q: search }, signal),
    `list:${reason}:${page}:${search}`,
  );
  const softBounces = useApiLoad(
    (api, signal) => (view === 'soft' ? fetchSoftBouncePage(api, { page, q: search }, signal) : Promise.resolve({ rows: [], total: 0 })),
    `soft:${view}:${page}:${search}`,
  );
  const reactivations = useApiLoad(
    (api, signal) => (view === 'reactivations' ? fetchReactivationPage(api, page, signal) : Promise.resolve({ rows: [], total: 0 })),
    `reactivations:${view}:${page}`,
  );

  const show = (next: { view?: 'list' | 'soft' | 'reactivations'; reason?: ReasonFilter; search?: string }) => {
    if (next.view) setView(next.view);
    if (next.reason) setReason(next.reason);
    if (next.search !== undefined) setSearch(next.search.trim());
    setPage(1);
    setNotice(null);
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    show({ search: typed });
  };

  const typeSearch = (next: string) => {
    setTyped(next);
    // Emptied (its clear button too): the whole list again, as an empty search would.
    if (!next.trim() && search) show({ search: '' });
  };

  const views: ReadonlyArray<{ value: View; label: string }> = [
    ...REASON_FILTERS,
    ...(parts.softBounces ? [SOFT_VIEW] : []),
    ...(parts.reactivations ? [REACTIVATIONS_VIEW] : []),
  ];
  const pick = (next: View) => (next === 'reactivations' || next === 'soft' ? show({ view: next }) : show({ view: 'list', reason: next }));

  // Address, why, when, and the one action; where it came from and its codes are in its dialog.
  const listColumns = [
    { key: 'address', header: 'Adres', render: (value: string) => <span className="break-all whitespace-normal text-foreground">{value}</span> },
    {
      key: 'reason',
      header: 'Neden',
      render: (_: unknown, row: Suppression) => {
        const flag = exemptNote(row);
        // Wraps on a phone rather than push the action out of sight.
        return (
          <span className="block whitespace-normal">
            {reasonText(row)}
            {flag ? <span className="text-2xs block text-warning">{flag}</span> : null}
          </span>
        );
      },
    },
    ...(wide ? [{ key: 'last_seen', header: 'Son kez', render: (value: string) => (value ? shortTime(value) : dash) }] : []),
    ...(parts.actions
      ? [
          {
            key: 'actions',
            header: '',
            // Kişi geçmişi for a reader of the sends, then the one action.
            render: (_: unknown, row: Suppression) => (
              <span className="flex flex-wrap justify-end gap-1">
                <PersonHistoryLink email={row.address} variant="ghost" size="xs" />
                {rowAction(row, powers) === 'reactivate' ? (
                  <Button variant="ghost" size="xs" onClick={() => setAsked(row)} aria-label={`${row.address} çıkışını geri al`}>
                    Geri al
                  </Button>
                ) : rowAction(row, powers) === 'remove' ? (
                  <Button variant="ghost" size="xs" onClick={() => setRemoving(row)} aria-label={`${row.address} engelini kaldır`}>
                    Kaldır
                  </Button>
                ) : null}
              </span>
            ),
          },
        ]
      : []),
  ];

  // The address, how many mails, when the last came back and why; Kişi geçmişi for a reader of the sends.
  const softColumns = [
    { key: 'address', header: 'Adres', render: (value: string) => <span className="break-all whitespace-normal text-foreground">{value}</span> },
    { key: 'count', header: 'Posta', render: (value: number) => <span className="tabular-nums">{value}</span> },
    { key: 'last_code', header: 'Son ret', render: (_: unknown, row: SoftBounce) => <span className="block whitespace-normal">{softBounceReason(row)}</span> },
    ...(wide ? [{ key: 'last_bounced_at', header: 'Son kez', render: (value: string) => shortTime(value) }] : []),
    {
      key: 'actions',
      header: '',
      render: (_: unknown, row: SoftBounce) => (
        <span className="flex justify-end">
          <PersonHistoryLink email={row.address} variant="ghost" size="xs" />
        </span>
      ),
    },
  ];

  // Who, when and why; never the address.
  const reactivationColumns = [
    { key: 'reactivated_at', header: 'Geri alındı', render: (value: string) => shortTime(value) },
    { key: 'actor', header: 'Kim', render: (_: unknown, row: Reactivation) => <span className="break-all">{reactivatedBy(row)}</span> },
    { key: 'reason', header: 'Gerekçe', render: (value: string | null) => (value ? <span className="whitespace-pre-wrap">{value}</span> : dash) },
    { key: 'unsubscribed_at', header: 'Çıktı', render: (value: string) => shortTime(value) },
  ];

  const current = view === 'list' ? suppressions : view === 'soft' ? softBounces : reactivations;
  const total = current.status === 'success' ? current.data.total : null;
  const pageSize = view === 'soft' ? SOFT_BOUNCE_PAGE_SIZE : SUPPRESSION_PAGE_SIZE;

  // As in Forms, the list keeps to the screen: its rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-5">
      {parts.bounceRate ? <HeaderWithRate title={sectionLabel('/suppressions')} /> : <PageHeader title={sectionLabel('/suppressions')} />}

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* On a phone the pills scroll rather than break a label in two. */}
          <div className="max-w-full overflow-x-auto [&_button]:whitespace-nowrap">
            <FilterPills aria-label="Görünüm" value={view === 'list' ? reason : view} options={views} onValueChange={pick} />
          </div>
          {total !== null ? <p className="text-xs text-subtle-foreground tabular-nums">{total} {view === 'reactivations' ? 'kayıt' : 'adres'}</p> : null}
        </div>
        {view !== 'reactivations' ? (
          <form role="search" onSubmit={submitSearch} className="w-full sm:w-64">
            <SearchInput
              aria-label="Adreste ara"
              value={typed}
              onValueChange={typeSearch}
              placeholder="Adreste ara"
              maxLength={254}
              autoComplete="off"
            />
          </form>
        ) : null}
      </div>

      {view === 'list' ? (
        <Loaded query={suppressions} title="Engellenen adresler">
          {(data) => <DataTable fill label="Engellenen adresler" data={data.rows} columns={listColumns} emptyText={search ? 'Bu aramaya uyan adres yok.' : 'Engellenen adres yok.'} />}
        </Loaded>
      ) : view === 'soft' ? (
        <>
          <p className="text-sm text-muted-foreground">{SOFT_BOUNCE_RULE}</p>
          <Loaded query={softBounces} title="Tekrarlayan yumuşak retler">
            {(data) => (
              <DataTable
                fill
                label="Tekrarlayan yumuşak ret"
                data={data.rows}
                columns={softColumns}
                emptyText={search ? 'Bu aramaya uyan adres yok.' : 'Son 30 günde tekrarlayan yumuşak ret yok.'}
              />
            )}
          </Loaded>
        </>
      ) : (
        <Loaded query={reactivations} title="Geri alınanlar">
          {(data) => <DataTable fill label="Geri alınanlar" data={data.rows} columns={reactivationColumns} emptyText="Geri alınan çıkış yok." />}
        </Loaded>
      )}

      {total !== null && total > pageSize ? (
        <DataListFooter className="justify-end">
          <Pagination aria-label="Sayfalar" current={page} totalPages={pageCount(total, pageSize)} onPageChange={setPage} />
        </DataListFooter>
      ) : null}

      <RemoveDialog
        row={removing}
        onClose={() => setRemoving(null)}
        onDone={async (said) => {
          setRemoving(null);
          await suppressions.reload();
          setNotice(said);
        }}
      />

      <ReactivateDialog
        row={asked}
        onClose={() => setAsked(null)}
        onDone={async (said) => {
          setAsked(null);
          await suppressions.reload();
          setNotice(said);
        }}
      />
    </AppShellFill>
  );
}

/**
 * The title with the mail of the last days and how much of it did not arrive
 * in one line under it, and a warning for a sender mailbox whose delivery
 * reports could not be read (skynotify:suppressions:manage).
 */
function HeaderWithRate({ title }: { title: string }) {
  const summary = useApiLoad((api, signal) => fetchBounceSummary(api, BOUNCE_DAYS, signal), 'bounces');
  const rate =
    summary.status === 'success' ? (
      <span className="tabular-nums">{bounceRateLine(summary.data)}</span>
    ) : summary.status === 'error' ? (
      <span className="text-warning">Ulaşmayan oranı yüklenemedi: {summary.error.message}</span>
    ) : undefined;
  const problems = summary.status === 'success' ? summary.data.reader.map(readerProblem).filter((text): text is string => text !== null) : [];
  return (
    <>
      <PageHeader title={title} description={rate} />
      {problems.length > 0 ? (
        <Notice tone="warning">
          {problems.map((text) => (
            <span key={text} className="block break-all">
              {text}
            </span>
          ))}
        </Notice>
      ) : null}
    </>
  );
}

function RemoveDialog({
  row,
  onClose,
  onDone,
}: {
  row: Suppression | null;
  onClose: () => void;
  onDone: (notice: NoticeData) => Promise<void>;
}) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setRefused(null);
    onClose();
  };

  async function confirm() {
    if (!row) return;
    setBusy(true);
    setRefused(null);
    try {
      await removeSuppression(api, row.id);
      await onDone({ tone: 'success', text: `${row.address} artık engelli değil.` });
    } catch (error) {
      const refusal = removeRefusal(error);
      if (refusal.reload) await onDone({ tone: 'error', text: refusal.text });
      else setRefused(refusal.text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PanelDialog isOpen={row !== null} onClose={close} title="Engeli kaldır">
      <div className="space-y-3">
        <div className="space-y-1">
          <p className="break-all text-foreground">{row?.address}</p>
          {row ? (
            <p className="text-xs text-subtle-foreground">
              {reasonText(row)} · {rowDetail(row)}
            </p>
          ) : null}
        </div>
        <Notice tone="warning">{REMOVE_WARNING}</Notice>
        {refused ? <Notice tone="danger">{refused}</Notice> : null}
      </div>
      <DangerActions onCancel={close} onConfirm={() => void confirm()} confirmLabel="Kaldır" pendingLabel="Kaldırılıyor…" isPending={busy} />
    </PanelDialog>
  );
}

function ReactivateDialog({
  row,
  onClose,
  onDone,
}: {
  row: Suppression | null;
  onClose: () => void;
  onDone: (notice: NoticeData) => Promise<void>;
}) {
  const api = useApi();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const problem = reasonProblem(text);

  const close = () => {
    if (busy) return;
    setText('');
    setRefused(null);
    onClose();
  };

  async function confirm() {
    if (!row || problem) return;
    setBusy(true);
    setRefused(null);
    try {
      await reactivate(api, row.id, text);
      setText('');
      await onDone({ tone: 'success', text: `${row.address} yeniden duyuru alacak.` });
    } catch (error) {
      const refusal = reactivateRefusal(error);
      if (refusal.reload) {
        setText('');
        await onDone({ tone: 'error', text: refusal.text });
      } else {
        setRefused(refusal.text);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <PanelDialog isOpen={row !== null} onClose={close} title="Çıkışı geri al">
      <div className="space-y-3">
        <div className="space-y-1">
          <p className="break-all text-foreground">{row?.address}</p>
          {row ? <p className="text-xs text-subtle-foreground">{rowDetail(row)}</p> : null}
        </div>
        <Notice tone="warning">{REACTIVATE_WARNING}</Notice>
        <FormField
          label="Gerekçe"
          hint="10–500 karakter. Adres yazma."
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={500}
          autoComplete="off"
          disabled={busy}
          error={refused ?? (problem !== REASON_LENGTH ? problem : null)}
        />
      </div>
      <PrimaryActions onCancel={close} onConfirm={() => void confirm()} confirmLabel="Geri al" pendingLabel="Geri alınıyor…" isPending={busy} confirmDisabled={problem !== null} />
    </PanelDialog>
  );
}
