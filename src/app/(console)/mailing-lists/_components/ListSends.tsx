'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { Button, DataList, DataListFooter, Pagination, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { loadFailureArt } from '@/components/common/load-failure';
import { SEND_COLUMNS, SendName } from '@/components/common/send-columns';
import { useApiLoad } from '@/lib/api/react';
import { knownPageCount, readPage } from '@/lib/list-view';
import { fetchListSends, SEND_PAGE_SIZE, sendHref, templateLabel, type Send } from '@/lib/sends';
import { useLastPage } from '@/lib/ui/use-last-page';

/** Gönderimler's columns without Kime, the same on every row here, whose room Teslim takes; without another order. */
const COLUMNS: DataListColumn<Send>[] = SEND_COLUMNS.filter((column) => column.id !== 'audience').map((column) => ({
  ...column,
  sortable: false,
  ...(column.id === 'send' ? { cell: (send: Send) => <SendName send={send} audience={false} /> } : column.id === 'delivery' ? { from: 'md' as const } : {}),
}));

/** The sends that went to a list, newest first, each a link to its page; the page of them is in the address. */
export function ListSends({ listId, onTotal }: { listId: string; onTotal: (total: number) => void }) {
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams();
  const page = readPage(search);
  const state = useApiLoad((api, signal) => fetchListSends(api, listId, page, signal), `${listId}:${page}`);
  const lastPage = state.status === 'success' ? knownPageCount({ total: state.data.total, rows: state.data.items.length }, page, SEND_PAGE_SIZE) : null;

  const total = state.status === 'success' ? state.data.total : null;
  useEffect(() => {
    if (total !== null) onTotal(total);
  }, [total, onTotal]);

  function hrefOf(next: number): string {
    const params = new URLSearchParams(search);
    if (next > 1) params.set('page', String(next));
    else params.delete('page');
    return `${path}?${params}`;
  }
  useLastPage(page, lastPage, (last) => router.replace(hrefOf(last), { scroll: false }));

  return (
    <section aria-label="Gönderimler" className="flex flex-col gap-3 md:min-h-0 md:flex-1">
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
            aria-label="Gönderimler"
            columns={COLUMNS}
            rows={state.status === 'success' ? state.data.items : []}
            loading={state.status === 'loading'}
            getRowId={(send) => send.id}
            rowHref={(send) => sendHref(send.id)}
            rowLabel={(send) => templateLabel(send)}
            empty={{ title: 'Bu listeye gönderim yok.' }}
          />
          {(lastPage ?? 1) > 1 ? (
            <DataListFooter className="justify-end">
              <Pagination aria-label="Gönderim sayfaları" current={page} totalPages={lastPage ?? 1} onPageChange={(next) => router.push(hrefOf(next), { scroll: false })} />
            </DataListFooter>
          ) : null}
        </>
      )}
    </section>
  );
}
