'use client';

// Özet (yeniden yazım prototipi): "bugün neye bakmalıyım?" sorusunun cevabı.
// Üstte tek şeritte dört küçük sayı, her biri bir öncekiyle karşılaştırmalı;
// sonra Dikkat isteyenler (kararını bekleyen onaylar, sana dönen istekler,
// sorunlu ve süren gönderimler); en altta son gönderimler tablosu. Dev grafik
// yok: 30 günlük eğilim yalnız sayının yanında küçük bir çizgi.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, ClipboardCheck, Loader, Plus, Undo2 } from 'lucide-react';
import { Button, DataList, ListItem, ListPanel, Notice, RelativeTime, Section, StateCard } from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { NavButton } from '@/components/common/NavButton';
import { HomeLock } from '@/components/sends/HomeLock';
import { SenderPausedNotice } from '@/components/sends/SenderPaused';
import { loadFailureArt } from '@/components/common/load-failure';
import { hasAccess, homeScreen, homeView, isApprover, sectionLabel } from '@/lib/access';
import { useApiLoad, useApiQuery } from '@/lib/api/react';
import {
  APPROVAL_LIST_PATH,
  approvalAudience,
  approvalHref,
  approvalSubject,
  deadlineHint,
  fetchApprovalPage,
  submitterName,
  type ApprovalItem,
} from '@/lib/mail-approvals/approvals';
import { sendAccess } from '@/lib/send-form/access';
import { bulkHeldText } from '@/lib/send-controls';
import {
  audienceLabel,
  composeHref,
  fetchSendPage,
  formatCount,
  MANUAL_KINDS,
  readSendListView,
  SEND_LIST_PATH,
  sendFigures,
  sendHref,
  sendListHref,
  senderPaused,
  templateLabel,
  type Send,
  type SendSummary,
} from '@/lib/sends';
import { changeOf, FigureStrip, SEND_COLUMNS, type StripFigure } from './parts';

const DAYS = 30;
const RECENT = 8;

export function HomeV2() {
  const { roles, confirmRoles, teamSeat } = useConsole();
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const seat = teamSeat !== null && !hasAccess(roles);
  const needsCheck = !seat && homeView(roles) === 'none';

  useEffect(() => {
    if (!needsCheck || confirmed) return;
    let current = true;
    void confirmRoles().then(() => {
      if (current) setConfirmed(true);
    });
    return () => {
      current = false;
    };
  }, [needsCheck, confirmed, confirmRoles]);

  const screen = homeScreen(roles, { confirmed });
  const elsewhere = seat || screen === 'composer';
  useEffect(() => {
    if (elsewhere) router.replace(APPROVAL_LIST_PATH);
  }, [elsewhere, router]);

  const canCompose = sendAccess(roles).people;
  if (elsewhere) return <StateCard loading title="Yükleniyor" />;
  return (
    <div className="space-y-6">
      <PageHeader
        title={sectionLabel('/')}
        actions={
          canCompose ? (
            <NavButton variant="primary" href={composeHref()}>
              <Plus aria-hidden />
              Yeni gönderim
            </NavButton>
          ) : undefined
        }
      />
      {screen === 'summary' ? <Summary /> : screen === 'checking' ? null : <HomeLock approver={screen === 'lockedApprover'} />}
    </div>
  );
}

function Summary() {
  const state = useApiQuery<SendSummary>('/mail_tasks/summary', { days: DAYS, recent: RECENT, kind: MANUAL_KINDS });

  if (state.status === 'error') {
    return (
      <StateCard {...loadFailureArt(state.error)} tone="danger" title="Özet yüklenemedi" description={state.error.message}>
        <Button variant="outline" onClick={() => void state.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  const summary = state.data;
  return (
    <>
      {summary && senderPaused(summary) ? <SenderPausedNotice /> : null}
      {summary && bulkHeldText(summary) ? <Notice tone="warning">{bulkHeldText(summary)}</Notice> : null}
      {summary ? <FigureStrip figures={figures(summary)} /> : <div className="shimmer-block h-[4.5rem] w-full rounded-lg" />}
      <Attention />
      <Section
        title="Son gönderimler"
        action={
          <Link href={SEND_LIST_PATH} className="text-2xs inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-secondary-foreground">
            Tümü
            <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        }
      >
        <DataList<Send>
          aria-label="Son gönderimler"
          rows={summary?.recent_sends ?? []}
          loading={!summary}
          skeletonRows={RECENT}
          columns={SEND_COLUMNS}
          getRowId={(send) => send.id}
          rowHref={(send) => sendHref(send.id)}
          rowLabel={(send) => templateLabel(send)}
          empty={{ title: 'Henüz gönderim yok.' }}
        />
      </Section>
    </>
  );
}

/** Dört sayı: bugün (dünle), son 7 gün (önceki 7 günle, 30 günlük çizgi), sırada, sorunlu. */
function figures(summary: SendSummary): StripFigure[] {
  const days = summary.daily_sent.map((day) => day.sent);
  const today = days.at(-1) ?? 0;
  const yesterday = days.at(-2) ?? 0;
  const week = days.slice(-7).reduce((sum, n) => sum + n, 0);
  const weekBefore = days.slice(-14, -7).reduce((sum, n) => sum + n, 0);
  const waiting = summary.queue_counts.pending + summary.queue_counts.processing;
  const failed = summary.send_counts.failed;
  return [
    { key: 'today', label: 'Bugün gönderilen', value: formatCount(today), change: changeOf(today, yesterday), note: `dün ${formatCount(yesterday)}` },
    {
      key: 'week',
      label: 'Son 7 gün',
      value: formatCount(week),
      change: changeOf(week, weekBefore),
      note: `önceki 7 gün ${formatCount(weekBefore)}`,
      trend: days,
    },
    { key: 'waiting', label: 'Sırada', value: formatCount(waiting), note: 'posta', tone: waiting > 0 ? 'busy' : undefined },
    {
      key: 'failed',
      label: 'Sorunlu gönderim',
      value: formatCount(failed),
      note: `son ${DAYS} gün`,
      tone: failed > 0 ? 'bad' : undefined,
      href: failed > 0 ? sendListHref({ status: 'failed' }) : undefined,
    },
  ];
}

const BASE_VIEW = readSendListView(new URLSearchParams());

/** Bekleyen işler tek listede; hiçbiri yoksa tek satır. */
function Attention() {
  const { roles, user } = useConsole();
  const approver = isApprover(roles);
  const waiting = useApiLoad(
    (api, signal) => (approver ? fetchApprovalPage(api, { state: 'pending', mine: false, page: 1 }, { approver }, signal) : Promise.resolve(null)),
    `home-waiting:${approver}`,
  );
  const returned = useApiLoad(
    (api, signal) => fetchApprovalPage(api, { state: 'returned', mine: true, page: 1 }, { approver }, signal),
    `home-returned:${approver}`,
  );
  const failed = useApiLoad((api, signal) => fetchSendPage(api, { ...BASE_VIEW, status: 'failed' }, user.sub || null, signal), 'home-failed');
  const sending = useApiLoad((api, signal) => fetchSendPage(api, { ...BASE_VIEW, status: 'sending' }, user.sub || null, signal), 'home-sending');

  const loading = [waiting, returned, failed, sending].some((q) => q.status === 'loading');
  const waitingItems = waiting.status === 'success' && waiting.data ? waiting.data.items.slice(0, 3) : [];
  const waitingTotal = waiting.status === 'success' && waiting.data ? waiting.data.total ?? waiting.data.items.length : 0;
  const returnedItems = returned.status === 'success' ? returned.data.items.slice(0, 3) : [];
  const failedItems = failed.status === 'success' ? failed.data.items.slice(0, 3) : [];
  const sendingItems = sending.status === 'success' ? sending.data.items.slice(0, 3) : [];
  const count = waitingItems.length + returnedItems.length + failedItems.length + sendingItems.length;

  return (
    <Section
      title="Dikkat isteyenler"
      action={
        waitingTotal > waitingItems.length ? (
          <Link href={APPROVAL_LIST_PATH} className="text-2xs font-medium text-muted-foreground hover:text-secondary-foreground">
            {formatCount(waitingTotal)} onay isteğinin tümü
          </Link>
        ) : undefined
      }
    >
      <ListPanel framed status={loading ? { kind: 'loading' } : count === 0 ? { kind: 'empty', message: 'Bekleyen iş yok.' } : { kind: 'ready' }}>
        {waitingItems.map((item) => (
          <ApprovalRow key={item.id} item={item} icon={<ClipboardCheck className="h-4 w-4 text-warning" aria-hidden />} lead="Kararını bekliyor" />
        ))}
        {returnedItems.map((item) => (
          <ApprovalRow key={item.id} item={item} icon={<Undo2 className="h-4 w-4 text-info" aria-hidden />} lead="Sana geri gönderildi" />
        ))}
        {failedItems.map((send) => (
          <SendRow key={send.id} send={send} icon={<AlertTriangle className="h-4 w-4 text-destructive" aria-hidden />} lead="Sorunlu" />
        ))}
        {sendingItems.map((send) => (
          <SendRow key={send.id} send={send} icon={<Loader className="h-4 w-4 text-warning" aria-hidden />} lead="Sürüyor" />
        ))}
      </ListPanel>
    </Section>
  );
}

function ApprovalRow({ item, icon, lead }: { item: ApprovalItem; icon: React.ReactNode; lead: string }) {
  const deadline = deadlineHint(item.deadline_at);
  return (
    <ListItem
      href={approvalHref(item.id)}
      leading={icon}
      title={
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="text-2xs shrink-0 text-subtle-foreground">{lead}</span>
          <span className="truncate">{approvalSubject(item)}</span>
        </span>
      }
      subtitle={
        <span className="tabular-nums">
          {approvalAudience(item).name} · {submitterName(item.submitter)} · <RelativeTime date={item.submitted_at} tooltip={false} />
        </span>
      }
      trailing={deadline ? <span className={`text-2xs tabular-nums ${deadline.urgent ? 'text-destructive' : 'text-muted-foreground'}`}>{deadline.text}</span> : null}
    />
  );
}

function SendRow({ send, icon, lead }: { send: Send; icon: React.ReactNode; lead: string }) {
  const figures = sendFigures(send.recipient_counts);
  return (
    <ListItem
      href={sendHref(send.id)}
      leading={icon}
      title={
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="text-2xs shrink-0 text-subtle-foreground">{lead}</span>
          <span className="truncate">{templateLabel(send)}</span>
        </span>
      }
      subtitle={
        <span className="tabular-nums">
          {audienceLabel(send.audience).name} · <RelativeTime date={send.created_at} tooltip={false} />
        </span>
      }
      trailing={
        <span className="text-2xs tabular-nums text-muted-foreground">
          {formatCount(figures.reached)} / {formatCount(figures.total)}
          {figures.notReached > 0 ? <span className="text-destructive"> · {formatCount(figures.notReached)} ulaşmadı</span> : null}
        </span>
      }
    />
  );
}
