'use client';

// Engellenen adresler (src/lib/suppressions.ts): the blocked addresses, the
// addresses with repeated soft bounces and the reversed unsubscribes, in one
// list with views. skynotify:suppressions:manage removes a bounce and reads the
// bounce rate and the soft bounces (one permanent failure suppresses an
// address; soft bounces are only recorded, and an address with several in 30
// days is flagged); skynotify:unsubscribes:reactivate reverses an unsubscribe
// and reads the reversals. One who reads the sends (mails:read, DK; #248, #188) reads all of
// it and changes nothing: a row offers them Kişi geçmişi alone.

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal } from 'lucide-react';
import {
  AppShellFill,
  Button,
  DataList,
  DataListFooter,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  FilterPills,
  IconButton,
  MenuItem,
  Notice,
  Pagination,
  SearchInput,
  StateCard,
  type DataListColumn,
} from '@skylab-kulubu/skylcn-ui';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { FigureStrip, type StripFigure } from '@/components/common/FigureStrip';
import { FormField } from '@/components/common/FormField';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { DangerActions, PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { loadFailureArt } from '@/components/common/load-failure';
import { ROLE, sectionLabel } from '@/lib/access';
import { useApi, useApiLoad, type Query } from '@/lib/api/react';
import { pageCount } from '@/lib/list-view';
import type { NoticeData } from '@/lib/notice';
import { addressProblem, openHistory } from '@/lib/recipient-history';
import {
  BOUNCE_DAYS,
  MAX_SEARCH_BYTES,
  REACTIVATE_WARNING,
  REMOVE_WARNING,
  REASON_FILTERS,
  SOFT_BOUNCE_PAGE_SIZE,
  SOFT_BOUNCE_RULE,
  SUPPRESSION_PAGE_SIZE,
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
  searchProblem,
  searchRefusal,
  sectionParts,
  shortTime,
  softBounceReason,
  type BounceSummary,
  type Page,
  type ReasonFilter,
  type Reactivation,
  type SoftBounce,
  type Suppression,
} from '@/lib/suppressions';

/**
 * One row of pills: the blocked addresses by reason, then (to manage, or to
 * read) the addresses with repeated soft bounces, which are not blocked, and
 * (to reactivate, or to read) the reversed unsubscribes.
 */
type View = ReasonFilter | 'soft' | 'reactivations';

const SOFT_VIEW = { value: 'soft', label: 'Tekrarlayan yumuşak ret' } as const;
const REACTIVATIONS_VIEW = { value: 'reactivations', label: 'Geri alınanlar' } as const;

const COUNT = new Intl.NumberFormat('tr-TR');
const RATE = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 1 });

function Quiet({ children }: { children: string }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{children}</span>;
}

function Address({ value }: { value: string }) {
  return <span className="text-sm break-all text-foreground">{value}</span>;
}

/** A view's list, its rows while they load (null), or its failure with Tekrar dene; a refused search is said under its box instead. */
function Loaded<T>({ query, title, children }: { query: Query<Page<T>>; title: string; children: (page: Page<T> | null) => React.ReactNode }) {
  if (query.status === 'error') {
    if (searchRefusal(query.error)) return null;
    return (
      <StateCard {...loadFailureArt(query.error)} tone="danger" title={`${title} yüklenemedi`} description={query.error.message}>
        <Button variant="outline" onClick={() => void query.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return <>{children(query.status === 'success' ? query.data : null)}</>;
}

/** What a row's "⋯" offers: Kişi geçmişi (mails:read), then Kaldır (manage) or Çıkışı geri al (reactivate). */
type RowMenuAction = Readonly<{ key: string; label: string; onSelect: () => void; destructive?: boolean }>;

function RowMenu({ address, actions }: { address: string; actions: readonly RowMenuAction[] }) {
  if (actions.length === 0) return null;
  return (
    // Always in sight, not on hover: a phone has none.
    <span className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger render={<IconButton icon={MoreHorizontal} label={`${address} için işlemler`} variant="ghost" size="icon-sm" />} />
        <DropdownMenuContent align="end">
          {actions.map((action) => (
            <MenuItem key={action.key} destructive={action.destructive} onClick={action.onSelect}>
              {action.label}
            </MenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}

export function SuppressionsPage() {
  const canReactivate = useCan(ROLE.unsubscribesReactivate);
  const canManage = useCan(ROLE.suppressionsManage);
  // One who reads the sends (DK) reads the whole section and changes nothing in it (#248).
  const canRead = useCan(ROLE.mailsRead);
  const powers = { canManage, canReactivate };
  const own = sectionParts(powers);
  const parts = { bounceRate: own.bounceRate || canRead, softBounces: own.softBounces || canRead, reactivations: own.reactivations || canRead };
  const router = useRouter();
  const sub = useConsole().user.sub ?? null;
  const [view, setView] = useState<'list' | 'soft' | 'reactivations'>('list');
  const [reason, setReason] = useState<ReasonFilter>('all');
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeData | null>(null);
  const [asked, setAsked] = useState<Suppression | null>(null);
  const [removing, setRemoving] = useState<Suppression | null>(null);

  const suppressions = useApiLoad(
    (api, signal) => (view === 'list' ? fetchSuppressionPage(api, { reason, page, q: search }, signal) : Promise.resolve({ rows: [], total: 0 })),
    `list:${view}:${reason}:${page}:${search}`,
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
    setProblem(null);
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const wrong = searchProblem(typed);
    if (wrong) setProblem(wrong);
    else show({ search: typed });
  };

  const typeSearch = (next: string) => {
    setTyped(next);
    setProblem(null);
    // Emptied (its clear button too): the whole list again, as an empty search would.
    if (!next.trim() && search) show({ search: '' });
  };

  const views: ReadonlyArray<{ value: View; label: string }> = [
    ...REASON_FILTERS,
    ...(parts.softBounces ? [SOFT_VIEW] : []),
    ...(parts.reactivations ? [REACTIVATIONS_VIEW] : []),
  ];
  const pick = (next: View) => (next === 'reactivations' || next === 'soft' ? show({ view: next }) : show({ view: 'list', reason: next }));

  /** Kişi geçmişi for a reader of the sends: the address kept in the tab, never in the link. */
  const history = (address: string): RowMenuAction[] =>
    canRead && sub && addressProblem(address) === null
      ? [
          {
            key: 'history',
            label: 'Kişi geçmişi',
            onSelect: () => {
              const href = openHistory(sub, address);
              if (href) router.push(href);
            },
          },
        ]
      : [];

  const listActions = (row: Suppression): RowMenuAction[] => {
    const action = rowAction(row, powers);
    return [
      ...history(row.address),
      ...(action === 'remove' ? [{ key: 'remove', label: 'Kaldır', destructive: true, onSelect: () => setRemoving(row) }] : []),
      ...(action === 'reactivate' ? [{ key: 'reactivate', label: 'Çıkışı geri al', onSelect: () => setAsked(row) }] : []),
    ];
  };

  // Address, why (and account mail that went anyway), when; where it came from and its codes are in its dialog.
  const listColumns: DataListColumn<Suppression>[] = [
    { id: 'address', width: 'minmax(0,2fr)', header: 'Adres', cell: (row) => <Address value={row.address} /> },
    {
      id: 'reason',
      width: 'minmax(0,1.4fr)',
      header: 'Neden',
      cell: (row) => {
        const flag = exemptNote(row);
        return (
          <span className="flex min-w-0 flex-col text-xs text-secondary-foreground">
            {reasonText(row)}
            {flag ? <span className="text-2xs text-warning">{flag}</span> : null}
          </span>
        );
      },
    },
    { id: 'last_seen', width: '8rem', from: 'sm', header: 'Son kez', cell: (row) => <Quiet>{row.last_seen ? shortTime(row.last_seen) : '—'}</Quiet> },
    { id: 'actions', width: '3rem', header: '', label: 'İşlemler', align: 'end', cell: (row) => <RowMenu address={row.address} actions={listActions(row)} /> },
  ];

  // The address, how many mails, why the last came back, when; Kişi geçmişi for a reader of the sends. Not blocked: nothing to remove.
  const softColumns: DataListColumn<SoftBounce>[] = [
    { id: 'address', width: 'minmax(0,2fr)', header: 'Adres', cell: (row) => <Address value={row.address} /> },
    { id: 'count', width: '5rem', header: 'Posta', align: 'end', cell: (row) => <Quiet>{COUNT.format(row.count)}</Quiet> },
    { id: 'last_code', width: 'minmax(0,1.4fr)', header: 'Son ret', cell: (row) => <span className="text-xs text-secondary-foreground">{softBounceReason(row)}</span> },
    { id: 'last_bounced_at', width: '8rem', from: 'md', header: 'Son kez', cell: (row) => <Quiet>{shortTime(row.last_bounced_at)}</Quiet> },
    { id: 'actions', width: '3rem', header: '', label: 'İşlemler', align: 'end', cell: (row) => <RowMenu address={row.address} actions={history(row.address)} /> },
  ];

  // Who, when and why; never the address.
  const reactivationColumns: DataListColumn<Reactivation>[] = [
    {
      id: 'reactivated_at',
      width: '8rem',
      header: 'Geri alındı',
      // A phone leaves the Çıktı column out: its time goes under this one.
      cell: (row) => (
        <span className="flex flex-col">
          <Quiet>{shortTime(row.reactivated_at)}</Quiet>
          <span className="text-2xs text-subtle-foreground tabular-nums md:hidden">çıktı {shortTime(row.unsubscribed_at)}</span>
        </span>
      ),
    },
    { id: 'actor', width: 'minmax(0,1fr)', header: 'Kim', cell: (row) => <span className="text-xs break-all text-secondary-foreground">{reactivatedBy(row)}</span> },
    { id: 'reason', width: 'minmax(0,2fr)', header: 'Gerekçe', cell: (row) => <span className="text-xs whitespace-pre-wrap text-secondary-foreground">{row.reason ?? '—'}</span> },
    { id: 'unsubscribed_at', width: '8rem', from: 'md', header: 'Çıktı', cell: (row) => <Quiet>{shortTime(row.unsubscribed_at)}</Quiet> },
  ];

  const current = view === 'list' ? suppressions : view === 'soft' ? softBounces : reactivations;
  const total = current.status === 'success' ? current.data.total : null;
  const pageSize = view === 'soft' ? SOFT_BOUNCE_PAGE_SIZE : SUPPRESSION_PAGE_SIZE;
  const searched = search !== '';
  const shownProblem = problem ?? (current.status === 'error' ? searchRefusal(current.error) : null);

  // As in Forms, the list keeps to the screen: its rows scroll, the paging stays at the foot.
  return (
    <AppShellFill className="gap-5">
      <PageHeader title={sectionLabel('/suppressions')} />
      {parts.bounceRate ? <BounceFigures /> : null}

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {/* On a phone the pills scroll rather than break a label in two. */}
          <div className="max-w-full overflow-x-auto [&_button]:whitespace-nowrap">
            <FilterPills aria-label="Görünüm" value={view === 'list' ? reason : view} options={views} onValueChange={pick} />
          </div>
          {total !== null ? (
            <p className="text-xs text-subtle-foreground tabular-nums">
              {COUNT.format(total)} {view === 'reactivations' ? 'kayıt' : 'adres'}
            </p>
          ) : null}
        </div>
        {view !== 'reactivations' ? (
          <form role="search" onSubmit={submitSearch} className="flex w-full flex-col gap-1.5 sm:w-64" noValidate>
            <SearchInput
              aria-label="Adreste ara"
              aria-invalid={shownProblem ? true : undefined}
              aria-describedby={shownProblem ? 'suppression-search-problem' : undefined}
              value={typed}
              onValueChange={typeSearch}
              placeholder="Adreste ara"
              maxLength={MAX_SEARCH_BYTES}
              autoComplete="off"
            />
            {shownProblem ? (
              <p id="suppression-search-problem" className="text-xs text-destructive">
                {shownProblem}
              </p>
            ) : null}
          </form>
        ) : null}
      </div>

      {view === 'soft' ? <p className="text-xs text-muted-foreground">{SOFT_BOUNCE_RULE}</p> : null}

      {view === 'list' ? (
        <Loaded query={suppressions} title="Engellenen adresler">
          {(data) => (
            <DataList<Suppression>
              fill
              aria-label="Engellenen adresler"
              rows={data?.rows ?? []}
              loading={data === null}
              columns={listColumns}
              getRowId={(row) => row.id}
              rowLabel={(row) => row.address}
              empty={{ title: searched ? 'Bu aramaya uyan adres yok.' : 'Engellenen adres yok.' }}
            />
          )}
        </Loaded>
      ) : view === 'soft' ? (
        <Loaded query={softBounces} title="Tekrarlayan yumuşak retler">
          {(data) => (
            <DataList<SoftBounce>
              fill
              aria-label="Tekrarlayan yumuşak ret"
              rows={data?.rows ?? []}
              loading={data === null}
              columns={softColumns}
              getRowId={(row) => row.address}
              rowLabel={(row) => row.address}
              empty={{ title: searched ? 'Bu aramaya uyan adres yok.' : 'Son 30 günde tekrarlayan yumuşak ret yok.' }}
            />
          )}
        </Loaded>
      ) : (
        <Loaded query={reactivations} title="Geri alınanlar">
          {(data) => (
            <DataList<Reactivation>
              fill
              aria-label="Geri alınanlar"
              rows={data?.rows ?? []}
              loading={data === null}
              columns={reactivationColumns}
              getRowId={(row) => String(row.id)}
              rowLabel={(row) => `${reactivatedBy(row)}, ${shortTime(row.reactivated_at)}`}
              empty={{ title: 'Geri alınan çıkış yok.' }}
            />
          )}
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

/** The figures a reader of the bounce rate sees over the list: the mail of the last 30 days, what did not arrive, the soft refusals, the report reader. */
function figuresOf(summary: BounceSummary): StripFigure[] {
  // The reader that is on decides its state; a dry run or one turned off since leaves its old row behind.
  const live = summary.reader.filter((state) => state.mode === 'on');
  const readers = live.length > 0 ? live : summary.reader;
  const broken = readers.filter((state) => state.last_error);
  const lastRead = readers.map((state) => state.last_polled_at).filter((at): at is string => Boolean(at)).sort().at(-1) ?? null;
  const mailboxes = readers.map((state) => state.mailbox).join(', ');
  return [
    { key: 'sent', label: `Gönderilen · ${summary.days} gün`, value: COUNT.format(summary.sent) },
    {
      key: 'hard',
      label: 'Ulaşmayan',
      value: COUNT.format(summary.hard),
      note: summary.sent > 0 ? RATE.format(summary.hard_rate) : undefined,
      tone: summary.hard > 0 ? 'bad' : undefined,
    },
    { key: 'soft', label: 'Yumuşak ret', value: COUNT.format(summary.soft), note: summary.delay > 0 ? `${COUNT.format(summary.delay)} gecikme` : undefined },
    {
      key: 'reader',
      label: 'Rapor okuyucu',
      value: readers.length === 0 ? 'Kapalı' : broken.length > 0 ? 'Hata' : live.length === 0 ? 'Deneme' : 'Çalışıyor',
      // The last read first: a narrow strip cuts the line's end.
      note: [lastRead ? `son okuma ${shortTime(lastRead)}` : null, mailboxes].filter(Boolean).join(' · ') || undefined,
      tone: broken.length > 0 ? 'bad' : undefined,
    },
  ];
}

/** The bounce rate's figures, and a warning for a sender mailbox whose delivery reports could not be read. */
function BounceFigures() {
  const summary = useApiLoad((api, signal) => fetchBounceSummary(api, BOUNCE_DAYS, signal), 'bounces');
  if (summary.status === 'loading') return null;
  if (summary.status === 'error') return <p className="text-xs text-warning">Ulaşmayan oranı yüklenemedi: {summary.error.message}</p>;
  const problems = summary.data.reader.map(readerProblem).filter((text): text is string => text !== null);
  return (
    <>
      <FigureStrip figures={figuresOf(summary.data)} label="Son 30 gün" />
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
  const [refused, setRefused] = useState<{ text: string; atReason: boolean } | null>(null);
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
        setRefused(refusal);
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
          error={refused?.atReason ? refused.text : text.trim() ? problem : null}
        />
        {refused && !refused.atReason ? <Notice tone="danger">{refused.text}</Notice> : null}
      </div>
      <PrimaryActions onCancel={close} onConfirm={() => void confirm()} confirmLabel="Geri al" pendingLabel="Geri alınıyor…" isPending={busy} confirmDisabled={problem !== null} />
    </PanelDialog>
  );
}
