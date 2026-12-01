'use client';

// A tracked send's opens and clicks (hub ticket iletisim-servisi 15b): one
// caveat, the counts, the hours and days after the send, the links, and to
// those who may see them (skynotify:mails:tracking:read; the send's own sender
// only while SkyNotify's switch reopens it, ADR-0074 addendum 2026-11-08) the
// recipients one by one. Everyone else gets the counts only, and the page
// never asks for the people; the sender reads a line saying so. 90 days
// after the last mail went out only the kept totals remain.

import { useState } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { Badge, Button, FilterPills, Notice, Pagination, StateCard } from '@skylab-kulubu/skylcn-ui';
import { AreaChart } from '@skylab-kulubu/skylcn-ui/charts';
import { useConsole } from '@/components/layout/ConsoleContext';
import { FigureLine } from '@/components/common/FigureLine';
import { DataTable } from '@/components/tables/DataTable';
import { useApiLoad, type Query } from '@/lib/api/react';
import { pageCount } from '@/lib/list-view';
import { mailRecipientLabel } from '@/lib/people';
import { formatCount, formatSendTime, type Send } from '@/lib/sends';
import {
  clickedLinksText,
  fetchTrackingRecipients,
  linkLabel,
  noLikelyOpenText,
  recipientBadges,
  SERIES_LABELS,
  seriesHasEvents,
  shareOf,
  skipReasonLabel,
  TRACKING_CAVEAT,
  TRACKING_COUNTS_ONLY_TEXT,
  TRACKING_EXPIRED_TEXT,
  TRACKING_WITHHELD_TEXT,
  TRACKING_FILTERS,
  TRACKING_PAGE_SIZE,
  trackingPeopleView,
  trackingSeries,
  untrackedParts,
  type TrackingAggregate,
  type TrackingFilter,
  type TrackingLinkCounts,
  type TrackingRecipient,
  type TrackingRecipientPage,
  type TrackingSummary,
} from '@/lib/tracking-report';

/**
 * The Açılma ve tıklama tab of a tracked send (SendDetail shows the tab only
 * then). The page loads the summary once: its figures head the page, the rest
 * is here.
 */
export function TrackingSection({ send, summary }: { send: Send; summary: Query<TrackingSummary | null> }) {
  const { roles, user } = useConsole();

  return (
    <section aria-labelledby="tracking-title" className="space-y-4">
      <h2 id="tracking-title" className="sr-only">
        Açılma ve tıklama
      </h2>
      {summary.status === 'loading' ? (
        <StateCard loading title="Takip bilgisi yükleniyor" />
      ) : summary.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title="Takip bilgisi yüklenemedi" description={summary.error.message}>
          <Button variant="outline" onClick={() => void summary.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : summary.data === null || !summary.data.tracking_requested ? (
        <p className="text-sm text-subtle-foreground">Bu gönderim için takip bilgisi yok.</p>
      ) : (
        <TrackingBody
          summary={summary.data}
          people={trackingPeopleView(roles, user.sub, send, summary.data)}
          sendId={send.id}
        />
      )}
    </section>
  );
}

/** The counts, then the recipients one by one, or to the sender of their own send the line that they see the counts only. */
export function TrackingBody({
  summary,
  people,
  sendId,
}: {
  summary: TrackingSummary;
  people: ReturnType<typeof trackingPeopleView>;
  sendId: string;
}) {
  return (
    <>
      <TrackingOverview summary={summary} />
      {people === 'people' ? (
        <TrackingRecipients sendId={sendId} links={summary.report?.clicks_by_link ?? []} />
      ) : people === 'counts_only' ? (
        <TrackingCountsOnly />
      ) : null}
    </>
  );
}

/** In place of the recipients for the sender of their own send. */
export function TrackingCountsOnly() {
  return <p className="text-sm text-subtle-foreground">{TRACKING_COUNTS_ONLY_TEXT}</p>;
}

/** The caveat, the counts, the series and the links; after a year the kept totals only. */
export function TrackingOverview({ summary }: { summary: TrackingSummary }) {
  const report = summary.report;
  if (summary.withheld === true) {
    return (
      <Notice tone="info" aria-label="Açılma ve tıklama">
        {TRACKING_WITHHELD_TEXT}
      </Notice>
    );
  }
  if (summary.retained) {
    return (
      <div className="space-y-4">
        <Notice tone="info" icon={Clock} title="90 gün doldu" aria-label="Kişi bazında kayıt">
          {TRACKING_EXPIRED_TEXT}{' '}
          {report ? 'Aşağıda kişisiz toplamlar var.' : 'Bu gönderimin toplamı yok. 10\'dan az takipli alıcılı gönderimin toplamı 1 yıl sonra silinir.'}
        </Notice>
        {report ? (
          <>
            <TrackingFigures report={report} />
            <TrackingLinks links={report.clicks_by_link} />
          </>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <Notice tone="info" aria-label="Açılma ve tıklama">
        {TRACKING_CAVEAT}
      </Notice>
      {report ? (
        <>
          <TrackingFigures report={report} />
          <TrackingChart report={report} />
          <TrackingLinks links={report.clicks_by_link} />
        </>
      ) : (
        <p className="text-sm text-subtle-foreground">Bu gönderim için takip bilgisi yok.</p>
      )}
    </div>
  );
}

function TrackingFigures({ report }: { report: TrackingAggregate }) {
  const tracked = report.tracked_recipients;
  const untracked = untrackedParts(report.untracked_by_reason);
  const ofTracked = (part: number) => {
    const share = shareOf(part, tracked);
    return share ? `Takip edilenlere oranı: ${share}` : undefined;
  };
  return (
    <FigureLine
      figures={[
        { key: 'tracked', label: 'Takip edilen', value: formatCount(tracked), hint: 'kişi' },
        {
          key: 'untracked',
          label: 'Takip edilmeyen',
          value: formatCount(untracked.total),
          hint: untracked.parts.length > 0 ? untracked.parts.join(' · ') : 'kişi',
        },
        // unique_opens: everyone whose pixel loaded, Apple Mail's and scanners' too; an open inferred from a click is not in it.
        {
          key: 'opens',
          label: 'Açılma (otomatik dahil)',
          value: formatCount(report.unique_opens),
          hint: [ofTracked(report.unique_opens), 'tıklamadan çıkarım hariç'].filter(Boolean).join(' · '),
        },
        ...(report.automated_only_recipients !== undefined
          ? [
              {
                key: 'automated',
                label: 'Yalnız otomatik açılma',
                value: formatCount(report.automated_only_recipients),
                hint: ofTracked(report.automated_only_recipients) ?? 'kişi',
              },
            ]
          : []),
      ]}
    />
  );
}

function TrackingChart({ report }: { report: TrackingAggregate }) {
  const rows = trackingSeries(report.series);
  return (
    <AreaChart
      title="Zaman içinde"
      description="İlk 72 saat saatlik, sonrası günlük. Yalnız sayılar."
      data={seriesHasEvents(rows) ? rows : []}
      x="label"
      xLabel="Zaman"
      series={{
        likely_human_opens: { label: SERIES_LABELS.likely_human_opens },
        automated_opens: { label: SERIES_LABELS.automated_opens },
        likely_human_clicks: { label: SERIES_LABELS.likely_human_clicks },
        automated_clicks: { label: SERIES_LABELS.automated_clicks },
      }}
      palette="categorical"
      formatValue={formatCount}
      emptyMessage="Henüz açılma ya da tıklama görülmedi."
    />
  );
}

function TrackingLinks({ links }: { links: readonly TrackingLinkCounts[] }) {
  return (
    <div className="space-y-1.5">
      <DataTable<TrackingLinkCounts>
        data={[...links].sort((a, b) => a.position - b.position)}
        emptyText="Bu postada takip edilen bağlantı yok."
        columns={[
          { key: 'position', header: 'Bağlantı', render: (position: number) => linkLabel(position) },
          {
            key: 'unique_clickers',
            header: 'Tıklayan kişi',
            render: (value: number) => <span className="tabular-nums">{formatCount(value)}</span>,
          },
          { key: 'clicks', header: 'Tıklama', render: (value: number) => <span className="tabular-nums">{formatCount(value)}</span> },
        ]}
      />
      {links.length > 0 ? <p className="text-2xs text-subtle-foreground">Sıra, bağlantının postadaki yeridir.</p> : null}
    </div>
  );
}

/** The recipients one by one: loaded only for a viewer who may see them. */
function TrackingRecipients({ sendId, links }: { sendId: string; links: readonly TrackingLinkCounts[] }) {
  const [view, setView] = useState<{ filter: TrackingFilter; page: number }>({ filter: 'all', page: 1 });
  const state = useApiLoad(
    (api, signal) => fetchTrackingRecipients(api, sendId, view, signal),
    `${sendId}:${view.filter}:${view.page}`,
  );

  if (state.status === 'error' && state.error.status === 410) {
    return (
      <Notice tone="info" icon={Clock} title="90 gün doldu" aria-label="Kişi bazında kayıt">
        {TRACKING_EXPIRED_TEXT}
      </Notice>
    );
  }
  // The API decides who sees people; a refusal (the switch turned off since
  // the summary was read) leaves the counts and says so.
  if (state.status === 'error' && state.error.status === 403) return <TrackingCountsOnly />;

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium text-secondary-foreground">Kişiler</h3>
      {state.status === 'loading' ? (
        <StateCard loading title="Kişiler yükleniyor" />
      ) : state.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title="Kişiler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <TrackingRecipientsView
          page={state.data}
          links={links}
          filter={view.filter}
          current={view.page}
          onFilterChange={(filter) => setView({ filter, page: 1 })}
          onPageChange={(page) => setView((prev) => ({ ...prev, page }))}
        />
      )}
    </div>
  );
}

const EMPTY_TEXT: Readonly<Record<TrackingFilter, string>> = {
  all: 'Bu gönderimde alıcı yok.',
  opened: 'Açılma görülen alıcı yok.',
  not_opened: 'Herkeste açılma görüldü.',
  clicked: 'Tıklayan alıcı yok.',
  automated_only: 'Yalnız otomatik açılması olan alıcı yok.',
};

export function TrackingRecipientsView({
  page,
  links,
  filter,
  current,
  onFilterChange,
  onPageChange,
}: {
  page: TrackingRecipientPage;
  links: readonly TrackingLinkCounts[];
  filter: TrackingFilter;
  current: number;
  onFilterChange: (filter: TrackingFilter) => void;
  onPageChange: (page: number) => void;
}) {
  const time = (value: string | null) => (value ? formatSendTime(value) : '—');
  return (
    <div className="space-y-2">
      <div className="max-w-full overflow-x-auto">
        <FilterPills aria-label="Gösterilen kişiler" value={filter} options={TRACKING_FILTERS} onValueChange={onFilterChange} />
      </div>
      <DataTable<TrackingRecipient>
        data={[...page.items]}
        emptyText={EMPTY_TEXT[filter]}
        columns={[
          { key: 'recipient_email', header: 'Kişi', render: (_, row) => <Person row={row} /> },
          {
            key: 'first_likely_human_open_at',
            header: 'Açtı',
            render: (value: string | null, row) =>
              value ? (
                <span className="tabular-nums">{time(value)}</span>
              ) : (
                <span className="text-subtle-foreground">{noLikelyOpenText(row)}</span>
              ),
          },
          { key: 'open_count', header: 'Açılma', render: (value: number) => <span className="tabular-nums">{formatCount(value)}</span> },
          {
            key: 'clicked_links',
            header: 'Tıklanan bağlantılar',
            render: (_, row) => (
              <span className="block max-w-[14rem] whitespace-normal">{clickedLinksText(row.clicked_links, links)}</span>
            ),
          },
          { key: 'source_classes', header: 'Kaynak', render: (_, row) => <Marks row={row} /> },
        ]}
      />
      <Pagination
        aria-label="Kişi sayfaları"
        current={current}
        totalPages={pageCount(page.total, TRACKING_PAGE_SIZE)}
        onPageChange={onPageChange}
      />
    </div>
  );
}

function Person({ row }: { row: TrackingRecipient }) {
  const { name, address } = mailRecipientLabel(row.recipient_full_name, row.recipient_email);
  return (
    <span className="flex max-w-[18rem] flex-col">
      <span className="truncate text-secondary-foreground">{name}</span>
      {address ? <span className="text-2xs truncate text-subtle-foreground">{address}</span> : null}
    </span>
  );
}

function Marks({ row }: { row: TrackingRecipient }) {
  if (!row.tracked) {
    return (
      <Badge tone="neutral" size="sm">
        Takip edilmedi: {skipReasonLabel(row.tracking_skip_reason)}
      </Badge>
    );
  }
  const badges = recipientBadges(row);
  if (badges.length === 0) return <span className="text-faint-foreground">—</span>;
  return (
    <span className="flex max-w-[20rem] flex-wrap gap-1 whitespace-normal">
      {badges.map((badge) => (
        <Badge key={badge.key} tone={badge.tone} size="sm">
          {badge.label}
        </Badge>
      ))}
    </span>
  );
}
