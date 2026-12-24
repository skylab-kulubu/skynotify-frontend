'use client';

// The requests for approval (Mail onayı). An approver opens on what waits for
// their decision, then their own requests and everyone's; anyone else sees
// only their own, the ones an approver returned to them first. The tab and
// the page live in the address (`?state=all&mine=true&page=2`); an older link
// to one state (`?state=rejected`) still narrows the list, shown as a filter
// to take off. Five columns at most: what it is about, to whom, who asked
// (when-asked for one's own), how long is left, and its state. One who only
// submits knows the page as Onaya sunduklarım (approvalsLabel): it is their
// home, with a new send at hand. As in Forms, the list keeps to the screen:
// its rows scroll under the header and the paging stays at the foot.

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { Plus, Users } from 'lucide-react';
import { ActiveFilters, AppShellFill, Badge, Button, DataList, DataListFooter, FilterPills, Pagination, SearchInput, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { Audience } from '@/components/sends/Audience';
import { approvalsLabel, seesOwnRequestsOnly } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { MAX_LIST_SEARCH, knownPageCount } from '@/lib/list-view';
import { formatClubTime } from '@/lib/format';
import {
  APPROVAL_FILTER_LABEL,
  APPROVAL_PAGE_SIZE,
  approvalAudience,
  approvalHref,
  approvalListHref,
  approvalSubject,
  approvalTabOf,
  approvalTabs,
  approvalTabView,
  approvedSchedule,
  answerBy,
  deadlineHint,
  effectiveState,
  fetchApprovalPage,
  isWaiting,
  readApprovalListView,
  readsEveryone,
  submitterName,
  waitingCount,
  type ApprovalItem,
  type ApprovalListView,
  type ApprovalTab,
} from '@/lib/mail-approvals/approvals';
import { timePassed } from '@/lib/mail-approvals/plan';
import { NavButton } from '@/components/common/NavButton';
import { TEAM_SEAT_SEND_LABEL } from '@/lib/chrome-breadcrumbs';
import { sendAccess } from '@/lib/send-form/access';
import { composeHref, formatCount, type AudienceLabel } from '@/lib/sends';
import { listHref } from '@/lib/mailing-lists';
import { useLastPage } from '@/lib/ui/use-last-page';
import { useAddressSearch } from '@/lib/ui/use-address-search';
import { ChannelIcons } from '@/components/sends/ChannelIcons';
import { ApprovalStateBadge } from './ApprovalParts';
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { loadFailureArt } from '@/components/common/load-failure';

const EMPTY_TEXT: Readonly<Record<ApprovalTab | 'filtered', string>> = {
  waiting: 'Kararını bekleyen istek yok.',
  mine: 'Henüz isteğin yok.',
  all: 'Henüz onaya sunulan bir şey yok.',
  filtered: 'Bu durumda istek yok.',
};

/** How long a waiting request has left, in a column headed Kalan: "6 gün", "3 saat"; null once it waits for no one. */
function remaining(item: Pick<ApprovalItem, 'state' | 'deadline_at' | 'schedule'>, now: Date): string | null {
  if (!isWaiting(effectiveState(item, now))) return null;
  const hint = deadlineHint(answerBy(item, now), now);
  return hint && !hint.passed ? hint.text.replace(/ kaldı$/, '') : null;
}

export function ApprovalList() {
  const router = useRouter();
  const { access: { can, entry }, setTabTitle } = useConsole();
  const teamSeat = entry === 'team_seat';
  // One who reads the sends (DK, ADMIN, /ROLLER/SKYNOTIFY-MAILS-READ) reads everyone's requests and decides none.
  const approver = can['approval.decide'];
  const viewer = { approver, reader: !approver && can['send.read'] };
  const title = approvalsLabel(can);
  const ownOnly = seesOwnRequestsOnly(can);
  // One who only submits lands here (their home): a new send starts here, as in their menu.
  const canCompose = ownOnly && (sendAccess(can).people || teamSeat);
  const composeLabel = teamSeat ? TEAM_SEAT_SEND_LABEL : 'Yeni gönderim';
  // The address names the page for everyone; one who only submits calls it by their menu's name.
  useEffect(() => {
    if (ownOnly) setTabTitle(title);
  }, [ownOnly, setTabTitle, title]);
  const view = readApprovalListView(useSearchParams(), viewer);
  const tab = approvalTabOf(view, viewer);
  const state = useApiLoad(
    (api, signal) => fetchApprovalPage(api, view, viewer, signal),
    `${viewer.approver}:${viewer.reader}:${view.state}:${view.mine}:${view.q ?? ''}:${view.page}`,
  );
  // What waits for the viewer: an approver's pending requests, anyone else's own returned ones (a reader's count goes on İsteklerim).
  const waiting = useApiLoad((api, signal) => waitingCount(api, viewer, signal), `waiting:${viewer.approver}`);
  const lastPage =
    state.status === 'success'
      ? knownPageCount({ total: state.data.total, rows: state.data.items.length }, view.page, APPROVAL_PAGE_SIZE)
      : null;
  const now = new Date();

  function show(next: ApprovalListView) {
    router.push(approvalListHref(next, viewer), { scroll: false });
  }

  const [typed, setTyped] = useAddressSearch(view.q ?? '', (q) => router.replace(approvalListHref({ ...view, q, page: 1 }, viewer), { scroll: false }));

  // A stale link past the end moves to the last page there is.
  useLastPage(view.page, lastPage, (page) => router.replace(approvalListHref({ ...view, page }, viewer), { scroll: false }));

  const waitingTotal = waiting.status === 'success' ? waiting.data : null;
  // One who reads the sends has no tab of what waits: their own returned requests are counted on İsteklerim.
  const countedTab: ApprovalTab = viewer.reader ? 'mine' : 'waiting';
  const tabs = approvalTabs(viewer).map((option) => (option.value === countedTab && waitingTotal ? { ...option, count: waitingTotal } : option));
  const filtered = tab === null && view.state !== 'all' ? view.state : null;
  const empty = tab === 'all' && !readsEveryone(viewer) ? EMPTY_TEXT.mine : EMPTY_TEXT[tab ?? 'filtered'];

  // A list's name links to its page for one who reads the lists and whom the gate lets in (#248, ticket 01).
  const linkLists = can['list.read'];
  const columns: DataListColumn<ApprovalItem>[] = [
    {
      id: 'subject',
      width: 'minmax(0,2fr)',
      header: 'Konu',
      cell: (item) => <SubjectCell item={item} />,
    },
    {
      id: 'audience',
      width: 'minmax(0,1.5fr)',
      from: 'md',
      header: 'Kime',
      cell: (item) => <AudienceCell audience={approvalAudience(item)} linkLists={linkLists} />,
    },
    readsEveryone(viewer) && tab !== 'mine'
      ? {
          id: 'submitter',
          width: '10rem',
          from: 'lg',
          header: 'İsteyen',
          cell: (item) => <span className="block truncate text-sm text-secondary-foreground">{submitterName(item.submitter)}</span>,
        }
      : {
          id: 'submitted_at',
          width: '10rem',
          from: 'lg',
          header: 'Sunuldu',
          cell: (item) => <span className="block truncate text-sm text-secondary-foreground tabular-nums">{formatClubTime(item.submitted_at)}</span>,
        },
    {
      id: 'remaining',
      width: '6rem',
      from: 'sm',
      header: 'Kalan',
      cell: (item) => {
        const left = remaining(item, now);
        const hint = left ? deadlineHint(answerBy(item, now), now) : null;
        return left ? (
          <span className={`text-sm tabular-nums ${hint?.urgent ? 'text-destructive' : 'text-secondary-foreground'}`}>{left}</span>
        ) : (
          <span className="text-faint-foreground">—</span>
        );
      },
    },
    { id: 'state', width: { base: '8.5rem', sm: '11rem' }, header: 'Durum', cell: (item) => <StateCell item={item} now={now} /> },
  ];

  const total = state.status === 'success' ? state.data.total : null;
  const rows = state.status === 'success' ? state.data.items.length : 0;
  const first = (view.page - 1) * APPROVAL_PAGE_SIZE + 1;

  return (
    <AppShellFill>
      <PageHeader
        title={title}
        actions={
          canCompose ? (
            // On a phone the button is its icon, leaving the title its room.
            <NavButton variant="primary" href={composeHref()} aria-label={composeLabel}>
              <Plus aria-hidden />
              <span className="hidden sm:inline">{composeLabel}</span>
            </NavButton>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <FilterPills<ApprovalTab | 'none'>
          aria-label="Gösterilen istekler"
          value={tab ?? 'none'}
          options={tabs}
          onValueChange={(next) => {
            if (next !== 'none') show({ ...approvalTabView(next, viewer), q: view.q });
          }}
        />
        {filtered ? (
          <ActiveFilters
            filters={[
              {
                key: 'state',
                label: `Durum: ${APPROVAL_FILTER_LABEL[filtered]}`,
                onRemove: () => show({ ...view, state: 'all', page: 1 }),
              },
            ]}
          />
        ) : null}
        <SearchInput
          value={typed}
          onValueChange={setTyped}
          maxLength={MAX_LIST_SEARCH}
          placeholder="Şablon, liste ya da kişi ara"
          aria-label="İstek ara"
          autoComplete="off"
          className="w-full sm:ml-auto sm:w-64"
        />
      </div>

      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="İstekler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <DataList<ApprovalItem>
            fill
            tabIndex={0}
            className={SCROLL_BOX}
            aria-label={title}
            rows={state.status === 'success' ? state.data.items : []}
            loading={state.status === 'loading'}
            columns={columns}
            getRowId={(item) => item.id}
            rowHref={(item) => approvalHref(item.id)}
            rowLabel={(item) => approvalSubject(item)}
            empty={{
              title: view.q ? 'Bu aramaya uyan istek yok.' : empty,
              // The first request starts here for one whose home this is.
              children:
                canCompose && !view.q && tab !== null ? (
                  <NavButton variant="outline" href={composeHref()}>
                    <Plus aria-hidden />
                    {composeLabel}
                  </NavButton>
                ) : undefined,
            }}
          />
          <DataListFooter>
            <span className="tabular-nums" aria-live="polite">
              {total !== null && rows > 0 ? `${formatCount(total)} istekten ${formatCount(first)}–${formatCount(first + rows - 1)}` : ''}
            </span>
            {lastPage && lastPage > 1 ? (
              <Pagination
                aria-label="İstek sayfaları"
                current={view.page}
                totalPages={lastPage}
                onPageChange={(next) => show({ ...view, page: next })}
              />
            ) : null}
          </DataListFooter>
        </>
      )}
    </AppShellFill>
  );
}

/** What it is about: the subject, and under it the template when that says something more. */
function SubjectCell({ item }: { item: ApprovalItem }) {
  const subject = approvalSubject(item);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-sm font-medium text-foreground">{subject}</span>
        <ChannelIcons channels={item.channels} />
      </span>
      {subject !== item.template.name ? <span className="text-2xs truncate text-subtle-foreground">{item.template.name}</span> : null}
    </span>
  );
}

/** The state, and under it a rejection's reason (the requester reads why without opening it) or when it is to go. */
function StateCell({ item, now }: { item: ApprovalItem; now: Date }) {
  const state = effectiveState(item, now);
  const goes = item.schedule && (isWaiting(state) || approvedSchedule(item) === 'scheduled') ? formatClubTime(item.schedule.scheduled_at) : null;
  const reason = item.state === 'rejected' && item.last_event?.kind === 'rejected' ? item.last_event.note : null;
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <ApprovalStateBadge state={state} schedule={item.schedule} />
      {goes ? (
        <span className="text-2xs whitespace-normal text-subtle-foreground tabular-nums">
          {timePassed(item, now) ? `Gidiş zamanı geçti: ${goes}` : `Gidiş ${goes}`}
        </span>
      ) : null}
      {reason ? <span className="text-2xs line-clamp-2 hidden whitespace-normal text-subtle-foreground sm:block">“{reason}”</span> : null}
    </span>
  );
}

/**
 * Kime: a list or group by name, a link to its page when `linkLists` (24 px
 * high and wide, above the row's own link, so the rest of the cell opens the
 * request); anything else as the shared Audience says it.
 */
function AudienceCell({ audience, linkLists }: { audience: AudienceLabel; linkLists: boolean }) {
  if (!audience.listId || !linkLists) return <Audience audience={audience} className="text-sm" />;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm">
      <Users className="h-3.5 w-3.5 shrink-0 text-subtle-foreground" strokeWidth={1.75} aria-hidden />
      <Link
        href={listHref.show(audience.listId)}
        className="hover:text-skylab-300 relative z-10 flex min-h-6 min-w-6 items-center text-secondary-foreground transition-colors"
      >
        <span className="truncate">{audience.name}</span>
      </Link>
      {audience.kind === 'group' ? <Badge tone="warning" size="xs">Harici</Badge> : null}
    </span>
  );
}
