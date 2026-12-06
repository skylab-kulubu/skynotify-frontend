'use client';

// Kişi geçmişi (skymail-yeni-tasarim 13): every mail SkyNotify queued to one
// address, newest first (src/lib/recipient-history.ts). The API records each
// read, so the screen asks only when the operator searches, never as they type.
// A row opens to every fact of its mail, a way to its send and, while the
// content is kept, the mail as it went out. As in Forms, the list keeps to the
// screen: its rows scroll, the paging stays at the foot (from md up).

import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { FigureLine } from '@/components/common/FigureLine';
import { NavButton } from '@/components/common/NavButton';
import { loadFailureArt } from '@/components/common/load-failure';
import { RecipientStatusBadge } from '@/components/sends/StatusBadge';
import { SentContentDialog } from '@/components/sends/SentContentDialog';
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { sectionLabel } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { pageCount } from '@/lib/list-view';
import {
  HISTORY_PAGE_SIZE,
  HISTORY_PATH,
  addressProblem,
  clickedText,
  failureReason,
  fetchHistoryPage,
  historyFacts,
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
import { formatCount, sendHref } from '@/lib/sends';
import { recipientMailHref } from '@/components/v2/RecipientMailV2';

function Quiet({ children }: { children: string }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{children}</span>;
}

/** The send a mail was part of: its template, then its kind. */
function sendLine(item: HistoryItem): string {
  const kind = sendKindLabel(item.send);
  return kind ? `${sendName(item.send)} · ${kind}` : sendName(item.send);
}

const COLUMNS: DataListColumn<HistoryItem>[] = [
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
  { id: 'time', width: '9.5rem', from: 'sm', header: 'Tarih', cell: (item) => <Quiet>{mailTime(item)}</Quiet> },
  { id: 'opened', width: '9.5rem', from: 'md', header: 'Açılma', cell: (item) => <Quiet>{openedText(item.tracking)}</Quiet> },
  { id: 'clicked', width: '5rem', from: 'md', header: 'Tıklama', align: 'end', cell: (item) => <Quiet>{clickedText(item.tracking)}</Quiet> },
];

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
  // Set when leaving for a send: the flag written then is for the way back, not for now.
  const leaving = useRef(false);
  useEffect(() => {
    if (!back || leaving.current) return;
    router.replace(HISTORY_PATH, { scroll: false });
    const email = recalledSearch(sub);
    if (!email) return;
    setTyped(email);
    setSearch({ email, page: 1 });
  }, [back, sub, router]);

  /** Before a send opens: the entry left behind becomes the way back. */
  const leaveForSend = () => {
    leaving.current = true;
    window.history.replaceState(null, '', RETURN_HREF);
  };

  const state = useApiLoad(
    (api, signal) => (search ? fetchHistoryPage(api, search.email, search.page, signal) : Promise.resolve(null)),
    search ? `${search.email}:${search.page}` : 'none',
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = addressProblem(typed);
    setProblem(found);
    if (found) return;
    const email = normalizeAddress(typed);
    rememberSearch(sub, email);
    setEdited(false);
    setSearch({ email, page: 1 });
  };

  const type = (next: string) => {
    setTyped(next);
    setProblem(null);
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

      <form role="search" onSubmit={submit} className="flex w-full flex-col gap-1.5 sm:max-w-md" noValidate>
        <div className="flex gap-2">
          <SearchInput
            aria-label="E-posta adresi"
            aria-invalid={shownProblem ? true : undefined}
            aria-describedby={shownProblem ? 'person-search-problem' : undefined}
            value={typed}
            onValueChange={type}
            placeholder="E-posta adresi"
            maxLength={320}
            autoComplete="off"
            spellCheck={false}
            inputMode="email"
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="outline" size="md">
            Ara
          </Button>
        </div>
        {shownProblem ? (
          <p id="person-search-problem" className="text-xs text-destructive">
            {shownProblem}
          </p>
        ) : null}
      </form>

      {search === null || failure?.kind === 'address' ? null : failure?.kind === 'forbidden' ? (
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
          onLeave={leaveForSend}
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
  /** Before a send opens from a row. */
  onLeave: () => void;
}) {
  const [opened, setOpened] = useState<{ sendId: string; rowId: string; recipient: string } | null>(null);
  const items = data?.items ?? [];
  const total = data?.total ?? null;
  const lastPage = total !== null ? pageCount(total, HISTORY_PAGE_SIZE) : 1;
  const first = (page - 1) * HISTORY_PAGE_SIZE + 1;
  const name = personName(items, email);

  return (
    <>
      {total ? (
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5">
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            {name !== email ? <span className="text-sm font-medium text-foreground">{name}</span> : null}
            <span className="text-xs break-all text-subtle-foreground">{email}</span>
          </p>
          <FigureLine
            figures={[
              { key: 'total', label: 'Posta', value: formatCount(total) },
              ...(page === 1 && items[0] ? [{ key: 'last', label: 'Son posta', value: mailTime(items[0]) }] : []),
            ]}
          />
        </div>
      ) : null}

      <DataList<HistoryItem>
        fill
        tabIndex={0}
        className={SCROLL_BOX}
        aria-label="Bu adrese giden postalar"
        rows={items}
        loading={data === null}
        columns={COLUMNS}
        getRowId={(item) => item.id}
        rowLabel={(item) => subjectText(item)}
        renderPanel={(item) => (
          <MailPanel
            item={item}
            onOpen={() => setOpened({ sendId: item.task_id, rowId: item.id, recipient: personName([item], email) })}
            onLeave={onLeave}
          />
        )}
        empty={{ title: 'Bu adrese giden posta yok.' }}
      />
      <DataListFooter>
        <span className="tabular-nums" aria-live="polite">
          {total !== null && items.length > 0 ? `${formatCount(total)} postadan ${formatCount(first)}–${formatCount(first + items.length - 1)}` : ''}
        </span>
        {lastPage > 1 ? <Pagination aria-label="Posta sayfaları" current={page} totalPages={lastPage} onPageChange={onPage} /> : null}
      </DataListFooter>
      {opened ? <SentContentDialog sendId={opened.sendId} rowId={opened.rowId} recipient={opened.recipient} onClose={() => setOpened(null)} /> : null}
    </>
  );
}

/** What a mail's row opens to: every fact of it, its send, and the mail itself while it is kept. */
function MailPanel({ item, onOpen, onLeave }: { item: HistoryItem; onOpen: () => void; onLeave: () => void }) {
  const facts = historyFacts(item);
  const subject = subjectText(item);
  return (
    <div className="space-y-3 px-1 py-2">
      <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-[auto_1fr]">
        {facts.map(([term, value], index) => (
          <div key={`${term}-${index}`} className="contents">
            <dt className="text-subtle-foreground">{term}</dt>
            <dd className="min-w-0 break-words text-secondary-foreground tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {/* The relay's own reply, as the send's page shows it; a known reason is already a fact above. */}
      {item.error?.trim() && failureReason(item.error) === null ? <p className="text-xs break-words text-destructive">{item.error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <NavButton variant="outline" size="sm" href={recipientMailHref(item.task_id, item.id)} onClick={onLeave} aria-label={`${subject}: postanın takibi`}>
          Postanın takibi
        </NavButton>
        <NavButton variant="ghost" size="sm" href={sendHref(item.task_id)} onClick={onLeave} aria-label={`${subject}: gönderimi aç`}>
          Gönderimi aç
        </NavButton>
        {item.content === 'available' ? (
          <Button variant="outline" size="sm" aria-label={`${subject}: postayı gör`} onClick={onOpen}>
            Postayı gör
          </Button>
        ) : null}
      </div>
    </div>
  );
}
