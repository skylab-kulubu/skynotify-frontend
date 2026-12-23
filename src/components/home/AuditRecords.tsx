'use client';

// A list of the auditor's under Özet (lib/audit-records.ts), folded until
// opened, as İçeriği açanlar is on a send's page, and drawn like Son
// gönderimler above it. The first page is read while the section is folded:
// whether it shows depends on it.

import { useState, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, DataList, Pagination, Section, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import type { ApiClient, ApiPage } from '@/lib/api/client';
import { useApiLoad } from '@/lib/api/react';
import { AUDIT_PAGE_SIZE, showsAuditRecords, type RecordActor } from '@/lib/audit-records';
import { viewerName } from '@/lib/content-views';
import { knownPageCount } from '@/lib/list-view';
import { formatCount, formatSendTime } from '@/lib/sends';

type AuditRecord = Readonly<{ id: number; actor: RecordActor; created_at: string }>;

/** skylcn-ui caps a folding title at its heading's width though its padding makes it 0.5rem wider, which cut every title: "CSV indirme…". */
const WHOLE_TITLE = '[&>[data-slot=section-header]_button]:max-w-[calc(100%+0.5rem)]';

/** Who and when; below lg the time goes under the name. */
const WHO_AND_WHEN: readonly DataListColumn<AuditRecord>[] = [
  {
    id: 'actor',
    width: 'minmax(0,1fr)',
    header: 'Kim',
    cell: (record) => (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="text-sm font-medium break-words text-foreground">{viewerName(record.actor)}</span>
        <span className="text-2xs text-subtle-foreground tabular-nums lg:hidden">{formatSendTime(record.created_at)}</span>
      </span>
    ),
  },
  {
    id: 'created_at',
    width: '9rem',
    from: 'lg',
    header: 'Ne zaman',
    cell: (record) => <span className="text-xs text-muted-foreground tabular-nums">{formatSendTime(record.created_at)}</span>,
  },
];

/** The width of what a record is about, the column after who and when. */
export const RECORD_WIDTH = { base: 'minmax(0,1fr)', md: 'minmax(0,1.5fr)' };

/** What a record is about, and under it what narrows it. */
export function RecordCell({ children, note }: { children: ReactNode; note?: string }) {
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="text-sm break-words text-secondary-foreground">{children}</span>
      {note ? <span className="text-2xs break-words text-subtle-foreground">{note}</span> : null}
    </span>
  );
}

/** A column of numbers, at the row's end. */
export function countColumn<T>(id: string, header: string, count: (record: T) => number): DataListColumn<T> {
  return {
    id,
    width: { base: '2.5rem', sm: '4rem' },
    header,
    align: 'end',
    cell: (record) => <span className="text-xs text-secondary-foreground tabular-nums">{formatCount(count(record))}</span>,
  };
}

export function AuditRecords<T extends AuditRecord>({
  title,
  records,
  pages,
  emptyText,
  fetchPage,
  columns,
}: {
  /** The section's name; also what tells its requests apart. */
  title: string;
  /** What it lists, to say that they load or did not: "İndirmeler". */
  records: string;
  /** What its paging is called. */
  pages: string;
  emptyText: string;
  fetchPage: (api: ApiClient, page: number, signal: AbortSignal) => Promise<ApiPage<T>>;
  /** After who and when. */
  columns: readonly DataListColumn<T>[];
}) {
  const [page, setPage] = useState<number | null>(null);
  const shown = page ?? 1;
  const state = useApiLoad((api, signal) => fetchPage(api, shown, signal), `${title}:${shown}`);
  const answer = state.status === 'error' ? ({ status: 'error', code: state.error.status } as const) : ({ status: state.status } as const);
  if (!showsAuditRecords(answer, page !== null)) return null;

  return (
    <Section aria-label={title} title={title} level={2} collapsible defaultOpen={false} className={WHOLE_TITLE}>
      {state.status === 'loading' ? (
        <StateCard loading title={`${records} yükleniyor`} />
      ) : state.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title={`${records} yüklenemedi`} description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <div className="space-y-2">
          <DataList<T>
            aria-label={title}
            rows={state.data.items}
            columns={[...WHO_AND_WHEN, ...columns]}
            getRowId={(record) => String(record.id)}
            empty={{ title: emptyText, level: 3 }}
          />
          <Pagination
            aria-label={pages}
            current={shown}
            totalPages={knownPageCount({ total: state.data.total, rows: state.data.items.length }, shown, AUDIT_PAGE_SIZE)}
            onPageChange={setPage}
          />
        </div>
      )}
    </Section>
  );
}
