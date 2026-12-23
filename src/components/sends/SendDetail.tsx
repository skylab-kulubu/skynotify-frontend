'use client';

// One send, on one page. The header says what went out, its status, to whom
// and when, and holds the actions: the first recipient's mail, the failures'
// retry, pause, resume and cancel; what does not fit goes under "⋯". On the
// left the recipients, each row a link to that person's mail (Posta takibi).
// On the right Teslim, then Ayrıntılar, Geçmiş and İçeriği açanlar. The old
// tab addresses (`?tab=takip|icerik|gecmis`) open the same page at that part;
// the filter and the page of the recipients live in the address.

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Eye, Inbox, SearchX } from 'lucide-react';
import { Button, OverflowActions, Section, StateCard, type OverflowAction } from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { isBrokenLink } from '@/lib/api/errors';
import { useApiLoad } from '@/lib/api/react';
import { listHref } from '@/lib/mailing-lists';
import { useFlashNotice, type NoticeData } from '@/lib/notice';
import { mailRecipientLabel } from '@/lib/people';
import {
  audienceLabel,
  contentOpens,
  fetchRecipientPage,
  fetchSend,
  formatCount,
  formatSendTime,
  noRecipientsNote,
  readSendTab,
  recipientsCsv,
  SEND_LIST_PATH,
  sendFigures,
  sendHref,
  templateLabel,
  type Send,
} from '@/lib/sends';
import { fetchTrackingSummary, sendTracked, trackingPeopleView, type TrackingSummary } from '@/lib/tracking-report';
import { DownloadCsv } from '@/components/common/DownloadCsv';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { loadFailureArt } from '@/components/common/load-failure';
import { SendStatusBadge } from './StatusBadge';
import { SentContentDialog } from './SentContentDialog';
import { SendControlBadge, SendControlNotice, useSendControls } from './SendControls';
import { useRetryFailed } from './RetryFailed';
import { TrackingBlock } from '@/components/send/tracking/TrackingBlock';
import { DeliveryBlock, SendAsideRest } from './SendAside';
import { SendRecipients } from './SendRecipients';
import { mailButtonNames, SECTION_ID } from './send-detail';

export function SendDetail({ id }: { id: string }) {
  const send = useApiLoad((api, signal) => fetchSend(api, id, signal), id);
  // The send form leaves one here when it opens a send.
  const [notice, setNotice] = useFlashNotice(sendHref(id));

  if (send.status === 'loading') return <StateCard loading title="Gönderim yükleniyor" />;
  if (send.status === 'error') {
    return isBrokenLink(send.error) || send.error.status === 404 ? (
      <StateCard icon={SearchX} title="Gönderim bulunamadı" description={isBrokenLink(send.error) ? send.error.message : 'Bu adreste bir gönderim yok.'}>
        <Link href={SEND_LIST_PATH} className="text-skylab-300 text-sm hover:underline">
          Gönderimlere dön
        </Link>
      </StateCard>
    ) : (
      <StateCard {...loadFailureArt(send.error)} tone="danger" title="Gönderim yüklenemedi" description={send.error.message}>
        <Button variant="outline" onClick={() => void send.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return <SendView send={send.data} notice={notice} onNotice={setNotice} onDismiss={() => setNotice(null)} onChanged={send.reload} />;
}

function SendView({
  send,
  notice,
  onNotice,
  onDismiss,
  onChanged,
}: {
  send: Send;
  notice: NoticeData | null;
  onNotice: (notice: NoticeData) => void;
  onDismiss: () => void;
  onChanged: () => Promise<void>;
}) {
  const { access: { can }, user } = useConsole();
  const tracked = sendTracked(send);
  // One summary for the recipients' opens and clicks; an untracked send asks for none.
  const summary = useApiLoad<TrackingSummary | null>(
    (api, signal) => (tracked ? fetchTrackingSummary(api, send.id, signal) : Promise.resolve(null)),
    `${send.id}:${tracked}`,
  );
  const report = summary.status === 'success' && summary.data?.tracking_requested ? summary.data : null;
  const people = report ? trackingPeopleView(can, user.sub, send, report) : 'none';
  const figures = sendFigures(send.recipient_counts);
  const buttons = mailButtonNames(report?.report?.clicks_by_link);

  const [mailOpen, setMailOpen] = useState(false);
  const [mailProblem, setMailProblem] = useState<string | null>(null);
  const retry = useRetryFailed(send, onChanged, onNotice);
  const controls = useSendControls(send, onChanged);
  const actions: OverflowAction[] = [
    ...(contentOpens(send.content_access) && figures.total > 0
      ? [{ key: 'mail', label: 'Postayı gör', icon: Eye, onSelect: () => {
            setMailProblem(null);
            setMailOpen(true);
          } }]
      : []),
    // While a pause, a resume or a cancel runs, the retry waits for its answer too.
    ...(retry.action ? [{ ...retry.action, disabled: controls.busy }] : []),
    ...controls.actions,
  ];

  useSectionFromTab();

  return (
    <div className="space-y-5">
      <PageHeader
        title={templateLabel(send)}
        badge={
          <span className="flex items-center gap-1.5">
            <SendStatusBadge status={send.status} />
            <SendControlBadge send={send} />
          </span>
        }
        meta={<SendLine send={send} />}
        actions={
          actions.length > 0 ? (
            // The header gives its actions no width of their own: a definite one lets the row fold into "⋯".
            // On a phone every action is under "⋯", so the title keeps the row.
            // From md up the sidebar takes its share of the window: back to "⋯" alone there, until lg gives the room.
            <div className="flex w-9 justify-end sm:w-[45vw] md:w-9 lg:w-auto">
              {/* It compares whole pixels, and at lg its room is just its buttons: 4px more, or a rounded width folds them for good. */}
              <OverflowActions aria-label="Gönderim eylemleri" size="sm" actions={actions} className="lg:-ml-1 lg:pl-1" />
            </div>
          ) : undefined
        }
      />
      {controls.problem || mailProblem ? (
        <p role="alert" className="text-xs text-destructive">
          {controls.problem ?? mailProblem}
        </p>
      ) : null}

      {notice ? <OutcomeNotice notice={notice} onDismiss={onDismiss} /> : null}
      <SendControlNotice send={send} />

      {/* On a phone: Teslim and the opens, the recipients, then the rest of the column. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
        <div className="space-y-6 lg:col-start-2 lg:row-start-1">
          <DeliveryBlock send={send} />
          {tracked ? <TrackingBlock summary={summary} /> : null}
        </div>
        <Section
          aria-label="Alıcılar"
          title={
            <>
              Alıcılar <span className="font-normal text-subtle-foreground tabular-nums">{formatCount(figures.total)}</span>
            </>
          }
          level={2}
          action={can['send.read'] && figures.total > 0 ? <DownloadCsv source={recipientsCsv(send.id)} label="Bütün alıcıları indir" /> : undefined}
          className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1"
        >
          {figures.total === 0 ? (
            <StateCard icon={Inbox} title="Alıcı yok" description={noRecipientsNote(send.created_at)} />
          ) : (
            <SendRecipients send={send} people={people === 'people'} total={figures.total} buttons={buttons} />
          )}
        </Section>
        <div className="lg:col-start-2 lg:row-start-2">
          <SendAsideRest send={send} />
        </div>
      </div>

      {retry.dialog}
      {controls.dialog}
      {mailOpen ? (
        <FirstMailDialog
          send={send}
          onClose={() => setMailOpen(false)}
          onProblem={(problem) => {
            setMailOpen(false);
            setMailProblem(problem);
          }}
        />
      ) : null}
    </div>
  );
}

/** An old tab address (`?tab=takip|icerik|gecmis`) opens this page at that part, once it is drawn. */
function useSectionFromTab() {
  const tab = readSendTab(useSearchParams());
  useEffect(() => {
    if (tab === 'recipients') return;
    const id = SECTION_ID[tab];
    // The parts below the recipients draw after their data: try for a moment.
    let tries = 0;
    const timer = window.setInterval(() => {
      const target = document.getElementById(id);
      tries += 1;
      if (target) target.scrollIntoView({ block: 'start' });
      if (target || tries > 20) window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [tab]);
}

/** "GECEKODU üyeleri · 24 Kas 14:02": who it went to (a list linked for one who reads lists, a person's address) and when. */
function SendLine({ send }: { send: Send }) {
  const { can } = useConsole().access;
  const audience = audienceLabel(send.audience);
  return (
    <p className="min-w-0 text-xs break-words text-muted-foreground">
      {audience.listId && can['list.read'] ? (
        <Link href={listHref.show(audience.listId)} className="hover:text-skylab-300 transition-colors">
          {audience.name}
        </Link>
      ) : (
        <span>{audience.name}</span>
      )}
      {audience.kind === 'person' && audience.detail && audience.detail !== audience.name ? ` (${audience.detail})` : null}
      {' · '}
      <span className="tabular-nums">{formatSendTime(send.created_at)}</span>
    </p>
  );
}

/** The first recipient's mail: every recipient's is the same but for their name. A first row that does not come is said, and the window does not open. */
function FirstMailDialog({ send, onClose, onProblem }: { send: Send; onClose: () => void; onProblem: (problem: string) => void }) {
  const state = useApiLoad((api, signal) => fetchRecipientPage(api, send.id, { status: 'all', page: 1 }, signal), `${send.id}:first`);
  const row = state.status === 'success' ? state.data.items[0] : null;
  const problem = state.status === 'error' ? `Posta açılamadı: ${state.error.message}` : state.status === 'success' && !row ? 'Bu gönderimde açılacak posta yok.' : null;
  useEffect(() => {
    if (problem) onProblem(problem);
  }, [problem, onProblem]);
  if (!row) return null;
  return (
    <SentContentDialog sendId={send.id} rowId={row.id} recipient={mailRecipientLabel(row.recipient_full_name, row.recipient_email).name} onClose={onClose} />
  );
}
