'use client';

// Gönderimler (hub spec skynotify-frontend-rewrite §8.2): one tool row, the
// sends people make or the mail services send by themselves, all or the ones
// going or with a problem, a search, and Filtreler for the rest (the type of
// a person's send, a date range, whose sends, the order). The filters that
// are on show as chips under it, each one off with a press. The table is the
// one Özet shows: Gönderim, Kime, Durum, Teslim, Tarih.
// The view lives in the address
// (`?kind=system&status=failed&q=…&from=…&to=…&mine=1&sort=open_rate&order=asc&page=2`),
// so Özet's failed figure, a bookmark and the back button all land on the
// same list. As in Forms, the list keeps to the screen: its rows scroll
// under the header and the paging stays at the foot (from md up).

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import {
  ActiveFilters,
  AppShellFill,
  Button,
  DataList,
  DataListFooter,
  DateRangePicker,
  defaultDatePresets,
  FilterButton,
  FilterPills,
  nextDataListSort,
  Pagination,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Select,
  StateCard,
  type ActiveFilter,
  type DataListColumn,
  type DateRange,
} from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { NavButton } from '@/components/common/NavButton';
import { AudienceCell, SEND_COLUMNS } from '@/components/common/send-columns';
import { hasAnyRole, readsLists, requiredRolesFor, sectionLabel } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { knownPageCount } from '@/lib/list-view';
import { listHref } from '@/lib/mailing-lists';
import { sendAccess } from '@/lib/send-form/access';
import { newsAccess, newsSendHref } from '@/lib/news-send';
import {
  audienceLabel,
  composeHref,
  dayLabel,
  DEFAULT_SEND_SORT,
  fetchSendCount,
  fetchSendPage,
  formatCount,
  KIND_TABS,
  MANUAL_TYPES,
  MAX_SEND_SEARCH,
  peopleLabel,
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
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { loadFailureArt } from '@/components/common/load-failure';

const EMPTY_TEXT: Readonly<Record<SendKindTab, string>> = {
  manual: 'Henüz gönderim yok.',
  system: 'Otomatik posta yok.',
};

const SENDER_OPTIONS = [
  { value: 'all', label: 'Tüm gönderenler' },
  { value: 'mine', label: 'Benim gönderdiklerim' },
];

/**
 * Kime with the list's name a link, for one who reads the lists (readsLists,
 * #248): the name alone sits over the row's own link, so the rest of the
 * cell still opens the send.
 */
function ListAudience({ send }: { send: Send }) {
  const audience = audienceLabel(send.audience);
  if (!audience.listId) return <AudienceCell send={send} />;
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <Link
        href={listHref.show(audience.listId)}
        className="relative z-10 flex min-h-6 min-w-6 max-w-full items-center self-start text-sm text-secondary-foreground underline-offset-4 hover:underline"
      >
        <span className="truncate">{audience.name}</span>
      </Link>
      <span className="text-2xs truncate text-subtle-foreground">{peopleLabel(send.recipient_counts)}</span>
    </span>
  );
}

/** The table, with Kime's list a link for one who reads the lists. */
function columnsFor(linkLists: boolean): DataListColumn<Send>[] {
  if (!linkLists) return SEND_COLUMNS;
  return SEND_COLUMNS.map((column) => (column.id === 'audience' ? { ...column, cell: (send: Send) => <ListAudience send={send} /> } : column));
}

/**
 * Whether Kime's list is a link: the viewer reads the lists and the panel's
 * gate opens a list's page for them (lists:read or mails:read since hub
 * ticket 01), so no link lands on "yetkin yok".
 */
function linksLists(roles: readonly string[]): boolean {
  return readsLists(roles) && hasAnyRole(roles, requiredRolesFor(listHref.show('-')));
}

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

/** "Tarih: 1 Kas – 30 Kas", "Tarih: 1 Kas sonrası", "Tarih: 30 Kas öncesi". */
function rangeLabel(from: string, to: string): string {
  if (from && to) return from === to ? `Tarih: ${dayLabel(from)}` : `Tarih: ${dayLabel(from)} – ${dayLabel(to)}`;
  return from ? `Tarih: ${dayLabel(from)} sonrası` : `Tarih: ${dayLabel(to)} öncesi`;
}

/** A control in the Filtreler panel under its name; the control keeps its own accessible name. */
function PanelField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-2xs text-subtle-foreground" aria-hidden>
        {label}
      </span>
      {children}
    </div>
  );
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
  const columns = columnsFor(linksLists(roles));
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

  const sorted = sortValue(view.sort) !== sortValue(DEFAULT_SEND_SORT);
  const active: ActiveFilter[] = [];
  if (showsType && view.type !== 'all') {
    active.push({ key: 'type', label: `Tür: ${MANUAL_TYPES.find((type) => type.value === view.type)?.label ?? view.type}`, onRemove: () => show({ type: 'all' }) });
  }
  if (view.from || view.to) active.push({ key: 'date', label: rangeLabel(view.from, view.to), onRemove: () => show({ from: '', to: '' }) });
  if (view.mine) active.push({ key: 'mine', label: 'Benim gönderdiklerim', onRemove: () => show({ mine: false }) });
  if (sorted) {
    active.push({
      key: 'sort',
      label: `Sıra: ${SEND_SORTS.find((option) => option.value === sortValue(view.sort))?.label ?? ''}`,
      onRemove: () => show({ sort: DEFAULT_SEND_SORT }),
    });
  }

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
              {/* Yeni gönderim offers News on Kime; who cannot open it keeps this way in. */}
              {canNews && !canCompose ? (
                <NavButton variant="outline" href={newsSendHref('')}>
                  Haberden gönder
                </NavButton>
              ) : null}
              {/* On a phone the top bar's Yeni gönderim is the way in; the title keeps its room. */}
              {canCompose ? (
                <NavButton variant="primary" href={composeHref()} className="max-sm:hidden">
                  <Plus aria-hidden />
                  Yeni gönderim
                </NavButton>
              ) : null}
            </>
          ) : undefined
        }
      />

      <SenderPausedCheck />

      <div className="flex flex-wrap items-center gap-2">
        <FilterPills
          aria-label="Gönderim türü"
          value={view.kind}
          options={KIND_TABS.map((tab) => ({ ...tab, count: counts[tab.value] }))}
          onValueChange={(kind) => show({ kind, type: 'all' })}
        />
        <FilterPills aria-label="Durum" value={view.status} options={statusFilters(view.status)} onValueChange={(status) => show({ status })} />
        <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
          <SearchInput
            value={typed}
            onValueChange={setTyped}
            maxLength={MAX_SEND_SEARCH}
            placeholder="Şablon, liste ya da kişi ara"
            aria-label="Gönderim ara"
            className="w-full sm:w-64"
          />
          <Popover>
            <PopoverTrigger render={<FilterButton count={active.length} size="sm" className="shrink-0" />} />
            <PopoverContent align="end" aria-label="Filtreler" className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4">
              {showsType ? (
                <PanelField label="Tür">
                  <Select size="sm" aria-label="Tür" value={view.type} options={MANUAL_TYPES} onValueChange={(type) => show({ type: type as SendManualType })} />
                </PanelField>
              ) : null}
              <PanelField label="Tarih">
                <DateRangePicker
                  size="sm"
                  aria-label="Tarih aralığı"
                  placeholder="Her tarih"
                  value={pickedRange ?? (view.from || view.to ? { from: dateOf(view.from), to: dateOf(view.to) } : undefined)}
                  onValueChange={pickRange}
                  presets={defaultDatePresets('tr')}
                />
              </PanelField>
              {showsSender ? (
                <PanelField label="Gönderen">
                  <Select size="sm" aria-label="Gönderen" value={view.mine ? 'mine' : 'all'} options={SENDER_OPTIONS} onValueChange={(sender) => show({ mine: sender === 'mine' })} />
                </PanelField>
              ) : null}
              <PanelField label="Sıralama">
                <Select
                  size="sm"
                  aria-label="Sıralama"
                  value={sortValue(view.sort)}
                  options={SEND_SORTS.map(({ value, label }) => ({ value, label }))}
                  onValueChange={(value) => show({ sort: SEND_SORTS.find((option) => option.value === value)?.sort ?? DEFAULT_SEND_SORT })}
                />
              </PanelField>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <ActiveFilters filters={active} onClear={() => show({ type: 'all', from: '', to: '', mine: false, sort: DEFAULT_SEND_SORT })} />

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
            columns={columns}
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
              title: sendListFiltered(view) || view.status !== 'all' ? 'Süzgece uyan gönderim yok.' : view.q ? 'Aramaya uyan gönderim yok.' : EMPTY_TEXT[view.kind],
              children:
                canCompose && view.kind === 'manual' && !sendListFiltered(view) && !view.q && view.status === 'all' ? (
                  <NavButton variant="outline" href={composeHref()}>
                    <Plus aria-hidden />
                    Yeni gönderim
                  </NavButton>
                ) : undefined,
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
