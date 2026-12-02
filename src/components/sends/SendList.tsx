'use client';

// The send list: the sends people make on one tab, the mail services and
// Notify send by themselves on the other, narrowed by status, a search, the
// type of a person's send, a date range and whose they are, newest first or
// in another order. The view lives in the address
// (`?kind=system&status=failed&q=…&from=…&to=…&mine=1&sort=open_rate&order=asc&page=2`),
// so the home screen's failed figure, a bookmark and the back button all land on
// the same list. As in Forms, the list keeps to the screen: its rows scroll
// under the header and the paging stays at the foot (from md up).

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import {
  AppShellFill,
  Button,
  DataList,
  DataListFooter,
  DateRangePicker,
  defaultDatePresets,
  FilterPills,
  nextDataListSort,
  Pagination,
  SearchInput,
  Select,
  StateCard,
  type DataListColumn,
  type DateRange,
} from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { NavButton } from '@/components/common/NavButton';
import { sectionLabel } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { knownPageCount } from '@/lib/list-view';
import { sendAccess } from '@/lib/send-form/access';
import { newsAccess, newsSendHref } from '@/lib/news-send';
import {
  audienceLabel,
  composeHref,
  DEFAULT_SEND_SORT,
  fetchSendCount,
  fetchSendPage,
  formatCount,
  formatSendTime,
  KIND_TABS,
  MANUAL_TYPES,
  MAX_SEND_SEARCH,
  peopleLabel,
  reachedLabel,
  readSendListView,
  SEND_PAGE_SIZE,
  SEND_SORTS,
  sendHref,
  sendListFiltered,
  sendListHref,
  sortValue,
  statusFilters,
  templateLabel,
  type Send,
  type SendKindTab,
  type SendListView,
  type SendManualType,
} from '@/lib/sends';
import { useLastPage } from '@/lib/ui/use-last-page';
import { SenderPausedCheck } from './SenderPaused';
import { SendStatusBadge } from './StatusBadge';
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { loadFailureArt } from '@/components/common/load-failure';

const EMPTY_TEXT: Readonly<Record<SendKindTab, string>> = {
  manual: 'Henüz gönderim yok.',
  system: 'Otomatik posta yok.',
};

/** The name, and how many or which address beside it on a wide screen (under it on a narrow one). */
function Line({ title, sub }: { title: string; sub?: string }) {
  return (
    <span className="flex min-w-0 flex-col lg:flex-row lg:items-baseline lg:gap-2">
      <span className="truncate text-sm text-secondary-foreground">{title}</span>
      {sub ? <span className="text-2xs shrink-0 truncate text-subtle-foreground lg:max-w-[50%]">{sub}</span> : null}
    </span>
  );
}

/** Who it went to: a list or a group with how many people, one person with the address. */
function Audience({ send }: { send: Send }) {
  const audience = audienceLabel(send.audience);
  const sub = audience.kind === 'person' && audience.detail ? audience.detail : peopleLabel(send.recipient_counts);
  return <Line title={audience.name} sub={sub} />;
}

function Quiet({ children }: { children: string }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{children}</span>;
}

const COLUMNS: DataListColumn<Send>[] = [
  {
    id: 'send',
    width: 'minmax(0,2fr)',
    header: 'Gönderim',
    // A phone shows this column and the status only: who and when go under the name.
    cell: (send) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium text-foreground">{templateLabel(send)}</span>
        <span className="text-2xs truncate text-subtle-foreground md:hidden">
          {audienceLabel(send.audience).name} · {formatSendTime(send.created_at)}
        </span>
      </span>
    ),
  },
  {
    id: 'audience',
    width: 'minmax(0,1.6fr)',
    from: 'md',
    header: 'Kime',
    cell: (send) => <Audience send={send} />,
  },
  { id: 'status', width: '8rem', header: 'Durum', cell: (send) => <SendStatusBadge status={send.status} /> },
  { id: 'reached', width: '7.5rem', from: 'lg', header: 'Ulaşan', cell: (send) => <Quiet>{reachedLabel(send.recipient_counts)}</Quiet> },
  {
    id: 'created_at',
    width: '9rem',
    from: 'sm',
    header: 'Tarih',
    align: 'end',
    // The page comes sorted from the server: the header asks for the order, it sorts nothing itself.
    sortable: true,
    cell: (send) => <Quiet>{formatSendTime(send.created_at)}</Quiet>,
  },
];

const SENDER_OPTIONS = [
  { value: 'all', label: 'Tüm gönderenler' },
  { value: 'mine', label: 'Benim gönderdiklerim' },
];

/** A calendar day as the address keeps it, from a date the picker gives in the browser's zone. */
function dayOf(date: Date | undefined): string {
  if (!date) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateOf(day: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
}

/** value, once it has stopped changing for a moment: typing asks the server once, not per key. */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function SendList() {
  const router = useRouter();
  // Anyone who can pick a template may compose: what they cannot send goes for approval.
  const { roles, user } = useConsole();
  const canCompose = sendAccess(roles).people;
  const canNews = newsAccess(roles).prepare;
  const view = readSendListView(useSearchParams());
  const viewer = user.sub || null;
  // "Benim gönderdiklerim" needs the viewer's subject; without one there is nothing to pick.
  const showsSender = viewer !== null;
  const showsType = view.kind === 'manual';
  const key = `${view.kind}:${view.type}:${view.status}:${view.q}:${view.from}:${view.to}:${view.mine}`;
  const state = useApiLoad((api, signal) => fetchSendPage(api, view, viewer, signal), `${key}:${sortValue(view.sort)}:${view.page}`);
  const other: SendKindTab = view.kind === 'manual' ? 'system' : 'manual';
  const otherCount = useApiLoad(
    (api, signal) => fetchSendCount(api, { ...view, kind: other, type: 'all' }, viewer, signal),
    `${key}:count`,
  );
  const lastPage =
    state.status === 'success'
      ? knownPageCount({ total: state.data.total, rows: state.data.items.length }, view.page, SEND_PAGE_SIZE)
      : null;

  function show(next: Partial<SendListView>) {
    router.push(sendListHref({ ...view, page: 1, ...next }), { scroll: false });
  }

  // The search box keeps what is typed; the address follows once typing stops.
  const [typed, setTyped] = useState(view.q);
  const settled = useSettled(typed);
  // A search the address changed from outside (the back button, a link, a tab) shows in the box.
  const [addressQ, setAddressQ] = useState(view.q);
  if (view.q !== addressQ) {
    setAddressQ(view.q);
    if (typed.trim() !== view.q) setTyped(view.q);
  }
  useEffect(() => {
    if (settled.trim() !== view.q) router.replace(sendListHref({ ...view, q: settled, page: 1 }), { scroll: false });
    // Only a new settled search moves the address; the view's own changes do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled]);

  // A stale link past the end moves to the last page there is.
  useLastPage(view.page, lastPage, (page) => router.replace(sendListHref({ ...view, page }), { scroll: false }));

  // The range's first day waits in the picker for its last; a whole range, a preset or none moves the address.
  const [pickedRange, setPickedRange] = useState<DateRange | undefined>(undefined);
  function pickRange(range: DateRange | undefined) {
    if (range?.from && !range.to) {
      setPickedRange(range);
      return;
    }
    setPickedRange(undefined);
    show({ from: dayOf(range?.from), to: dayOf(range?.to) });
  }

  const counts: Partial<Record<SendKindTab, number>> = {};
  if (state.status === 'success' && state.data.total !== null) counts[view.kind] = state.data.total;
  if (otherCount.status === 'success' && otherCount.data !== null) counts[other] = otherCount.data;

  const total = state.status === 'success' ? state.data.total : null;
  const first = (view.page - 1) * SEND_PAGE_SIZE + 1;
  const rows = state.status === 'success' ? state.data.items.length : 0;

  return (
    <AppShellFill>
      <PageHeader
        title={sectionLabel('/mail-tasks')}
        actions={
          canCompose || canNews ? (
            <>
              {/* Until the new send's first step offers News (Yeni gönderim), the list keeps its way in. */}
              {canNews ? (
                <NavButton variant="outline" href={newsSendHref('')} className="max-sm:hidden">
                  Haberden gönder
                </NavButton>
              ) : null}
              {canCompose ? (
                <NavButton variant="primary" href={composeHref()}>
                  <Plus aria-hidden />
                  Yeni gönderim
                </NavButton>
              ) : null}
            </>
          ) : undefined
        }
      />

      <SenderPausedCheck />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterPills
          aria-label="Gönderim türü"
          value={view.kind}
          options={KIND_TABS.map((tab) => ({ ...tab, count: counts[tab.value] }))}
          onValueChange={(kind) => show({ kind, type: 'all' })}
        />
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <FilterPills
            aria-label="Durum"
            value={view.status}
            options={statusFilters(view.status)}
            onValueChange={(status) => show({ status })}
          />
          <SearchInput
            value={typed}
            onValueChange={setTyped}
            maxLength={MAX_SEND_SEARCH}
            placeholder="Şablon, liste ya da kişi ara"
            aria-label="Gönderim ara"
            className="w-full sm:w-64"
          />
        </div>
      </div>

      {/* On a phone: Tür and Gönderen side by side, then the dates and the order full width, Temizle last.
          From sm up one line in the written order, the order at its end. */}
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        {showsType ? (
          <Select
            size="sm"
            aria-label="Tür"
            value={view.type}
            options={MANUAL_TYPES}
            onValueChange={(type) => show({ type: type as SendManualType })}
            className={`order-1 w-full sm:order-none sm:w-32 ${showsSender ? '' : 'col-span-2'}`}
          />
        ) : null}
        <DateRangePicker
          size="sm"
          aria-label="Tarih aralığı"
          placeholder="Her tarih"
          value={pickedRange ?? (view.from || view.to ? { from: dateOf(view.from), to: dateOf(view.to) } : undefined)}
          onValueChange={pickRange}
          presets={defaultDatePresets('tr')}
          className="order-3 col-span-2 w-full sm:order-none sm:w-56"
        />
        {showsSender ? (
          <Select
            size="sm"
            aria-label="Gönderen"
            value={view.mine ? 'mine' : 'all'}
            options={SENDER_OPTIONS}
            onValueChange={(sender) => show({ mine: sender === 'mine' })}
            className={`order-2 w-full sm:order-none sm:w-48 ${showsType ? '' : 'col-span-2'}`}
          />
        ) : null}
        {sendListFiltered(view) ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => show({ type: 'all', from: '', to: '', mine: false })}
            className="order-5 col-span-2 justify-self-start sm:order-none"
          >
            Temizle
          </Button>
        ) : null}
        <Select
          size="sm"
          aria-label="Sıralama"
          value={sortValue(view.sort)}
          options={SEND_SORTS.map(({ value, label }) => ({ value, label }))}
          onValueChange={(value) => show({ sort: SEND_SORTS.find((option) => option.value === value)?.sort ?? DEFAULT_SEND_SORT })}
          className="order-4 col-span-2 w-full sm:order-none sm:ml-auto sm:w-48"
        />
      </div>

      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Gönderimler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <DataList<Send>
            fill
            tabIndex={0}
            className={SCROLL_BOX}
            aria-label="Gönderimler"
            rows={state.status === 'success' ? state.data.items : []}
            loading={state.status === 'loading'}
            columns={COLUMNS}
            getRowId={(send) => send.id}
            rowHref={(send) => sendHref(send.id)}
            rowLabel={(send) => templateLabel(send)}
            sort={view.sort.field === 'created_at' ? { field: 'created_at', direction: view.sort.direction } : null}
            onSortChange={(field) => {
              const current = view.sort.field === field ? { field, direction: view.sort.direction } : null;
              const next = nextDataListSort(current, field, 'desc');
              show({ sort: next ? { field: 'created_at', direction: next.direction } : DEFAULT_SEND_SORT });
            }}
            empty={{
              title: sendListFiltered(view) ? 'Süzgece uyan gönderim yok.' : view.q ? 'Aramaya uyan gönderim yok.' : EMPTY_TEXT[view.kind],
            }}
          />
          <DataListFooter>
            {/* Present from the start, so a screen reader hears the count change with the filter. */}
            <span className="tabular-nums" aria-live="polite">
              {total !== null && rows > 0 ? `${formatCount(total)} gönderimden ${formatCount(first)}–${formatCount(first + rows - 1)}` : ''}
            </span>
            {(lastPage ?? 1) > 1 ? (
              <Pagination
                aria-label="Gönderim sayfaları"
                current={view.page}
                totalPages={lastPage ?? 1}
                onPageChange={(page) => router.push(sendListHref({ ...view, page }), { scroll: false })}
              />
            ) : null}
          </DataListFooter>
        </>
      )}
    </AppShellFill>
  );
}
