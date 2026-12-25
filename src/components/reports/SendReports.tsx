'use client';

// Raporlar: the sends side by side, each with what came of it: delivered,
// opened, clicked, unsubscribed, refused for good. A small strip over the
// table adds them up. The kind, the template and the days live in the address
// (`?kind=single&template=<id>&from=…&to=…&sort=open_rate&order=asc&page=2`),
// and the CSV file has the same ones. As in Gönderimler, the rows scroll under
// the header and the paging stays at the foot (from md up).

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ActiveFilters,
  AppShellFill,
  Button,
  Combobox,
  DataList,
  DataListFooter,
  DateRangePicker,
  defaultDatePresets,
  FilterPills,
  nextDataListSort,
  Pagination,
  Select,
  StateCard,
  type ActiveFilter,
  type DateRange,
} from '@skylab-kulubu/skylcn-ui';
import { DownloadCsv } from '@/components/common/DownloadCsv';
import { FigureStrip } from '@/components/common/FigureStrip';
import { loadFailureArt } from '@/components/common/load-failure';
import { PageHeader } from '@/components/layout/PageHeader';
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { sectionLabel } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { dateOf, dayOf } from '@/lib/calendar-day';
import { knownPageCount } from '@/lib/list-view';
import {
  fetchReportPage,
  fetchReportSummary,
  fetchReportTemplates,
  readReportView,
  REPORT_KINDS,
  reportCsv,
  reportFiltered,
  reportHref,
  reportTotals,
  summaryScope,
  type ReportView,
  type SendReport,
} from '@/lib/send-reports';
import { DEFAULT_SEND_SORT, formatCount, rangeLabel, SEND_PAGE_SIZE, SEND_SORTS, sendHref, sortValue, templateLabel, type SendSort } from '@/lib/sends';
import { useLastPage } from '@/lib/ui/use-last-page';
import { REPORT_COLUMNS } from './report-columns';

/** The figures of the filter's finished sends added up, the newest ones alone when there are more than one request gives, and which ones they are. */
function Summary({ view }: { view: ReportView }) {
  const state = useApiLoad((api, signal) => fetchReportSummary(api, view, signal), `${view.kind}:${view.template}:${view.from}:${view.to}:summary`);
  if (state.status === 'loading') return <div className="shimmer-block h-[4.5rem] w-full shrink-0 rounded-lg" aria-hidden />;
  // The table's own request says what went wrong.
  if (state.status === 'error' || state.data.items.length === 0) return null;
  const figures = reportTotals(state.data.items);
  const scope = summaryScope(state.data.items, state.data.total);
  if (figures.length === 0 && !scope) return null;
  return (
    <div className="flex shrink-0 flex-col gap-1">
      {figures.length > 0 ? <FigureStrip label="Özet" figures={figures} /> : null}
      {scope ? <p className="text-2xs text-subtle-foreground tabular-nums">{scope}</p> : null}
    </div>
  );
}

export function SendReports() {
  const router = useRouter();
  const view = readReportView(useSearchParams());
  const state = useApiLoad(
    (api, signal) => fetchReportPage(api, view, signal),
    `${view.kind}:${view.template}:${view.from}:${view.to}:${view.sort.field}:${view.sort.direction}:${view.page}`,
  );
  const templates = useApiLoad((api, signal) => fetchReportTemplates(api, signal), 'report-templates');
  const choices = templates.status === 'success' ? templates.data : [];
  const template = choices.find((choice) => choice.id === view.template);

  const total = state.status === 'success' ? state.data.total : null;
  const rows = state.status === 'success' ? state.data.items.length : 0;
  const first = (view.page - 1) * SEND_PAGE_SIZE + 1;
  const lastPage = state.status === 'success' ? knownPageCount({ total, rows }, view.page, SEND_PAGE_SIZE) : null;

  function show(next: Partial<ReportView>) {
    router.push(reportHref({ ...view, page: 1, ...next }), { scroll: false });
  }

  // A stale link past the end moves to the last page there is.
  useLastPage(view.page, lastPage, (page) => router.replace(reportHref({ ...view, page }), { scroll: false }));

  // The range's first day waits in the picker for its last; a whole range or a preset moves the address.
  const [pickedRange, setPickedRange] = useState<DateRange | undefined>(undefined);
  function pickRange(range: DateRange | undefined) {
    if (range?.from && !range.to) {
      setPickedRange(range);
      return;
    }
    setPickedRange(undefined);
    show({ from: dayOf(range?.from), to: dayOf(range?.to) });
  }

  const active: ActiveFilter[] = [];
  if (view.template) active.push({ key: 'template', label: template ? `Şablon: ${template.name}` : 'Seçilen şablon', onRemove: () => show({ template: '' }) });
  if (view.from || view.to) active.push({ key: 'date', label: rangeLabel(view.from, view.to), onRemove: () => show({ from: '', to: '' }) });
  const sort = SEND_SORTS.find((option) => option.value === sortValue(view.sort));
  if (sort && sort.value !== sortValue(DEFAULT_SEND_SORT)) active.push({ key: 'sort', label: `Sıra: ${sort.label}`, onRemove: () => show({ sort: DEFAULT_SEND_SORT }) });

  return (
    <AppShellFill>
      <PageHeader title={sectionLabel('/reports')} />

      <div className="flex flex-wrap items-center gap-2">
        <FilterPills aria-label="Gönderim türü" value={view.kind} options={REPORT_KINDS} onValueChange={(kind) => show({ kind })} />
        <div className="flex w-full flex-col gap-2 sm:ml-auto sm:w-auto sm:flex-row sm:items-center">
          <Combobox
            size="sm"
            aria-label="Şablon"
            className="w-full sm:w-56"
            placeholder={templates.status === 'error' ? 'Şablonlar yüklenemedi' : 'Her şablon'}
            disabled={templates.status !== 'success'}
            items={choices.map((choice) => ({ value: choice.id, label: choice.name, hint: choice.archived_at ? 'Arşivli' : undefined }))}
            value={template?.id ?? null}
            onValueChange={(id) => show({ template: id ?? '' })}
          />
          <DateRangePicker
            size="sm"
            aria-label="Tarih aralığı"
            className="w-full sm:w-56"
            placeholder="Her tarih"
            value={pickedRange ?? (view.from || view.to ? { from: dateOf(view.from), to: dateOf(view.to) } : undefined)}
            onValueChange={pickRange}
            presets={defaultDatePresets('tr')}
          />
          {/* The date's header is there to sort by from xl up, the opens' from lg. */}
          <Select
            size="sm"
            aria-label="Sıralama"
            className="w-full sm:w-44 xl:hidden"
            value={sortValue(view.sort)}
            options={SEND_SORTS.map(({ value, label }) => ({ value, label }))}
            onValueChange={(value) => show({ sort: SEND_SORTS.find((option) => option.value === value)?.sort ?? DEFAULT_SEND_SORT })}
          />
        </div>
      </div>

      <ActiveFilters filters={active} onClear={() => show({ template: '', from: '', to: '', sort: DEFAULT_SEND_SORT })} />

      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Raporlar yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <>
          <Summary view={view} />
          <DataList<SendReport>
            fill
            tabIndex={0}
            className={SCROLL_BOX}
            aria-label="Gönderim raporları"
            rows={state.status === 'success' ? state.data.items : []}
            loading={state.status === 'loading'}
            columns={REPORT_COLUMNS}
            getRowId={(send) => send.id}
            rowHref={(send) => sendHref(send.id)}
            rowLabel={(send) => templateLabel(send)}
            sort={view.sort}
            onSortChange={(field) => {
              const next = nextDataListSort(view.sort, field, 'desc');
              // A third press leaves no order: back to newest first.
              show({ sort: next ? { field: next.field as SendSort['field'], direction: next.direction } : DEFAULT_SEND_SORT });
            }}
            empty={{ title: reportFiltered(view) ? 'Süzgece uyan gönderim yok.' : view.kind === 'bulk' ? 'Henüz toplu gönderim yok.' : 'Henüz gönderim yok.' }}
          />
          <DataListFooter>
            <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {/* Present from the start, so a screen reader hears the count change with the filter. */}
              <span className="tabular-nums" aria-live="polite">
                {total !== null && rows > 0 ? `${formatCount(total)} gönderimden ${formatCount(first)}–${formatCount(first + rows - 1)}` : ''}
              </span>
              <DownloadCsv source={reportCsv(view)} disabled={rows === 0} />
            </span>
            {(lastPage ?? 1) > 1 ? (
              <Pagination aria-label="Rapor sayfaları" current={view.page} totalPages={lastPage ?? 1} onPageChange={(page) => show({ page })} />
            ) : null}
          </DataListFooter>
        </>
      )}
    </AppShellFill>
  );
}
