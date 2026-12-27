'use client';

// A send's recipients: one table, each person once. The whole row is a link to
// that person's mail (Posta takibi), where everything about it is:
// attempts, the error, opens and clicks, the mail as sent, Kişi geçmişi.
// Columns: who, whether the mail reached them, why not (a send with failures),
// and for a tracked send whether they opened it and which of the mail's buttons
// they pressed (only a mail with buttons, and only once the backend names them,
// B-2). A tracked send small enough is joined with its tracking rows and every
// filter runs here; a bigger one asks the API: the queue for Ulaşmayan and
// Sırada, the tracking rows for Açılma görüldü, Açmayan, Yalnız otomatik and
// Tıklayan. 90 days after the last mail the tracking rows are gone (410): the
// open filters go and one line says so. The filter and the page live in the
// address, so coming back from a person's mail keeps them.

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Badge, Button, DataList, DataListFooter, FilterPills, Pagination, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import type { ApiClient } from '@/lib/api/client';
import { useApiLoad } from '@/lib/api/react';
import { knownPageCount } from '@/lib/list-view';
import { mailRecipientLabel } from '@/lib/people';
import { rowRetryBadges } from '@/lib/send-retry';
import {
  fetchAllRecipients,
  fetchRecipientPage,
  formatSendTime,
  RECIPIENT_PAGE_SIZE,
  recipientMailHref,
  recipientShownStatus,
  skippedCount,
  type RecipientRow,
  type Send,
} from '@/lib/sends';
import { fetchTrackingRecipients, TRACKING_EXPIRED_TEXT, TRACKING_PAGE_SIZE, type TrackingRecipient } from '@/lib/tracking-report';
import { rememberSendView } from '@/lib/recipient-mail';
import { useLastPage } from '@/lib/ui/use-last-page';
import { RecipientStatusBadge } from './StatusBadge';
import {
  clickedButtonsText,
  detailFilters,
  detailHref,
  keptBy,
  openCounts,
  readDetailView,
  showsReasons,
  shownRange,
  tracksOpens,
  type DetailFilter,
  type DetailView,
  type FilterOption,
  type TrackingDetailFilter,
} from './send-detail';

/**
 * A tracked send this small lists its recipients with their opens and clicks
 * in one table: every queue row and every tracking row arrive in one request
 * each (the tracking route pages at 100 at most) and are joined here.
 */
export const JOINED_LIMIT = 100;

export type Listed = Readonly<{ filter: DetailFilter; empty: boolean }>;
type OnListed = (listed: Listed) => void;

type RecipientItem = Readonly<{ row: RecipientRow; tracking: TrackingRecipient | null }>;

const EMPTY_TEXT: Readonly<Record<DetailFilter, string>> = {
  all: 'Bu gönderimde alıcı yok.',
  opened: 'Açılması görülen yok.',
  not_opened: 'Herkes açtı.',
  automated_only: 'Yalnız otomatik açılan yok.',
  clicked: 'Tıklayan yok.',
  failed: 'Ulaşmayan alıcı yok.',
  skipped: 'Gönderilmeyen alıcı yok.',
  pending: 'Sırada bekleyen alıcı yok.',
  processing: 'Gönderilen alıcı yok.',
  sent: 'Ulaşan alıcı yok.',
};

/**
 * The recipients. `people`: the send is tracked and the viewer reads its
 * people one by one; then a send of at most JOINED_LIMIT is joined with its
 * opens, and a bigger one offers the open filters from the API. `buttons`
 * names the mail's own buttons by link id; empty, no Tıkladı column and no
 * Tıklayan filter.
 */
export function SendRecipients({
  send,
  people,
  total,
  buttons,
  onListed,
}: {
  send: Send;
  people: boolean;
  total: number;
  buttons: ReadonlyMap<number, string>;
  /** Hears which filter the list shows, and whether nobody is in it. */
  onListed: (listed: Listed) => void;
}) {
  // Posta takibi's way back (its send link, "Gönderime dön") returns to this filter and page.
  const view = readDetailView(useSearchParams());
  const here = detailHref(send.id, view);
  useEffect(() => rememberSendView(here), [here]);
  if (people && total <= JOINED_LIMIT) return <JoinedRecipients send={send} buttons={buttons} onListed={onListed} />;
  return <PagedRecipients send={send} people={people} buttons={buttons} onListed={onListed} />;
}

/** "Kişi bazında kayıt 90 gün sonra silindi.": the open filters are gone. */
function ExpiredNote() {
  return <p className="text-2xs text-muted-foreground">{TRACKING_EXPIRED_TEXT}</p>;
}

function Quiet({ children }: { children: string }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{children}</span>;
}

/** A failed row's reason and its retries by hand, as badges; a dash for none. */
function RetryBadges({ row, dash = true }: { row: RecipientRow; dash?: boolean }) {
  const badges = rowRetryBadges(row);
  if (badges.length === 0) return dash ? <Quiet>—</Quiet> : null;
  return (
    <span className="flex flex-wrap gap-1">
      {badges.map((badge) => (
        <Badge key={badge.key} tone={badge.tone} size="sm">
          {badge.label}
        </Badge>
      ))}
    </span>
  );
}

/**
 * The name, and the address beside it on a wide screen (under it on a narrow
 * one); where the Neden column waits for a wider screen, the reason under them.
 */
/**
 * The name and address; until the wide screen gives the open its own column
 * (xl: the sidebar from md up and the side column from lg up take their
 * share), it sits under the name. So does the reason: on a tracked send
 * always (beside the open and the clicks there is no room for it), on any
 * other until xl.
 */
function Person({ row, reasons, reasonsAlways, opened }: { row: RecipientRow; reasons: boolean; reasonsAlways: boolean; opened: string | null }) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <PersonName name={row.recipient_full_name} email={row.recipient_email} />
      {reasons ? (
        <span className={reasonsAlways ? undefined : 'xl:hidden'}>
          <RetryBadges row={row} dash={false} />
        </span>
      ) : null}
      {opened ? <span className="text-2xs text-subtle-foreground tabular-nums xl:hidden">açtı {opened}</span> : null}
    </span>
  );
}

function openedText(tracking: Pick<TrackingRecipient, 'first_likely_human_open_at' | 'tracked' | 'automated_only' | 'first_open_at'> | null): string {
  if (!tracking) return '—';
  if (tracking.first_likely_human_open_at) return formatSendTime(tracking.first_likely_human_open_at);
  return tracking.tracked && tracking.automated_only && tracking.first_open_at ? 'Otomatik' : '—';
}

function columns(joined: boolean, buttons: ReadonlyMap<number, string>, reasons: boolean): DataListColumn<RecipientItem>[] {
  // The open waits for a wide screen (xl), the reason too on a send that is not tracked; until then they sit under the name.
  const openedUnder = (item: RecipientItem) => {
    const text = joined ? openedText(item.tracking) : '—';
    return text === '—' ? null : text;
  };
  const list: DataListColumn<RecipientItem>[] = [
    { id: 'person', width: 'minmax(0,2fr)', header: 'Kişi', cell: (item) => <Person row={item.row} reasons={reasons} reasonsAlways={joined} opened={openedUnder(item)} /> },
    { id: 'status', width: '7.5rem', header: 'Durum', cell: (item) => <RecipientStatusBadge status={recipientShownStatus(item.row)} /> },
  ];
  if (reasons && !joined) list.push({ id: 'reason', width: '13rem', from: 'xl', header: 'Neden', cell: (item) => <RetryBadges row={item.row} /> });
  if (!joined) return list;
  list.push({ id: 'opened', width: '9rem', from: 'xl', header: 'Açtı', cell: (item) => <Quiet>{openedText(item.tracking)}</Quiet> });
  // A mail without buttons, or a backend that does not name them (B-2): no Tıkladı column at all.
  if (buttons.size > 0) {
    list.push({
      id: 'clicked',
      width: 'minmax(0,1.2fr)',
      from: 'xl',
      header: 'Tıkladı',
      cell: (item) => <Quiet>{item.tracking ? clickedButtonsText(item.tracking.clicked_links, buttons) : '—'}</Quiet>,
    });
  }
  return list;
}

/** A tracked send small enough to hold whole: its queue and its tracking rows, joined, filtered and paged here. */
function JoinedRecipients({ send, buttons, onListed }: { send: Send; buttons: ReadonlyMap<number, string>; onListed: OnListed }) {
  const state = useApiLoad(
    async (api: ApiClient, signal: AbortSignal) => {
      const [queue, tracking] = await Promise.all([
        fetchAllRecipients(api, send.id, JOINED_LIMIT, signal),
        fetchTrackingRecipients(api, send.id, { filter: 'all', page: 1 }, signal, JOINED_LIMIT),
      ]);
      const byId = new Map(tracking.items.map((item) => [item.id, item]));
      return queue.items.map((row): RecipientItem => ({ row, tracking: byId.get(row.id) ?? null }));
    },
    `${send.id}:joined:${send.retry_rounds ?? 0}:${send.cancelled_at ?? ''}`,
  );
  const router = useRouter();
  const view = readDetailView(useSearchParams());

  if (state.status === 'loading') return <StateCard loading title="Alıcılar yükleniyor" />;
  // Without the tracking rows the queue alone still lists everyone: 90 days on (410) it says why.
  if (state.status === 'error') return <PagedRecipients send={send} people={false} buttons={new Map()} expired={state.error.status === 410} onListed={onListed} />;

  const items = state.data;
  const filters = detailFilters(send.recipient_counts, view.status, { skipped: skippedCount(send), opens: openCounts(items, buttons), buttons: buttons.size > 0 });
  // A filter the list does not offer (Tıklayan on a mail without buttons) lists everyone.
  const status: DetailFilter = filters.some((filter) => filter.value === view.status) ? view.status : 'all';
  const filtered = items.filter((item) => keptBy(status, item, buttons));
  const lastPage = Math.max(1, Math.ceil(filtered.length / RECIPIENT_PAGE_SIZE));
  const page = Math.min(view.page, lastPage);
  const shown = filtered.slice((page - 1) * RECIPIENT_PAGE_SIZE, page * RECIPIENT_PAGE_SIZE);

  return (
    <RecipientsView<RecipientItem>
      sendId={send.id}
      items={shown}
      getRow={(item) => ({ id: item.row.id, name: item.row.recipient_full_name, email: item.row.recipient_email })}
      columns={columns(true, buttons, showsReasons(send))}
      filter={status}
      filters={filters}
      total={filtered.length}
      page={page}
      pageSize={RECIPIENT_PAGE_SIZE}
      lastPage={lastPage}
      onShow={(next) => router.push(detailHref(send.id, next), { scroll: false })}
      onListed={onListed}
    />
  );
}

/**
 * Any other send: its queue, filtered and paged by the API; for a tracked
 * send's people, the open filters too, from the tracking rows. Whether those
 * are still kept (410 after 90 days) is asked once, with a one-row page.
 */
function PagedRecipients({
  send,
  people,
  buttons,
  expired = false,
  onListed,
}: {
  send: Send;
  people: boolean;
  buttons: ReadonlyMap<number, string>;
  expired?: boolean;
  onListed: OnListed;
}) {
  const asked = readDetailView(useSearchParams());
  const kept = useApiLoad(
    (api, signal) =>
      people ? fetchTrackingRecipients(api, send.id, { filter: 'all', page: 1 }, signal, 1).then(() => true, (error: { status?: number }) => (error?.status === 410 ? false : true)) : Promise.resolve(false),
    `${send.id}:kept:${people}`,
  );
  const gone = expired || (people && kept.status === 'success' && !kept.data);
  const byServer = people && !gone && kept.status === 'success';
  // An open filter the list cannot run (not tracked, gone, not read yet) lists everyone.
  const view: DetailView = tracksOpens(asked.status) && !byServer ? { status: 'all', page: asked.page } : asked;
  const filters = detailFilters(send.recipient_counts, view.status, { skipped: skippedCount(send), byServer, buttons: buttons.size > 0 });
  const offered = filters.some((filter) => filter.value === view.status) ? view : { status: 'all' as const, page: view.page };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {gone ? <ExpiredNote /> : null}
      {tracksOpens(offered.status) ? (
        <TrackingPage send={send} view={{ status: offered.status, page: offered.page }} filters={filters} buttons={buttons} onListed={onListed} />
      ) : (
        <QueuePage send={send} view={offered} filters={filters} onListed={onListed} />
      )}
    </div>
  );
}

/** The queue's page: Tümü, Ulaşmayan, Gönderilmeyen, Sırada, or an older link's status. */
function QueuePage({ send, view, filters, onListed }: { send: Send; view: DetailView; filters: readonly FilterOption[]; onListed: OnListed }) {
  const router = useRouter();
  const status = view.status as Exclude<DetailFilter, TrackingDetailFilter | 'not_opened'>;
  const state = useApiLoad(
    (api, signal) => fetchRecipientPage(api, send.id, { status, page: view.page }, signal, send.recipient_counts),
    `${send.id}:${status}:${view.page}:${send.retry_rounds ?? 0}:${send.cancelled_at ?? ''}`,
  );
  const lastPage =
    state.status === 'success'
      ? knownPageCount({ total: state.data.total, rows: state.data.items.length }, view.page, RECIPIENT_PAGE_SIZE)
      : null;
  // A stale link past the end moves to the last page there is.
  useLastPage(view.page, lastPage, (page) => router.replace(detailHref(send.id, { status, page }), { scroll: false }));

  if (state.status === 'error') {
    return (
      <StateCard icon={AlertTriangle} tone="danger" title="Alıcılar yüklenemedi" description={state.error.message}>
        <Button variant="outline" onClick={() => void state.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return (
    <RecipientsView<RecipientItem>
      sendId={send.id}
      items={state.status === 'success' ? state.data.items.map((row) => ({ row, tracking: null })) : []}
      getRow={(item) => ({ id: item.row.id, name: item.row.recipient_full_name, email: item.row.recipient_email })}
      loading={state.status === 'loading'}
      columns={columns(false, new Map(), showsReasons(send))}
      filter={status}
      filters={filters}
      total={state.status === 'success' ? state.data.total : null}
      page={view.page}
      pageSize={RECIPIENT_PAGE_SIZE}
      lastPage={lastPage ?? 1}
      onShow={(next) => router.push(detailHref(send.id, next), { scroll: false })}
      onListed={onListed}
    />
  );
}

/** An open filter's page from the tracking rows (a send too big to join): who, when they opened, which buttons they pressed. */
function TrackingPage({
  send,
  view,
  filters,
  buttons,
  onListed,
}: {
  send: Send;
  view: Readonly<{ status: TrackingDetailFilter | 'not_opened'; page: number }>;
  filters: readonly FilterOption[];
  buttons: ReadonlyMap<number, string>;
  onListed: OnListed;
}) {
  const router = useRouter();
  const state = useApiLoad(
    (api, signal) => fetchTrackingRecipients(api, send.id, { filter: view.status, page: view.page }, signal),
    `${send.id}:tracking:${view.status}:${view.page}`,
  );
  const lastPage =
    state.status === 'success'
      ? knownPageCount({ total: state.data.total, rows: state.data.items.length }, view.page, TRACKING_PAGE_SIZE)
      : null;
  useLastPage(view.page, lastPage, (page) => router.replace(detailHref(send.id, { status: view.status, page }), { scroll: false }));

  if (state.status === 'error') {
    // Gone since the page asked (410): the queue's list, and the line saying why.
    if (state.error.status === 410) return <PagedRecipients send={send} people={false} buttons={new Map()} expired onListed={onListed} />;
    return (
      <StateCard icon={AlertTriangle} tone="danger" title="Alıcılar yüklenemedi" description={state.error.message}>
        <Button variant="outline" onClick={() => void state.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  const trackingColumns: DataListColumn<TrackingRecipient>[] = [
    {
      id: 'person',
      width: 'minmax(0,2fr)',
      header: 'Kişi',
      cell: (item) => <PersonName name={item.recipient_full_name} email={item.recipient_email} />,
    },
    { id: 'opened', width: '9rem', header: 'Açtı', cell: (item) => <Quiet>{openedText(item)}</Quiet> },
  ];
  if (buttons.size > 0) {
    trackingColumns.push({
      id: 'clicked',
      width: 'minmax(0,1.2fr)',
      from: 'sm',
      header: 'Tıkladı',
      cell: (item) => <Quiet>{clickedButtonsText(item.clicked_links, buttons)}</Quiet>,
    });
  }
  return (
    <RecipientsView<TrackingRecipient>
      sendId={send.id}
      items={state.status === 'success' ? state.data.items : []}
      getRow={(item) => ({ id: item.id, name: item.recipient_full_name, email: item.recipient_email })}
      loading={state.status === 'loading'}
      columns={trackingColumns}
      filter={view.status}
      filters={filters}
      total={state.status === 'success' ? state.data.total : null}
      page={view.page}
      pageSize={TRACKING_PAGE_SIZE}
      lastPage={lastPage ?? 1}
      onShow={(next) => router.push(detailHref(send.id, next), { scroll: false })}
      onListed={onListed}
    />
  );
}

/** A row's name and address, as the queue's rows show them. */
function PersonName({ name: fullName, email }: { name: string; email: string }) {
  const { name, address } = mailRecipientLabel(fullName, email);
  return (
    <span className="flex min-w-0 flex-col xl:flex-row xl:items-baseline xl:gap-2">
      <span className="truncate text-sm font-medium text-foreground">{name}</span>
      {address ? <span className="text-2xs truncate text-subtle-foreground">{address}</span> : null}
    </span>
  );
}

function RecipientsView<T>({
  sendId,
  items,
  getRow,
  loading = false,
  columns: cols,
  filter,
  filters,
  total,
  page,
  pageSize,
  lastPage,
  onShow,
  onListed,
}: {
  sendId: string;
  items: readonly T[];
  getRow: (item: T) => Readonly<{ id: string; name: string; email: string }>;
  loading?: boolean;
  columns: DataListColumn<T>[];
  filter: DetailFilter;
  filters: readonly FilterOption[];
  total: number | null;
  page: number;
  pageSize: number;
  lastPage: number;
  onShow: (view: DetailView) => void;
  onListed: OnListed;
}) {
  const empty = total === 0;
  useEffect(() => onListed({ filter, empty }), [onListed, filter, empty]);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="max-w-full overflow-x-auto [&_button]:whitespace-nowrap">
        <FilterPills aria-label="Gösterilen alıcılar" value={filter} options={filters} onValueChange={(next) => onShow({ status: next, page: 1 })} />
      </div>
      <DataList<T>
        aria-label="Alıcılar"
        rows={items}
        loading={loading}
        columns={cols}
        getRowId={(item) => getRow(item).id}
        rowLabel={(item) => mailRecipientLabel(getRow(item).name, getRow(item).email).name}
        rowHref={(item) => recipientMailHref(sendId, getRow(item).id)}
        empty={{ title: EMPTY_TEXT[filter] }}
      />
      <DataListFooter>
        <span className="tabular-nums" aria-live="polite">
          {shownRange(total, page, items.length, pageSize)}
        </span>
        {lastPage > 1 ? (
          <Pagination aria-label="Alıcı sayfaları" current={page} totalPages={lastPage} onPageChange={(next) => onShow({ status: filter, page: next })} />
        ) : null}
      </DataListFooter>
    </div>
  );
}
