'use client';

// The requests for approval (ticket 20). An approver opens on what waits for
// their decision, then their own requests and everyone's; anyone else sees
// only their own, the ones an approver returned to them first. The tab and
// the page live in the address (`?state=all&mine=true&page=2`); an older link
// to one state (`?state=rejected`) still narrows the list, shown as a filter
// to take off. Five columns at most: what it is about, to whom, who asked
// (when-asked for one's own), how long is left, and its state.

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { ActiveFilters, Button, DataList, FilterPills, Pagination, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { Audience } from '@/components/sends/Audience';
import { isApprover } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { knownPageCount } from '@/lib/list-view';
import { formatClubTime } from '@/lib/format';
import {
  APPROVAL_FILTER_LABEL,
  APPROVAL_PAGE_SIZE,
  approvalAudience,
  approvalHref,
  approvalListHref,
  approvalListTitle,
  approvalSubject,
  approvalTabOf,
  approvalTabs,
  approvalTabView,
  deadlineHint,
  effectiveState,
  fetchApprovalPage,
  isWaiting,
  readApprovalListView,
  submitterName,
  waitingCount,
  type ApprovalItem,
  type ApprovalListView,
  type ApprovalTab,
} from '@/lib/mail-approvals/approvals';
import { useLastPage } from '@/lib/ui/use-last-page';
import { ApprovalStateBadge } from './ApprovalParts';
import { loadFailureArt } from '@/components/common/load-failure';

const EMPTY_TEXT: Readonly<Record<ApprovalTab | 'filtered', string>> = {
  waiting: 'Kararını bekleyen istek yok.',
  mine: 'Henüz onaya bir şey sunmadın.',
  all: 'Henüz onaya sunulan bir şey yok.',
  filtered: 'Bu durumda istek yok.',
};

/** How long a waiting request has left, in a column headed Kalan: "6 gün", "3 saat"; null once it waits for no one. */
function remaining(item: Pick<ApprovalItem, 'state' | 'deadline_at'>, now: Date): string | null {
  if (!isWaiting(effectiveState(item, now))) return null;
  const hint = deadlineHint(item.deadline_at, now);
  return hint && !hint.passed ? hint.text.replace(/ kaldı$/, '') : null;
}

export function ApprovalList() {
  const router = useRouter();
  const { roles } = useConsole();
  const viewer = { approver: isApprover(roles) };
  const view = readApprovalListView(useSearchParams(), viewer);
  const tab = approvalTabOf(view, viewer);
  const state = useApiLoad(
    (api, signal) => fetchApprovalPage(api, view, viewer, signal),
    `${viewer.approver}:${view.state}:${view.mine}:${view.page}`,
  );
  const waiting = useApiLoad((api, signal) => waitingCount(api, viewer, signal), `waiting:${viewer.approver}`);
  const lastPage =
    state.status === 'success'
      ? knownPageCount({ total: state.data.total, rows: state.data.items.length }, view.page, APPROVAL_PAGE_SIZE)
      : null;
  const now = new Date();

  function show(next: ApprovalListView) {
    router.push(approvalListHref(next, viewer), { scroll: false });
  }

  // A stale link past the end moves to the last page there is.
  useLastPage(view.page, lastPage, (page) => router.replace(approvalListHref({ ...view, page }, viewer), { scroll: false }));

  const waitingTotal = waiting.status === 'success' ? waiting.data : null;
  const tabs = approvalTabs(viewer).map((option) =>
    option.value === 'waiting' && waitingTotal ? { ...option, count: waitingTotal } : option,
  );
  const filtered = tab === null && view.state !== 'all' ? view.state : null;
  const empty = tab === 'all' && !viewer.approver ? EMPTY_TEXT.mine : EMPTY_TEXT[tab ?? 'filtered'];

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
      interactive: true,
      cell: (item) => <Audience audience={approvalAudience(item)} className="text-sm" />,
    },
    viewer.approver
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
        const hint = left ? deadlineHint(item.deadline_at, now) : null;
        return left ? (
          <span className={`text-sm tabular-nums ${hint?.urgent ? 'text-warning' : 'text-secondary-foreground'}`}>{left}</span>
        ) : (
          <span className="text-faint-foreground">—</span>
        );
      },
    },
    { id: 'state', width: { base: '8.5rem', sm: '11rem' }, header: 'Durum', cell: (item) => <StateCell item={item} now={now} /> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title={approvalListTitle(viewer)} />

      <div className="flex flex-wrap items-center gap-2">
        <FilterPills<ApprovalTab | 'none'>
          aria-label="Gösterilen istekler"
          value={tab ?? 'none'}
          options={tabs}
          onValueChange={(next) => {
            if (next !== 'none') show(approvalTabView(next, viewer));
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
      </div>

      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="İstekler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <div className="space-y-2">
          <DataList<ApprovalItem>
            aria-label={approvalListTitle(viewer)}
            rows={state.status === 'success' ? state.data.items : []}
            loading={state.status === 'loading'}
            columns={columns}
            getRowId={(item) => item.id}
            rowHref={(item) => approvalHref(item.id)}
            rowLabel={(item) => approvalSubject(item)}
            empty={{ title: empty }}
          />
          {lastPage && lastPage > 1 ? (
            <Pagination
              aria-label="İstek sayfaları"
              current={view.page}
              totalPages={lastPage}
              onPageChange={(next) => show({ ...view, page: next })}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

/** What it is about: the subject, and under it the template when that says something more. */
function SubjectCell({ item }: { item: ApprovalItem }) {
  const subject = approvalSubject(item);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-sm font-medium text-foreground">{subject}</span>
      {subject !== item.template.name ? <span className="text-2xs truncate text-subtle-foreground">{item.template.name}</span> : null}
    </span>
  );
}

/** The state, and a rejection's reason under it: the requester reads why without opening it. */
function StateCell({ item, now }: { item: ApprovalItem; now: Date }) {
  const reason = item.state === 'rejected' && item.last_event?.kind === 'rejected' ? item.last_event.note : null;
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <ApprovalStateBadge state={effectiveState(item, now)} />
      {reason ? <span className="text-2xs line-clamp-2 hidden whitespace-normal text-subtle-foreground sm:block">“{reason}”</span> : null}
    </span>
  );
}

/** One request as the home screen lists it: what it is about, its state, to whom and how long is left. */
export function ApprovalRow({ item, now }: { item: ApprovalItem; now: Date }) {
  const href = approvalHref(item.id);
  const left = remaining(item, now);
  return (
    <li className="group/row relative transition-colors hover:bg-accent">
      {/* The whole row opens the request; the links inside it sit above this one. */}
      <Link href={href} className="absolute inset-0 z-0" aria-hidden tabIndex={-1} />
      <div className="flex items-start gap-3 px-3.5 py-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-3">
            <Link href={href} className="relative z-10 min-w-0 truncate text-sm font-medium text-secondary-foreground group-hover/row:text-foreground-strong">
              {approvalSubject(item)}
            </Link>
            <span className="shrink-0">
              <ApprovalStateBadge state={effectiveState(item, now)} />
            </span>
          </div>
          <Audience audience={approvalAudience(item)} className="text-xs" />
          <p className="text-2xs text-subtle-foreground tabular-nums">
            {formatClubTime(item.submitted_at)}
            {left ? ` · ${left} kaldı` : ''}
          </p>
        </div>
        <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-faint-foreground group-hover/row:text-muted-foreground" aria-hidden />
      </div>
    </li>
  );
}
