'use client';

// CSV indirmeleri: who downloaded a send's recipients, the send list or the
// blocked addresses as a file, to the holder of csv_download.read alone (DK).

import Link from 'next/link';
import { useConsole } from '@/components/layout/ConsoleContext';
import { CSV_FILE_LABEL, csvFiltersText, fetchCsvDownloads, readsCsvDownloads, type CsvDownloadRecord } from '@/lib/csv-download-records';
import { formatCount, sendHref } from '@/lib/sends';
import { AuditRecords } from './AuditRecords';

export function CsvDownloadsSection() {
  const { can } = useConsole().access;
  if (!readsCsvDownloads(can)) return null;
  return (
    <AuditRecords<CsvDownloadRecord>
      title="CSV indirmeleri"
      records="İndirmeler"
      pages="İndirme sayfaları"
      emptyText="Henüz dosya indirilmedi."
      fetchPage={fetchCsvDownloads}
      columns={[
        { key: 'kind', header: 'Dosya', render: (_, record) => <CsvFile record={record} /> },
        { key: 'row_count', header: 'Satır', render: (value: number) => <span className="tabular-nums">{formatCount(value)}</span> },
      ]}
    />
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
