'use client';

// One send: a line saying what went out and to whom, four figures, and tabs.
// Alıcılar (the default) lists each recipient once — who, whether the mail
// reached them, and for a tracked send whether they opened and clicked it; a
// row opens to its details (attempts, error, the mail as sent). Açılma ve
// tıklama holds the chart, the links and the per-person record; İçerik says
// whether the content can be opened and who opened it; Geçmiş what happened
// to the send and who did it. The tab, the filter and the page live in the
// address (`?tab=takip`, `?tab=gecmis`, `?status=failed&page=2`).
// On Alıcılar, as in Forms, the page keeps to the screen: the recipients scroll
// under their header and the paging stays at the foot (from md up).

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Eye, Inbox, SearchX } from 'lucide-react';
import {
  Badge,
  Button,
  DataList,
  DataListFooter,
  FilterPills,
  Pagination,
  StateCard,
  TabsNav,
  type DataListColumn,
} from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { PersonHistoryLink } from '@/components/people/PersonHistoryLink';
import { useConsole } from '@/components/layout/ConsoleContext';
import { readsLists } from '@/lib/access';
import type { ApiClient } from '@/lib/api/client';
import { useApiLoad, type Query } from '@/lib/api/react';
import { readsContentViews } from '@/lib/content-views';
import { knownPageCount } from '@/lib/list-view';
import { listHref } from '@/lib/mailing-lists';
import { useFlashNotice, type NoticeData } from '@/lib/notice';
import { mailRecipientLabel } from '@/lib/people';
import { parkedAttempt } from '@/lib/send-controls';
import { failureClassLabel, rowRetryBadges, uncertainCount } from '@/lib/send-retry';
import {
  audienceLabel,
  contentNote,
  contentOpens,
  fetchAllRecipients,
  fetchRecipientPage,
  fetchSend,
  formatCount,
  formatSendTime,
  noRecipientsNote,
  readRecipientView,
  readSendTab,
  RECIPIENT_PAGE_SIZE,
  recipientFilters,
  recipientNotReached,
  recipientShownStatus,
  recipientStatus,
  SEND_LIST_PATH,
  sendFigures,
  sendHref,
  templateLabel,
  type RecipientFilter,
  type RecipientRow,
  type Send,
  type SendTab,
} from '@/lib/sends';
import {
  clickedLinksText,
  fetchTrackingRecipients,
  fetchTrackingSummary,
  noLikelyOpenText,
  recipientBadges,
  sendTracked,
  shareOf,
  trackingPeopleView,
  type TrackingLinkCounts,
  type TrackingRecipient,
  type TrackingSummary,
} from '@/lib/tracking-report';
import { useLastPage } from '@/lib/ui/use-last-page';
import { RecipientStatusBadge, SendStatusBadge } from './StatusBadge';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { FigureLine, type Figure } from '@/components/common/FigureLine';
import { SentContentDialog } from './SentContentDialog';
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { SendControlBadge, SendControlNotice, SendControls } from './SendControls';
import { TrackingSection } from './TrackingReport';
import { ContentViewsSection } from './ContentViews';
import { SendHistory } from './SendHistory';
import { RetryFailed } from './RetryFailed';
import { loadFailureArt } from '@/components/common/load-failure';

/**
 * A tracked send this small lists its recipients with their opens and clicks
 * in one table: every queue row and every tracking row arrive in one request
 * each (the tracking route pages at 100 at most) and are joined here.
 */
const JOINED_LIMIT = 100;

export function SendDetail({ id }: { id: string }) {
  const send = useApiLoad((api, signal) => fetchSend(api, id, signal), id);
  // The send form leaves one here when it opens a send.
  const [notice, setNotice] = useFlashNotice(sendHref(id));

  if (send.status === 'loading') return <StateCard loading title="Gönderim yükleniyor" />;
  if (send.status === 'error') {
    return send.error.status === 404 ? (
      <StateCard icon={SearchX} title="Gönderim bulunamadı" description="Bu adreste bir gönderim yok.">
        <Link href={SEND_LIST_PATH} className="text-skylab-300 text-sm hover:underline">
          Gönderimlere dön
        </Link>
      </StateCard>
    ) : (
      <StateCard {...loadFailureArt(send.error)} tone="danger" title="Gönderim yüklenemedi" description={send.error.message}>
        <Button variant="outline" onClick={() => void send.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return <SendView send={send.data} notice={notice} onNotice={setNotice} onDismiss={() => setNotice(null)} onChanged={send.reload} />;
}

function SendView({
  send,
  notice,
  onNotice,
  onDismiss,
  onChanged,
}: {
  send: Send;
  notice: NoticeData | null;
  onNotice: (notice: NoticeData) => void;
  onDismiss: () => void;
  onChanged: () => Promise<void>;
}) {
  const { roles, user } = useConsole();
  const tracked = sendTracked(send);
  // One summary for the figures and the tab; an untracked send asks for none.
  const summary = useApiLoad<TrackingSummary | null>(
    (api, signal) => (tracked ? fetchTrackingSummary(api, send.id, signal) : Promise.resolve(null)),
    `${send.id}:${tracked}`,
  );
  const report = summary.status === 'success' && summary.data?.tracking_requested ? summary.data : null;
  const people = report ? trackingPeopleView(roles, user.sub, send, report) : 'none';

  const hasContent = send.content_access !== undefined || readsContentViews(roles);
  // Geçmiş for everyone here: the page itself is for whoever reads sends, as the history is.
  const tabs: SendTab[] = ['recipients', ...(tracked ? (['tracking'] as const) : []), ...(hasContent ? (['content'] as const) : []), 'history'];
  const asked = readSendTab(useSearchParams());
  const wide = useWide();
  const tab = tabs.includes(asked) ? asked : 'recipients';
  const figures = sendFigures(send.recipient_counts);
  const uncertain = uncertainCount(send);
  const joined = people === 'people' && figures.total <= JOINED_LIMIT;
  // Ulaşmayan counts the returned mail too. The queue's status filter cannot
  // list it (it went out: sent), so the figure links to the filter only where
  // the filter shows every one it counts: a joined list, or no returned mail.
  const notReachedListed = joined || !(send.recipient_counts.undelivered ?? 0);
  // The recipients' list takes the height left; the other tabs scroll with the page.
  // One element either way, so a change of tab keeps the page (focus, the controls' state).
  const fill = tab === 'recipients' && figures.total > 0;

  return (
    <div data-slot={fill ? 'app-shell-fill' : undefined} className={fill ? 'flex flex-col gap-5 md:h-full md:min-h-0' : 'space-y-5'}>
      <PageHeader
        title={templateLabel(send)}
        badge={
          <span className="flex items-center gap-1.5">
            <SendStatusBadge status={send.status} />
            <SendControlBadge send={send} />
          </span>
        }
        meta={<SendLine send={send} />}
        actions={<SendControls send={send} onChanged={onChanged} />}
      />

      {notice ? <OutcomeNotice notice={notice} onDismiss={onDismiss} /> : null}

      <SendControlNotice send={send} />

      {/* The failures' retry sits by the figures it changes; on a phone it wraps under them. */}
      <section aria-label="Sayılar" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <FigureLine
          figures={[
            { key: 'reached', label: 'Ulaştı', value: `${formatCount(figures.reached)} / ${formatCount(figures.total)}`, hint: figures.reachedHint },
            ...(tracked
              ? [
                  trackingFigure('opened', 'Açan', summary, (data) => data.unique_likely_human_opens),
                  trackingFigure('clicked', 'Tıklayan', summary, (data) => data.unique_clickers),
                ]
              : []),
            {
              key: 'notReached',
              label: 'Ulaşmayan',
              value: formatCount(figures.notReached),
              hint: [figures.notReachedHint, uncertain > 0 ? `${formatCount(uncertain)} gitmiş olabilir` : undefined].filter(Boolean).join(' · ') || undefined,
              tone: figures.notReached > 0 ? 'bad' : 'idle',
              href: figures.notReached > 0 && notReachedListed && tab === 'recipients' ? sendHref(send.id, { status: 'failed' }) : undefined,
            },
          ]}
        />
        <RetryFailed send={send} onChanged={onChanged} onNotice={onNotice} />
      </section>

      <TabsNav
        aria-label="Gönderim bölümleri"
        activeHref={sendHref(send.id, { tab })}
        items={tabs.map((item) => ({
          href: sendHref(send.id, { tab: item }),
          label: item === 'tracking' && !wide ? 'Takip' : TAB_LABEL[item],
          badge: item === 'recipients' ? <span className="tabular-nums">{formatCount(figures.total)}</span> : undefined,
        }))}
      />

      {tab === 'tracking' ? (
        <TrackingSection send={send} summary={summary} />
      ) : tab === 'content' ? (
        <ContentTab send={send} />
      ) : tab === 'history' ? (
        <SendHistory send={send} />
      ) : (
        <section aria-labelledby="recipients-title" className="flex flex-col md:min-h-0 md:flex-1">
          <h2 id="recipients-title" className="sr-only">
            Alıcılar
          </h2>
          {figures.total === 0 ? (
            <StateCard icon={Inbox} title="Alıcı yok" description={noRecipientsNote(send.created_at)} />
          ) : joined ? (
            <JoinedRecipients send={send} links={report?.report?.clicks_by_link ?? []} />
          ) : (
            <PagedRecipients send={send} />
          )}
        </section>
      )}
    </div>
  );
}

// Tailwind's sm: on a phone "Açılma ve tıklama" reads "Takip", so all four tabs fit the row.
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

const TAB_LABEL: Readonly<Record<SendTab, string>> = {
  recipients: 'Alıcılar',
  tracking: 'Açılma ve tıklama',
  content: 'İçerik',
  history: 'Geçmiş',
};

/** "GECEKODU üyeleri · 24 Kas 14:02": who it went to (a list linked for one who reads lists) and when. */
function SendLine({ send }: { send: Send }) {
  const canReadLists = readsLists(useConsole().roles);
  const audience = audienceLabel(send.audience);
  const name =
    audience.listId && canReadLists ? (
      <Link href={listHref.show(audience.listId)} className="hover:text-skylab-300 transition-colors">
        {audience.name}
      </Link>
    ) : (
      <span>{audience.name}</span>
    );
  return (
    <p className="min-w-0 text-xs break-words text-muted-foreground">
      {name}
      {audience.kind === 'person' && audience.detail && audience.detail !== audience.name ? ` (${audience.detail})` : null}
      {' · '}
      <span className="tabular-nums">{formatSendTime(send.created_at)}</span>
    </p>
  );
}

/** Açan or Tıklayan, with its share of the tracked; a dash while the summary loads or when it has no counts. */
function trackingFigure(
  key: string,
  label: string,
  summary: Query<TrackingSummary | null>,
  part: (report: NonNullable<TrackingSummary['report']>) => number,
): Figure {
  const report = summary.status === 'success' ? summary.data?.report ?? null : null;
  if (!report) return { key, label, value: '—' };
  const value = part(report);
  return { key, label, value: formatCount(value), hint: shareOf(value, report.tracked_recipients) ?? undefined };
}

// ---------------------------------------------------------------------------
// Alıcılar

type RecipientItem = Readonly<{ row: RecipientRow; tracking: TrackingRecipient | null }>;

const EMPTY_TEXT: Readonly<Record<RecipientFilter, string>> = {
  all: 'Bu gönderimde alıcı yok.',
  not_opened: 'Herkes açtı.',
  failed: 'Ulaşmayan alıcı yok.',
  pending: 'Sırada bekleyen alıcı yok.',
  processing: 'Gönderilen alıcı yok.',
  sent: 'Ulaşan alıcı yok.',
};

/** The name, and the address beside it on a wide screen (under it on a narrow one). */
function Person({ row }: { row: RecipientRow }) {
  const { name, address } = mailRecipientLabel(row.recipient_full_name, row.recipient_email);
  return (
    <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
      <span className="truncate text-sm font-medium text-foreground">{name}</span>
      {address ? <span className="text-2xs truncate text-subtle-foreground">{address}</span> : null}
    </span>
  );
}

function Quiet({ children }: { children: string }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{children}</span>;
}

/** A failed row's reason and its retries by hand, as badges. */
function RetryBadges({ row }: { row: RecipientRow }) {
  const badges = rowRetryBadges(row);
  if (badges.length === 0) return <Quiet>—</Quiet>;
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

/** Whether the list has a Neden column: a send with failures, or one retried by hand. */
function showsReasons(send: Send): boolean {
  return send.failures !== undefined && (send.recipient_counts.failed > 0 || (send.retry_rounds ?? 0) > 0);
}

function columns(joined: boolean, links: readonly TrackingLinkCounts[], reasons = false): DataListColumn<RecipientItem>[] {
  const base: DataListColumn<RecipientItem>[] = [
    { id: 'person', width: 'minmax(0,2fr)', header: 'Kişi', cell: (item) => <Person row={item.row} /> },
    { id: 'status', width: '7.5rem', header: 'Durum', cell: (item) => <RecipientStatusBadge status={recipientShownStatus(item.row)} /> },
  ];
  // Beside the opens and clicks, the reason waits for a wider screen; the row's panel says it on any.
  if (reasons) base.push({ id: 'reason', width: '13rem', from: joined ? 'lg' : 'sm', header: 'Neden', cell: (item) => <RetryBadges row={item.row} /> });
  if (!joined) return base;
  return [
    ...base,
    {
      id: 'opened',
      width: '9rem',
      from: 'sm',
      header: 'Açtı',
      cell: (item) => <Quiet>{openedText(item.tracking)}</Quiet>,
    },
    {
      id: 'clicked',
      width: '9rem',
      from: 'md',
      header: 'Tıkladı',
      cell: (item) => <Quiet>{item.tracking ? clickedText(item.tracking, links) : '—'}</Quiet>,
    },
  ];
}

function openedText(tracking: TrackingRecipient | null): string {
  if (!tracking) return '—';
  if (tracking.first_likely_human_open_at) return formatSendTime(tracking.first_likely_human_open_at);
  return tracking.tracked && tracking.automated_only && tracking.first_open_at ? 'Otomatik' : '—';
}

function clickedText(tracking: TrackingRecipient, links: readonly TrackingLinkCounts[]): string {
  const count = tracking.clicked_links.length;
  if (count === 0) return '—';
  return links.length > 1 ? `${formatCount(count)} bağlantı` : clickedLinksText(tracking.clicked_links, links).replace(/ \(\d+\)$/, '');
}

/** A tracked send small enough to hold whole: its queue and its tracking rows, joined, filtered and paged here. */
function JoinedRecipients({ send, links }: { send: Send; links: readonly TrackingLinkCounts[] }) {
  const state = useApiLoad(
    async (api: ApiClient, signal: AbortSignal) => {
      const [queue, tracking] = await Promise.all([
        fetchAllRecipients(api, send.id, JOINED_LIMIT, signal),
        fetchTrackingRecipients(api, send.id, { filter: 'all', page: 1 }, signal, JOINED_LIMIT),
      ]);
      const byId = new Map(tracking.items.map((item) => [item.id, item]));
      return queue.items.map((row): RecipientItem => ({ row, tracking: byId.get(row.id) ?? null }));
    },
    `${send.id}:joined:${send.retry_rounds ?? 0}`,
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
      columns={columns(true, links, showsReasons(send))}
      links={links}
      filter={view.status}
      filters={recipientFilters(send.recipient_counts, view.status, notOpened.length)}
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
    `${send.id}:${status}:${view.page}:${send.retry_rounds ?? 0}`,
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
      columns={columns(false, [], showsReasons(send))}
      links={[]}
      filter={status}
      filters={recipientFilters(send.recipient_counts, status)}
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
  links,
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
  links: readonly TrackingLinkCounts[];
  filter: RecipientFilter;
  filters: ReturnType<typeof recipientFilters>;
  total: number | null;
  page: number;
  lastPage: number;
  onShow: (view: { status: RecipientFilter; page: number }) => void;
}) {
  const canOpen = contentOpens(send.content_access);
  const [opened, setOpened] = useState<{ rowId: string; recipient: string } | null>(null);
  const first = (page - 1) * RECIPIENT_PAGE_SIZE + 1;

  return (
    <div className="flex flex-col gap-3 md:min-h-0 md:flex-1">
      <div className="max-w-full shrink-0 overflow-x-auto">
        <FilterPills
          aria-label="Gösterilen alıcılar"
          value={filter}
          options={filters}
          onValueChange={(next) => onShow({ status: next, page: 1 })}
        />
      </div>
      <DataList<RecipientItem>
        fill
        tabIndex={0}
        className={SCROLL_BOX}
        aria-label="Alıcılar"
        rows={items}
        loading={loading}
        columns={cols}
        getRowId={(item) => item.row.id}
        rowLabel={(item) => mailRecipientLabel(item.row.recipient_full_name, item.row.recipient_email).name}
        renderPanel={(item) => (
          <RecipientPanel
            item={item}
            links={links}
            canOpen={canOpen}
            onOpen={() =>
              setOpened({ rowId: item.row.id, recipient: mailRecipientLabel(item.row.recipient_full_name, item.row.recipient_email).name })
            }
          />
        )}
        empty={{ title: EMPTY_TEXT[filter] }}
      />
      <DataListFooter>
        <span className="tabular-nums" aria-live="polite">
          {total !== null && items.length > 0
            ? `${formatCount(total)} kişiden ${formatCount(first)}–${formatCount(first + items.length - 1)}`
            : ''}
        </span>
        {lastPage > 1 ? (
          <Pagination aria-label="Alıcı sayfaları" current={page} totalPages={lastPage} onPageChange={(next) => onShow({ status: filter, page: next })} />
        ) : null}
      </DataListFooter>
      {opened ? (
        <SentContentDialog sendId={send.id} rowId={opened.rowId} recipient={opened.recipient} onClose={() => setOpened(null)} />
      ) : null}
    </div>
  );
}

/** What a recipient's row opens to: the mailer's attempts and error, how the mail was opened, the mail itself. */
function RecipientPanel({
  item,
  links,
  canOpen,
  onOpen,
}: {
  item: RecipientItem;
  links: readonly TrackingLinkCounts[];
  canOpen: boolean;
  onOpen: () => void;
}) {
  const { row, tracking } = item;
  const { name, address } = mailRecipientLabel(row.recipient_full_name, row.recipient_email);
  const retrying = recipientStatus(row.status) === 'pending' && row.attempts > 0 && row.next_attempt_at && !parkedAttempt(row.next_attempt_at);
  const facts: Array<[string, string]> = [];
  if (address) facts.push(['Adres', address]);
  if (row.attempts > 1 || retrying) facts.push(['Deneme', `${row.attempts}${retrying ? ` · sonraki: ${formatSendTime(row.next_attempt_at)}` : ''}`]);
  if (row.undelivered) facts.push(['Not', 'Gönderildi, ama adres yok diye geri döndü.']);
  const reason = recipientStatus(row.status) === 'failed' ? failureClassLabel(row.failure_class) : null;
  if (reason) facts.push(['Neden', reason]);
  if ((row.manual_retries ?? 0) > 0) facts.push(['Yeniden denendi', `${formatCount(row.manual_retries ?? 0)} kez`]);
  if (row.last_failure && !row.error) facts.push(['Önceki hata', row.last_failure]);
  if (tracking) {
    facts.push(['Açılma', tracking.first_likely_human_open_at ? formatSendTime(tracking.first_likely_human_open_at) : noLikelyOpenText(tracking)]);
    if (tracking.clicked_links.length > 0) facts.push(['Tıklanan', clickedLinksText(tracking.clicked_links, links)]);
  }
  const badges = tracking ? recipientBadges(tracking) : [];

  return (
    <div className="space-y-3 px-1 py-2">
      {facts.length > 0 ? (
        <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-[auto_1fr]">
          {facts.map(([term, value]) => (
            <div key={term} className="contents">
              <dt className="text-subtle-foreground">{term}</dt>
              <dd className="min-w-0 break-words text-secondary-foreground tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {row.error ? <p className="text-xs break-words text-destructive">{row.error}</p> : null}
      {badges.length > 0 ? (
        <span className="flex flex-wrap gap-1">
          {badges.map((badge) => (
            <Badge key={badge.key} tone={badge.tone} size="sm">
              {badge.label}
            </Badge>
          ))}
        </span>
      ) : null}
      <span className="flex flex-wrap gap-2 empty:hidden">
        {canOpen ? (
          <Button variant="outline" size="sm" aria-label={`${name}: içeriği gör`} onClick={onOpen}>
            Postayı gör
          </Button>
        ) : null}
        <PersonHistoryLink email={row.recipient_email} />
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// İçerik

/** Whether the content can be opened, the first recipient's mail a press away, and to the holder of audit:read who opened it. */
function ContentTab({ send }: { send: Send }) {
  const note = contentNote(send);
  return (
    <section aria-labelledby="content-title" className="space-y-5">
      <h2 id="content-title" className="sr-only">
        İçerik
      </h2>
      {note ? (
        <p role="note" aria-label="İçerik" className="max-w-prose text-sm text-secondary-foreground">
          {note.text}
        </p>
      ) : null}
      {contentOpens(send.content_access) ? <FirstMail send={send} /> : null}
      <ContentViewsSection send={send} />
    </section>
  );
}

/** Opens the mail as the first recipient got it: every recipient's is the same but for their name. */
function FirstMail({ send }: { send: Send }) {
  const first = useApiLoad((api, signal) => fetchAllRecipients(api, send.id, 1, signal), `${send.id}:first`);
  const [open, setOpen] = useState(false);
  const row = first.status === 'success' ? first.data.items[0] : undefined;
  if (!row) return null;
  const { name } = mailRecipientLabel(row.recipient_full_name, row.recipient_email);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Eye aria-hidden />
        Postayı gör
      </Button>
      {open ? <SentContentDialog sendId={send.id} rowId={row.id} recipient={name} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
