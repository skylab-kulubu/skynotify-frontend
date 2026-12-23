'use client';

// CSV indirmeleri: who downloaded a send's recipients, the send list or the
// blocked addresses as a file, under Özet and folded until opened, as İçeriği
// açanlar is on a send's page: to the holder of csv_download.read alone
// (DK), newest first. The first page is read while the section is folded:
// whether it shows depends on it.

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, Pagination, Section, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { DataTable } from '@/components/tables/DataTable';
import type { ApiPage } from '@/lib/api/client';
import { useApiLoad } from '@/lib/api/react';
import { viewerName } from '@/lib/content-views';
import {
  CSV_DOWNLOADS_PAGE_SIZE,
  CSV_FILE_LABEL,
  csvFiltersText,
  fetchCsvDownloads,
  readsCsvDownloads,
  showsCsvDownloads,
  type CsvDownloadRecord,
} from '@/lib/csv-download-records';
import { knownPageCount } from '@/lib/list-view';
import { formatCount, formatSendTime, sendHref } from '@/lib/sends';

export function CsvDownloadsSection() {
  const { can } = useConsole().access;
  if (!readsCsvDownloads(can)) return null;
  return <CsvDownloadsLoader />;
}

function CsvDownloadsLoader() {
  const [page, setPage] = useState<number | null>(null);
  const shown = page ?? 1;
  const state = useApiLoad((api, signal) => fetchCsvDownloads(api, shown, signal), `csv-downloads:${shown}`);
  const answer = state.status === 'error' ? ({ status: 'error', code: state.error.status } as const) : ({ status: state.status } as const);
  if (!showsCsvDownloads(answer, page !== null)) return null;

  return (
    <Section aria-label="CSV indirmeleri" title="CSV indirmeleri" level={2} collapsible defaultOpen={false}>
      {state.status === 'loading' ? (
        <StateCard loading title="İndirmeler yükleniyor" />
      ) : state.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title="İndirmeler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <CsvDownloadsTable records={state.data} page={shown} onPageChange={setPage} />
      )}
    </Section>
  );
}

/** One page of downloads. */
export function CsvDownloadsTable({
  records,
  page,
  onPageChange,
}: {
  records: ApiPage<CsvDownloadRecord>;
  page: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <div className="space-y-2">
      <DataTable<CsvDownloadRecord>
        data={[...records.items]}
        emptyText="Henüz dosya indirilmedi."
        columns={[
          { key: 'actor', header: 'Kim', render: (_, record) => <span className="text-secondary-foreground">{viewerName(record.actor)}</span> },
          {
            key: 'created_at',
            header: 'Ne zaman',
            render: (value: string) => <span className="tabular-nums">{formatSendTime(value)}</span>,
          },
          { key: 'kind', header: 'Dosya', render: (_, record) => <CsvFile record={record} /> },
          { key: 'row_count', header: 'Satır', render: (value: number) => <span className="tabular-nums">{formatCount(value)}</span> },
        ]}
      />
      <Pagination
        aria-label="İndirme sayfaları"
        current={page}
        totalPages={knownPageCount({ total: records.total, rows: records.items.length }, page, CSV_DOWNLOADS_PAGE_SIZE)}
        onPageChange={onPageChange}
      />
    </div>
  );
}

/** The file, a link to its send for one's recipients, with what narrowed it. */
function CsvFile({ record }: { record: CsvDownloadRecord }) {
  const label = CSV_FILE_LABEL[record.kind] ?? record.kind;
  const filters = csvFiltersText(record);
  return (
    <span className="flex flex-col">
      {record.task_id ? (
        <Link href={sendHref(record.task_id)} className="hover:text-skylab-300 underline-offset-4 hover:underline">
          {label}
        </Link>
      ) : (
        label
      )}
      {filters ? <span className="text-2xs text-subtle-foreground">{filters}</span> : null}
    </span>
  );
}
