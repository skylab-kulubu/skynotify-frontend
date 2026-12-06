'use client';

// Kişi geçmişi (skymail-yeni-tasarim 13; rewrite, hub spec
// skynotify-frontend-rewrite §8.8): every mail SkyNotify queued to one
// address, newest first (src/lib/recipient-history.ts). The API records each
// read, so the screen asks only when the operator searches, never as they type.
// A row is a link to its mail's page (Posta takibi), where every fact of it and
// the mail itself are; its send is a link of its own. The box also takes a
// mail's id (a Message-ID or its queue row id): that opens the mail's page
// straight away (B-1, GET /mail_queue/{itemId}). As in Forms, the list keeps to
// the screen: its rows scroll, the paging stays at the foot (from md up).

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock } from 'lucide-react';
import {
  AppShellFill,
  Button,
  DataList,
  DataListFooter,
  Pagination,
  SearchInput,
  StateCard,
  type DataListColumn,
} from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { NavButton } from '@/components/common/NavButton';
import { loadFailureArt } from '@/components/common/load-failure';
import { RecipientStatusBadge } from '@/components/sends/StatusBadge';
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { sectionLabel } from '@/lib/access';
import { ApiError } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { pageCount } from '@/lib/list-view';
import {
  HISTORY_PAGE_SIZE,
  HISTORY_PATH,
  addressProblem,
  fetchHistoryPage,
  historyFailure,
  historyStatus,
  isReturn,
  mailTime,
  normalizeAddress,
  openedText,
  personName,
  RETURN_HREF,
  recalledSearch,
  rememberSearch,
  sendKindLabel,
  sendName,
  subjectText,
  type HistoryItem,
  type HistoryPage,
} from '@/lib/recipient-history';
import { formatCount, recipientMailHref, SEND_LIST_PATH, sendHref } from '@/lib/sends';
import { mailIdOf, type MailId } from './mail-id';

function Quiet({ children }: { children: string }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{children}</span>;
}

/** The send a mail was part of: its template, then its kind. */
function sendLine(item: HistoryItem): string {
  const kind = sendKindLabel(item.send);
  return kind ? `${sendName(item.send)} · ${kind}` : sendName(item.send);
}

/**
 * The list's columns. Tıklama waits for skynotify-backend B-2 (hub ticket 22):
 * until a mail's clicks are counted on its own buttons alone, the backend's
 * count holds clicks on the frame's links too, and is not shown.
 */
function columns(onLeave: () => void): DataListColumn<HistoryItem>[] {
  return [
    { id: 'time', width: '9.5rem', from: 'sm', header: 'Tarih', cell: (item) => <Quiet>{mailTime(item)}</Quiet> },
    {
      id: 'mail',
      width: 'minmax(0,2fr)',
      header: 'Posta',
      // A phone shows this column and the status only: the time goes under the subject.
      cell: (item) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium text-foreground">{subjectText(item)}</span>
          <span className="text-2xs truncate text-subtle-foreground">
            <span className="sm:hidden">{mailTime(item)} · </span>
            {sendLine(item)}
          </span>
        </span>
      ),
    },
    { id: 'status', width: '7.5rem', header: 'Durum', cell: (item) => <RecipientStatusBadge status={historyStatus(item)} /> },
    { id: 'opened', width: '9.5rem', from: 'lg', header: 'Açılma', cell: (item) => <Quiet>{openedText(item.tracking)}</Quiet> },
    {
      id: 'send',
      width: '8rem',
      from: 'xl',
      header: 'Gönderim',
      align: 'end',
      // Lifted above the row's own link and shown, not on hover. Below xl (the sidebar takes its share) the column is left out: the send is a press away on the mail's page.
      interactive: true,
      cell: (item) => (
        <NavButton variant="ghost" size="xs" href={sendHref(item.task_id)} onClick={onLeave} aria-label={`${subjectText(item)}: gönderimi aç`}>
          Gönderimi aç
        </NavButton>
      ),
    },
  ];
}

type Search = Readonly<{ email: string; page: number }>;

export function PersonHistory() {
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // Typed into since the last search: the API's answer about the old address no longer stands under the box.
  const [edited, setEdited] = useState(false);
  const [search, setSearch] = useState<Search | null>(null);

  // Back from a send (the back button only, by the flag in the address): the address this
  // person last searched in this tab, asked about once; then the flag goes.
  const { user } = useConsole();
  const sub = user.sub ?? null;
  const router = useRouter();
  const back = isReturn(useSearchParams());
  // Set when leaving for a mail or a send: the flag written then is for the way back, not for now.
  const leaving = useRef(false);
  useEffect(() => {
    if (!back || leaving.current) return;
    router.replace(HISTORY_PATH, { scroll: false });
    const email = recalledSearch(sub);
    if (!email) return;
    setTyped(email);
    setSearch({ email, page: 1 });
  }, [back, sub, router]);

  /** Before a mail's page or a send opens: the entry left behind becomes the way back. */
  const leaveForMail = useCallback(() => {
    leaving.current = true;
    window.history.replaceState(null, '', RETURN_HREF);
  }, []);

  const state = useApiLoad(
    (api, signal) => (search ? fetchHistoryPage(api, search.email, search.page, signal) : Promise.resolve(null)),
    search ? `${search.email}:${search.page}` : 'none',
  );

  const api = useApi();
  const [finding, setFinding] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /** An address searched: its mails, page 1, kept as the tab's last search. */
  const searchAddress = (raw: string) => {
    const found = addressProblem(raw);
    setProblem(found);
    if (found) return;
    const email = normalizeAddress(raw);
    rememberSearch(sub, email);
    setEdited(false);
    setSearch({ email, page: 1 });
  };

  /**
   * A mail's id: its page, found by the id (B-1); said under the box when
   * there is none. One that could be an address as well is searched as one
   * when no mail has it.
   */
  const findMail = async (id: MailId, raw: string) => {
    setFinding(true);
    try {
      const found = await api.get<{ id: string; task_id: string }>(`/mail_queue/${encodeURIComponent(id.rowId)}`);
      router.push(recipientMailHref(found.task_id, found.id));
    } catch (error) {
      setFinding(false);
      const status = error instanceof ApiError ? error.status : 0;
      // A backend before B-1 has no such route (Fiber's own "Cannot GET …"): it finds no mail by its id at all.
      const noRoute = status === 404 && error instanceof ApiError && /^Cannot [A-Z]+ /.test(String(error.params?.original_message ?? ''));
      if ((status === 404 || status === 400) && id.alsoAddress) searchAddress(raw);
      else if (noRoute) setProblem('İleti kimliğiyle arama bu sunucuda yok; adresle ara.');
      else if (status === 404 || status === 400) setProblem('Bu kimlikte posta yok.');
      else if (status === 403) setRefused(historyFailure(error).text);
      else setProblem(`Posta aranamadı: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setRefused(null);
    const id = mailIdOf(typed);
    if (id) {
      setProblem(null);
      setSearch(null);
      void findMail(id, typed);
      return;
    }
    searchAddress(typed);
  };

  const type = (next: string) => {
    setTyped(next);
    setProblem(null);
    setRefused(null);
    setEdited(true);
    // Emptied (its clear button too): nothing searched.
    if (!next.trim()) {
      setSearch(null);
      rememberSearch(sub, null);
    }
  };

  const failure = state.status === 'error' ? historyFailure(state.error) : null;
  const shownProblem = problem ?? (failure?.kind === 'address' && !edited ? failure.text : null);

  return (
    <AppShellFill>
      <PageHeader title={sectionLabel('/people')} />

      <form role="search" onSubmit={submit} className="flex w-full flex-col gap-1.5 sm:max-w-2xl" noValidate>
        <div className="flex gap-2">
          <SearchInput
            aria-label="E-posta adresi ya da ileti kimliği"
            aria-invalid={shownProblem ? true : undefined}
            aria-describedby={shownProblem ? 'person-search-problem' : 'person-search-note'}
            value={typed}
            onValueChange={type}
            placeholder="E-posta adresi ya da ileti kimliği"
            maxLength={320}
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="outline" size="md" disabled={finding}>
            Ara
          </Button>
        </div>
        {shownProblem ? (
          <p id="person-search-problem" className="text-xs text-destructive">
            {shownProblem}
          </p>
        ) : (
          <p id="person-search-note" className="text-2xs text-subtle-foreground">
            Her arama kayda geçer.
          </p>
        )}
      </form>

      {refused ? (
        <StateCard icon={Lock} tone="warning" title={refused} />
      ) : search === null || failure?.kind === 'address' ? null : failure?.kind === 'forbidden' ? (
        <StateCard icon={Lock} tone="warning" title={failure.text} />
      ) : state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Kişi geçmişi yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <History
          email={search.email}
          page={search.page}
          data={state.status === 'success' ? state.data : null}
          onPage={(page) => setSearch({ email: search.email, page })}
          onLeave={leaveForMail}
        />
      )}
    </AppShellFill>
  );
}

function History({
  email,
  page,
  data,
  onPage,
  onLeave,
}: {
  email: string;
  page: number;
  data: HistoryPage | null;
  onPage: (page: number) => void;
  /** Before a mail's page or its send opens from a row. */
  onLeave: () => void;
}) {
  const items = data?.items ?? [];
  const total = data?.total ?? null;
  const lastPage = total !== null ? pageCount(total, HISTORY_PAGE_SIZE) : 1;
  const first = (page - 1) * HISTORY_PAGE_SIZE + 1;
  const name = personName(items, email);
  const listColumns = useMemo(() => columns(onLeave), [onLeave]);

  // A row's own link (rowHref) opens in this tab: the entry left behind becomes the way back, as the send's button does.
  const leaveByRow = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((event.target as Element).closest(`a[href^="${SEND_LIST_PATH}/show/"]`)) onLeave();
  };

  return (
    <>
      {total ? (
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-xs text-subtle-foreground">
          {name !== email ? <span className="text-sm font-medium text-foreground">{name}</span> : null}
          <span className="break-all">{email}</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">{formatCount(total)} posta</span>
          {page === 1 && items[0] ? (
            <>
              <span aria-hidden>·</span>
              <span className="tabular-nums">son posta {mailTime(items[0])}</span>
            </>
          ) : null}
        </p>
      ) : null}

      <DataList<HistoryItem>
        fill
        tabIndex={0}
        className={SCROLL_BOX}
        aria-label="Bu adrese giden postalar"
        rows={items}
        loading={data === null}
        columns={listColumns}
        getRowId={(item) => item.id}
        rowHref={(item) => recipientMailHref(item.task_id, item.id)}
        rowLabel={(item) => `${subjectText(item)}: postanın takibi`}
        onClickCapture={leaveByRow}
        empty={{ title: 'Bu adrese giden posta yok.' }}
      />
      <DataListFooter>
        <span className="tabular-nums" aria-live="polite">
          {total !== null && items.length > 0 ? `${formatCount(total)} postadan ${formatCount(first)}–${formatCount(first + items.length - 1)}` : ''}
        </span>
        {lastPage > 1 ? <Pagination aria-label="Posta sayfaları" current={page} totalPages={lastPage} onPageChange={onPage} /> : null}
      </DataListFooter>
    </>
  );
}
