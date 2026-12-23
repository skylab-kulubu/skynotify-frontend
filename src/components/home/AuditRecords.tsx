'use client';

// A list of the auditor's under Özet (lib/audit-records.ts), folded until
// opened, as İçeriği açanlar is on a send's page. The first page is read
// while the section is folded: whether it shows depends on it.

import { useState, type ComponentProps } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, Pagination, Section, StateCard } from '@skylab-kulubu/skylcn-ui';
import { DataTable } from '@/components/tables/DataTable';
import type { ApiClient, ApiPage } from '@/lib/api/client';
import { useApiLoad } from '@/lib/api/react';
import { AUDIT_PAGE_SIZE, showsAuditRecords, type RecordActor } from '@/lib/audit-records';
import { viewerName } from '@/lib/content-views';
import { knownPageCount } from '@/lib/list-view';
import { formatSendTime } from '@/lib/sends';

type AuditRecord = Readonly<{ id: number; actor: RecordActor; created_at: string }>;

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
  columns: ComponentProps<typeof DataTable<T>>['columns'];
}) {
  const [page, setPage] = useState<number | null>(null);
  const shown = page ?? 1;
  const state = useApiLoad((api, signal) => fetchPage(api, shown, signal), `${title}:${shown}`);
  const answer = state.status === 'error' ? ({ status: 'error', code: state.error.status } as const) : ({ status: state.status } as const);
  if (!showsAuditRecords(answer, page !== null)) return null;

  return (
    <Section aria-label={title} title={title} level={2} collapsible defaultOpen={false}>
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
          <DataTable<T>
            data={[...state.data.items]}
            emptyText={emptyText}
            columns={[
              { key: 'actor', header: 'Kim', render: (_, record) => <span className="text-secondary-foreground">{viewerName(record.actor)}</span> },
              {
                key: 'created_at',
                header: 'Ne zaman',
                render: (value: string) => <span className="tabular-nums">{formatSendTime(value)}</span>,
              },
              ...columns,
            ]}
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
