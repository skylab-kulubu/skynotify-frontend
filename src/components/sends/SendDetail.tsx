'use client';

// One send, on one page. The header says what went out, its status, to whom
// and when, and holds the actions: the first recipient's mail, the failures'
// retry, a News send to who missed it, a scheduled send's change, pause,
// resume and cancel; what does not fit goes under "⋯". On the
// left the recipients, each row a link to that person's mail (Posta takibi).
// On the right Teslim, then Ayrıntılar, Geçmiş and İçeriği açanlar. The old
// tab addresses (`?tab=takip|icerik|gecmis`) open the same page at that part;
// the filter and the page of the recipients live in the address.

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, Copy, Eye, Inbox, Pencil, SearchX } from 'lucide-react';
import { Button, OverflowActions, Section, StateCard, type OverflowAction } from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { isBrokenLink } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { listHref } from '@/lib/mailing-lists';
import { useFlashNotice, type NoticeData } from '@/lib/notice';
import { mailRecipientLabel } from '@/lib/people';
import { editLabel } from '@/lib/schedule-edit';
import { changesSchedule } from '@/lib/send-controls';
import { copiesSend, copySendHref } from '@/lib/send-form/copy-send';
import { editableUntil, goesAt, lateNote, neverWentOut, sendWaits } from '@/lib/send-schedule';
import {
  sendAudienceLabel,
  contentOpens,
  fetchRecipientPage,
  fetchSend,
  formatCount,
  formatSendTime,
  noRecipientsNote,
  readSendTab,
  SEND_LIST_PATH,
  sendFigures,
  sendHref,
  templateLabel,
  type Send,
} from '@/lib/sends';
import { fetchTrackingSummary, neverTrackedText, sendTracked, trackingPeopleView, type TrackingSummary } from '@/lib/tracking-report';
import { DownloadCsv } from '@/components/common/DownloadCsv';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { loadFailureArt } from '@/components/common/load-failure';
import { SendStatusBadge } from './StatusBadge';
import { SentContentDialog } from './SentContentDialog';
import { SendControlBadge, SendControlNotice, useSendControls } from './SendControls';
import { useRetryFailed } from './RetryFailed';
import { useResendMissing } from './ResendMissing';
import { ScheduleEdit } from './ScheduleEdit';
import { SourceChanged } from './SourceChanged';
import { NeverTrackedBlock, TrackingBlock } from '@/components/send/tracking/TrackingBlock';
import { DeliveryBlock, SendAsideRest } from './SendAside';
import { SendRecipients, type Listed } from './SendRecipients';
import { mailButtonNames, recipientsFile, SECTION_ID } from './send-detail';

/** A page of its own for each send: one may lead to another (an extra send), and nothing of the first stays. */
export function SendDetail({ id }: { id: string }) {
  return <SendPage key={id} id={id} />;
}

function SendPage({ id }: { id: string }) {
  const api = useApi();
  const send = useApiLoad((client, signal) => fetchSend(client, id, signal), id);
  // Read again without a press: a failure leaves the page, and what is being written on it, as it is.
  const [newer, setNewer] = useState<{ than: Send; send: Send } | null>(null);
  const than = send.data;
  const refresh = useCallback(async () => {
    const answer = await fetchSend(api, id).catch(() => null);
    if (answer && than) setNewer({ than, send: answer });
    return answer;
  }, [api, id, than]);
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
  return (
    <SendView
      send={newer?.than === send.data ? newer.send : send.data}
      notice={notice}
      onNotice={setNotice}
      onDismiss={() => setNotice(null)}
      onChanged={send.reload}
      onRefresh={refresh}
    />
  );
}

function SendView({
  send,
  notice,
  onNotice,
  onDismiss,
  onChanged,
  onRefresh,
}: {
  send: Send;
  notice: NoticeData | null;
  onNotice: (notice: NoticeData) => void;
  onDismiss: () => void;
  onChanged: () => Promise<void>;
  /** Reads the send again quietly; what it answered, or null. */
  onRefresh: () => Promise<Send | null>;
}) {
  const router = useRouter();
  const { access: { can }, user } = useConsole();
  const unsent = neverWentOut(send);
  const tracked = !unsent && sendTracked(send);
  const neverTracked = unsent ? null : neverTrackedText(send);
  // One summary for the recipients' opens and clicks; an untracked send asks for none.
  const summary = useApiLoad<TrackingSummary | null>(
    (api, signal) => (tracked ? fetchTrackingSummary(api, send.id, signal) : Promise.resolve(null)),
    `${send.id}:${tracked}`,
  );
  const report = summary.status === 'success' && summary.data?.tracking_requested ? summary.data : null;
  const people = report ? trackingPeopleView(can, user.sub, send, report) : 'none';
  const figures = sendFigures(send);
  const buttons = mailButtonNames(report?.report?.clicks_by_link);

  /** What the recipients' list shows, for its file: the address can ask for a filter the list does not have. */
  const [listed, setListed] = useState<Listed>({ filter: 'all', empty: false });
  const file = recipientsFile(send, listed.filter);

  const [mailOpen, setMailOpen] = useState(false);
  const [mailProblem, setMailProblem] = useState<string | null>(null);
  const retry = useRetryFailed(send, onChanged, onNotice);
  const resend = useResendMissing(send, onRefresh);
  const controls = useSendControls(send, onChanged, onRefresh);
  useRefreshOnceDue(goesAt(send), onRefresh);
  // A scheduled send changes until 2 minutes before it goes: the page says so when that passes while it is open.
  const changes = changesSchedule(send, { can, sub: user.sub });
  const late = usePassed(changes ? editableUntil(send) : null);
  const [editing, setEditing] = useState(false);
  /** How many times it was changed here: its history is read again after each. */
  const [saves, setSaves] = useState(0);
  // Once open it stays until it is closed, whatever becomes of the send: what was written in it is not lost.
  const schedule = editing ? send.schedule : null;
  const actions: OverflowAction[] = [
    ...(contentOpens(send.content_access) && figures.total > 0
      ? [{ key: 'mail', label: 'Postayı gör', icon: Eye, onSelect: () => {
            setMailProblem(null);
            setMailOpen(true);
          } }]
      : []),
    // While a pause, a resume or a cancel runs, the retry waits for its answer too.
    ...(retry.action ? [{ ...retry.action, disabled: controls.busy }] : []),
    ...(resend.action ? [{ ...resend.action, disabled: controls.busy }] : []),
    ...(changes ? [{ key: 'edit', label: editLabel(send), icon: Pencil, disabled: late || editing || controls.busy, onSelect: () => setEditing(true) }] : []),
    ...controls.actions,
    // Last: it folds into "⋯" before what is done to the send itself.
    ...(copiesSend(send, can) ? [{ key: 'copy', label: 'Çoğalt', icon: Copy, onSelect: () => router.push(copySendHref(send.id)) }] : []),
  ];

  useSectionFromTab();

  return (
    <div className="space-y-5">
      <PageHeader
        title={templateLabel(send)}
        badge={
          <span className="flex items-center gap-1.5">
            <SendStatusBadge send={send} />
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
      <SourceChanged send={send} onNotice={onNotice} onChanged={onChanged} />
      {late ? <p className="text-xs text-muted-foreground">{lateNote(send)}</p> : null}

      {/* On a phone: Teslim and the opens, the recipients, then the rest of the column. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
        <div className="space-y-6 lg:col-start-2 lg:row-start-1">
          {unsent ? null : <DeliveryBlock send={send} />}
          {tracked ? <TrackingBlock summary={summary} /> : neverTracked ? <NeverTrackedBlock text={neverTracked} /> : null}
        </div>
        {schedule ? (
          <ScheduleEdit
            send={send}
            schedule={schedule}
            onClose={() => setEditing(false)}
            onRefresh={onRefresh}
            onSaved={(notice) => {
              setEditing(false);
              setSaves((count) => count + 1);
              onNotice(notice);
              void onChanged();
            }}
          />
        ) : (
          <Section
            aria-label="Alıcılar"
            title={
              <>
                Alıcılar {unsent ? null : <span className="font-normal text-subtle-foreground tabular-nums">{formatCount(figures.total)}</span>}
              </>
            }
            level={2}
            action={can['send.read'] && figures.total > 0 ? <DownloadCsv source={file.source} label={file.label} disabled={listed.empty} /> : undefined}
            className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1"
          >
            {figures.total === 0 ? (
              <StateCard
                icon={sendWaits(send) ? CalendarClock : Inbox}
                title={sendWaits(send) ? 'Daha gitmedi' : unsent ? 'Kimseye gitmedi' : 'Alıcı yok'}
                description={noRecipientsNote(send)}
              />
            ) : (
              <SendRecipients send={send} people={people === 'people'} total={figures.total} buttons={buttons} onListed={setListed} />
            )}
          </Section>
        )}
        <div className="lg:col-start-2 lg:row-start-2">
          <SendAsideRest key={`${saves}:${send.schedule?.state}`} send={send} />
        </div>
      </div>

      {retry.dialog}
      {resend.dialog}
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

/** Whether a moment has passed, drawn again when it does; null for none. */
function usePassed(moment: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (moment === null || Number.isNaN(moment) || now >= moment) return;
    // At most a day ahead: a longer wait than setTimeout holds would end at once.
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(moment - Date.now(), 0), 86_400_000));
    return () => window.clearTimeout(timer);
  }, [moment, now]);
  return moment !== null && now >= moment;
}

/**
 * Reads the send again once its time comes, and every 15 seconds until it
 * went or was given up: the server looks for what is due every 30. Not while
 * the tab is hidden.
 */
function useRefreshOnceDue(due: number | null, refresh: () => Promise<unknown>) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    if (due === null || Number.isNaN(due)) return;
    let timer = 0;
    let closed = false;
    const wait = () => {
      const left = due - Date.now();
      timer = window.setTimeout(() => void look(), left > 0 ? Math.min(left + 1_000, 86_400_000) : 15_000);
    };
    const look = async () => {
      if (Date.now() >= due && document.visibilityState !== 'hidden') await latest.current();
      if (!closed) wait();
    };
    wait();
    return () => {
      closed = true;
      window.clearTimeout(timer);
    };
  }, [due]);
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
  const audience = sendAudienceLabel(send);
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
      <span className="tabular-nums">
        {neverWentOut(send) ? `${formatSendTime(send.created_at)} tarihinde zamanlandı` : formatSendTime(send.schedule?.fired_at ?? send.created_at)}
      </span>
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
