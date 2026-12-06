'use client';

// A send's recipients (hub spec skynotify-frontend-rewrite §8.3, ticket 04):
// one table, each person once. The whole row is a link to that person's mail
// (Posta takibi, §8.3b), where everything about it is: attempts, the error,
// opens and clicks, the mail as sent, Kişi geçmişi. Columns: who, whether the
// mail reached them, why not (a send with failures), and for a tracked send
// whether they opened it and which of the mail's buttons they pressed (only a
// mail with buttons, and only once the backend names them, B-2). A tracked
// send small enough is joined with its tracking rows and filtered here; any
// other is filtered and paged by the API. The filter and the page live in the
// address, so coming back from a person's mail keeps them.

import { useRouter, useSearchParams } from 'next/navigation';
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
  readRecipientView,
  RECIPIENT_PAGE_SIZE,
  recipientMailHref,
  recipientNotReached,
  recipientShownStatus,
  recipientStatus,
  sendHref,
  type RecipientFilter,
  type RecipientRow,
  type Send,
} from '@/lib/sends';
import { fetchTrackingRecipients, type TrackingRecipient } from '@/lib/tracking-report';
import { useLastPage } from '@/lib/ui/use-last-page';
import { RecipientStatusBadge } from './StatusBadge';
import { clickedButtonsText, detailFilters, showsReasons, shownRange, type FilterOption } from './send-detail';

/**
 * A tracked send this small lists its recipients with their opens and clicks
 * in one table: every queue row and every tracking row arrive in one request
 * each (the tracking route pages at 100 at most) and are joined here.
 */
export const JOINED_LIMIT = 100;

type RecipientItem = Readonly<{ row: RecipientRow; tracking: TrackingRecipient | null }>;

const EMPTY_TEXT: Readonly<Record<RecipientFilter, string>> = {
  all: 'Bu gönderimde alıcı yok.',
  not_opened: 'Herkes açtı.',
  failed: 'Ulaşmayan alıcı yok.',
  pending: 'Sırada bekleyen alıcı yok.',
  processing: 'Gönderilen alıcı yok.',
  sent: 'Ulaşan alıcı yok.',
};

/**
 * The recipients: joined with their opens (`joined`, a tracked send of at
 * most JOINED_LIMIT whose people the viewer reads) or paged by the API.
 * `buttons` names the mail's own buttons by link id; empty, no Tıkladı column.
 */
export function SendRecipients({ send, joined, buttons }: { send: Send; joined: boolean; buttons: ReadonlyMap<number, string> }) {
  return joined ? <JoinedRecipients send={send} buttons={buttons} /> : <PagedRecipients send={send} />;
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
function Person({ row, reasonsUntil }: { row: RecipientRow; reasonsUntil: 'sm' | 'lg' | null }) {
  const { name, address } = mailRecipientLabel(row.recipient_full_name, row.recipient_email);
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
        <span className="truncate text-sm font-medium text-foreground">{name}</span>
        {address ? <span className="text-2xs truncate text-subtle-foreground">{address}</span> : null}
      </span>
      {reasonsUntil ? (
        <span className={reasonsUntil === 'sm' ? 'sm:hidden' : 'lg:hidden'}>
          <RetryBadges row={row} dash={false} />
        </span>
      ) : null}
    </span>
  );
}

function openedText(tracking: TrackingRecipient | null): string {
  if (!tracking) return '—';
  if (tracking.first_likely_human_open_at) return formatSendTime(tracking.first_likely_human_open_at);
  return tracking.tracked && tracking.automated_only && tracking.first_open_at ? 'Otomatik' : '—';
}

function columns(joined: boolean, buttons: ReadonlyMap<number, string>, reasons: boolean): DataListColumn<RecipientItem>[] {
  // Beside the opens and clicks the reason waits for a wider screen; until then it sits under the name.
  const reasonsFrom = joined ? 'lg' : 'sm';
  const list: DataListColumn<RecipientItem>[] = [
    { id: 'person', width: 'minmax(0,2fr)', header: 'Kişi', cell: (item) => <Person row={item.row} reasonsUntil={reasons ? reasonsFrom : null} /> },
    { id: 'status', width: '7.5rem', header: 'Durum', cell: (item) => <RecipientStatusBadge status={recipientShownStatus(item.row)} /> },
  ];
  if (reasons) list.push({ id: 'reason', width: '13rem', from: reasonsFrom, header: 'Neden', cell: (item) => <RetryBadges row={item.row} /> });
  if (!joined) return list;
  list.push({ id: 'opened', width: '9rem', from: 'sm', header: 'Açtı', cell: (item) => <Quiet>{openedText(item.tracking)}</Quiet> });
  // A mail without buttons, or a backend that does not name them (B-2): no Tıkladı column at all.
  if (buttons.size > 0) {
    list.push({
      id: 'clicked',
      width: 'minmax(0,1.2fr)',
      from: 'md',
      header: 'Tıkladı',
      cell: (item) => <Quiet>{item.tracking ? clickedButtonsText(item.tracking.clicked_links, buttons) : '—'}</Quiet>,
    });
  }
  return list;
}

/** A tracked send small enough to hold whole: its queue and its tracking rows, joined, filtered and paged here. */
function JoinedRecipients({ send, buttons }: { send: Send; buttons: ReadonlyMap<number, string> }) {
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
  const view = readRecipientView(useSearchParams());

  if (state.status === 'loading') return <StateCard loading title="Alıcılar yükleniyor" />;
  // Without the tracking rows (a refusal since the summary was read), the queue alone still lists everyone.
  if (state.status === 'error') return <PagedRecipients send={send} />;

  const items = state.data;
  const notOpened = items.filter((item) => item.tracking?.tracked && !item.tracking.first_open_at && !item.tracking.first_likely_human_open_at);
  const filtered =
    view.status === 'all'
      ? items
      : view.status === 'not_opened'
        ? notOpened
        : view.status === 'failed'
          ? items.filter((item) => recipientNotReached(item.row))
          : items.filter((item) => recipientStatus(item.row.status) === view.status);
  const lastPage = Math.max(1, Math.ceil(filtered.length / RECIPIENT_PAGE_SIZE));
  const page = Math.min(view.page, lastPage);
  const shown = filtered.slice((page - 1) * RECIPIENT_PAGE_SIZE, page * RECIPIENT_PAGE_SIZE);

  return (
    <RecipientsView
      send={send}
      items={shown}
      columns={columns(true, buttons, showsReasons(send))}
      filter={view.status}
      filters={detailFilters(send.recipient_counts, view.status, notOpened.length)}
      total={filtered.length}
      page={page}
      lastPage={lastPage}
      onShow={(next) => router.push(sendHref(send.id, next), { scroll: false })}
    />
  );
}

/** Any other send: its queue, filtered and paged by the API. */
function PagedRecipients({ send }: { send: Send }) {
  const router = useRouter();
  const view = readRecipientView(useSearchParams());
  // Açmayan needs the tracking rows; without them it lists everyone.
  const status = view.status === 'not_opened' ? 'all' : view.status;
  const state = useApiLoad(
    (api, signal) => fetchRecipientPage(api, send.id, { status, page: view.page }, signal),
    `${send.id}:${status}:${view.page}:${send.retry_rounds ?? 0}:${send.cancelled_at ?? ''}`,
  );
  const lastPage =
    state.status === 'success'
      ? knownPageCount({ total: state.data.total, rows: state.data.items.length }, view.page, RECIPIENT_PAGE_SIZE)
      : null;
  // A stale link past the end moves to the last page there is.
  useLastPage(view.page, lastPage, (page) => router.replace(sendHref(send.id, { status, page }), { scroll: false }));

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
    <RecipientsView
      send={send}
      items={state.status === 'success' ? state.data.items.map((row) => ({ row, tracking: null })) : []}
      loading={state.status === 'loading'}
      columns={columns(false, new Map(), showsReasons(send))}
      filter={status}
      filters={detailFilters(send.recipient_counts, status)}
      total={state.status === 'success' ? state.data.total : null}
      page={view.page}
      lastPage={lastPage ?? 1}
      onShow={(next) => router.push(sendHref(send.id, next), { scroll: false })}
    />
  );
}

function RecipientsView({
  send,
  items,
  loading = false,
  columns: cols,
  filter,
  filters,
  total,
  page,
  lastPage,
  onShow,
}: {
  send: Send;
  items: readonly RecipientItem[];
  loading?: boolean;
  columns: DataListColumn<RecipientItem>[];
  filter: RecipientFilter;
  filters: readonly FilterOption[];
  total: number | null;
  page: number;
  lastPage: number;
  onShow: (view: { status: RecipientFilter; page: number }) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="max-w-full overflow-x-auto">
        <FilterPills aria-label="Gösterilen alıcılar" value={filter} options={filters} onValueChange={(next) => onShow({ status: next, page: 1 })} />
      </div>
      <DataList<RecipientItem>
        aria-label="Alıcılar"
        rows={items}
        loading={loading}
        columns={cols}
        getRowId={(item) => item.row.id}
        rowLabel={(item) => mailRecipientLabel(item.row.recipient_full_name, item.row.recipient_email).name}
        rowHref={(item) => recipientMailHref(send.id, item.row.id)}
        empty={{ title: EMPTY_TEXT[filter] }}
      />
      <DataListFooter>
        <span className="tabular-nums" aria-live="polite">
          {shownRange(total, page, items.length, RECIPIENT_PAGE_SIZE)}
        </span>
        {lastPage > 1 ? (
          <Pagination aria-label="Alıcı sayfaları" current={page} totalPages={lastPage} onPageChange={(next) => onShow({ status: filter, page: next })} />
        ) : null}
      </DataListFooter>
    </div>
  );
}
