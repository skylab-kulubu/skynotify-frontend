import { useEffect, useState } from 'react';
import { usePanelContext, useModuleTitle } from '@skylab-kulubu/panel-modul';
import { Button, DataList, DataListFooter, PageHeader, Pagination, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { asApiError, type ApiError } from '@/lib/api/errors';
import { sectionLabel } from '@/lib/access';
import { formatDateTime } from '@/lib/format';
import { listViewHref, pageCount, readPage } from '@/lib/list-view';
import { fetchListPage, LIST_PAGE_SIZE, listSource, type ListRow } from '@/lib/mailing-lists';
import { panelApi } from './api';

type Loaded = { key: string; rows: ListRow[]; total: number } | { key: string; error: ApiError };

const COLUMNS: readonly DataListColumn<ListRow>[] = [
  { id: 'name', width: 'minmax(0,1.6fr)', header: 'Liste', cell: (row) => row.name },
  { id: 'source', width: 'minmax(0,1fr)', from: 'sm', header: 'Kaynak', cell: (row) => listSource(row) },
  { id: 'createdAt', width: '10rem', from: 'md', header: 'Oluşturuldu', cell: (row) => formatDateTime(row.createdAt) },
];

/** The lists a mail can go to, to read: SkyNotify's own app still has the search, the pages and the actions. */
export function MailingLists() {
  const title = sectionLabel('/mailing-lists');
  useModuleTitle(title);
  const ctx = usePanelContext();
  const pathname = usePathname();
  const router = useRouter();
  const page = readPage(useSearchParams());
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${page} ${round}`;

  useEffect(() => {
    const controller = new AbortController();
    const show = (next: Loaded) => {
      if (!controller.signal.aborted) setLoaded(next);
    };
    fetchListPage(panelApi(ctx), { lifecycle: 'current', page }, controller.signal).then(
      (answer) => show({ key, ...answer }),
      (error: unknown) => show({ key, error: asApiError(error) }),
    );
    return () => controller.abort();
    // The panel makes a new context when the theme changes; that is no reason to ask again
  }, [ctx.bff, page, key]);

  const state = loaded?.key === key ? loaded : null;
  if (state && 'error' in state) {
    return (
      <StateCard tone="danger" title="Listeler yüklenemedi" description={state.error.message}>
        <Button variant="outline" onClick={() => setRound(round + 1)}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={title} />
      <DataList
        aria-label={title}
        columns={COLUMNS}
        rows={state?.rows ?? []}
        loading={!state}
        getRowId={(row) => row.id}
        empty={{ title: 'Henüz liste yok.' }}
      />
      {state ? (
        <DataListFooter>
          <p>{state.total} liste</p>
          <Pagination
            aria-label="Liste sayfaları"
            current={page}
            totalPages={pageCount(state.total, LIST_PAGE_SIZE)}
            onPageChange={(next) => router.push(listViewHref(pathname, { lifecycle: 'current', page: next }))}
          />
        </DataListFooter>
      ) : null}
    </div>
  );
}
