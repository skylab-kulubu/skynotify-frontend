'use client';

// What Özet shows one who reads the sends: the sender's state when it asks
// for attention, the figures, Dikkat isteyenler, the sender engine, the last
// sends and, to the auditor, the CSV downloads and the test mails. The summary
// is one call, the engine's state in it; the sends with a problem in the last
// 30 days are one more, read once for both their figure and their rows.

import Link from 'next/link';
import { useMemo } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { Button, DataList, Notice, Section, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { FigureStrip } from '@/components/common/FigureStrip';
import { NavButton } from '@/components/common/NavButton';
import { SEND_COLUMNS } from '@/components/common/send-columns';
import { loadFailureArt } from '@/components/common/load-failure';
import { SenderPausedNotice } from '@/components/sends/SenderPaused';
import { useApiLoad, useApiQuery } from '@/lib/api/react';
import { bulkHeldText } from '@/lib/send-controls';
import { sendAccess } from '@/lib/send-form/access';
import {
  composeHref,
  fetchSendPage,
  MANUAL_KINDS,
  readSendListView,
  SEND_LIST_PATH,
  sendHref,
  sendListHref,
  senderPaused,
  templateLabel,
  type Send,
  type SendSummary,
} from '@/lib/sends';
import { Attention } from './Attention';
import { CsvDownloadsSection } from './CsvDownloads';
import { SendEngineSection } from './SendEngine';
import { TestMailsSection } from './TestMails';
import { failedListHref, homeFigures, SUMMARY_DAYS, summaryStart } from './figures';

const RECENT = 8;

/** The table's columns, none sortable: the last sends come newest first and stay so. */
const RECENT_COLUMNS = SEND_COLUMNS.map((column) => ({ ...column, sortable: false }));

const BASE_VIEW = readSendListView(new URLSearchParams());

export function HomeSummary() {
  const { can } = useConsole().access;
  // The sends people make: the mail services send by themselves (codes, tickets) stay on the list's other tab.
  const state = useApiQuery<SendSummary>('/mail_tasks/summary', { days: SUMMARY_DAYS, recent: RECENT, kind: MANUAL_KINDS });
  const summary = state.data;
  // The sends with a problem over the summary's own days: asked once its first day is known.
  const from = summary ? summaryStart(summary) : null;
  const failed = useApiLoad(
    (api, signal) => (from ? fetchSendPage(api, { ...BASE_VIEW, status: 'failed', from }, null, signal) : Promise.resolve(null)),
    `home-failed:${from ?? ''}`,
  );
  // The scheduled ones that could not go: asked only when the summary counts any (an older backend does not know the status).
  const anyNotStarted = (summary?.send_counts.fire_failed ?? 0) > 0;
  const notStarted = useApiLoad(
    (api, signal) => (from && anyNotStarted ? fetchSendPage(api, { ...BASE_VIEW, status: 'fire_failed', from }, null, signal) : Promise.resolve(null)),
    `home-fire-failed:${from ?? ''}:${anyNotStarted}`,
  );
  const canCompose = sendAccess(can).people;

  const failedCount = failed.status === 'success' && failed.data ? (failed.data.total ?? failed.data.items.length) : failed.status === 'error' ? 'error' : null;
  const figures = useMemo(() => (summary ? homeFigures(summary, failedCount) : null), [summary, failedCount]);

  if (state.status === 'error') {
    return (
      <StateCard {...loadFailureArt(state.error)} tone="danger" title="Özet yüklenemedi" description={state.error.message}>
        <Button variant="outline" onClick={() => void state.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }

  return (
    <>
      {summary && senderPaused(summary) ? <SenderPausedNotice /> : null}
      {summary && bulkHeldText(summary) ? <Notice tone="warning">{bulkHeldText(summary)}</Notice> : null}
      {figures ? <FigureStrip figures={figures} /> : <div className="shimmer-block h-[4.5rem] w-full rounded-lg" aria-hidden />}
      <Attention
        failed={failed}
        failedHref={from ? failedListHref(from) : null}
        notStarted={notStarted}
        notStartedHref={sendListHref({ status: 'fire_failed', from: from ?? '' })}
      />
      {summary ? <SendEngineSection summary={summary} /> : null}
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
          columns={RECENT_COLUMNS}
          getRowId={(send) => send.id}
          rowHref={(send) => sendHref(send.id)}
          rowLabel={(send) => templateLabel(send)}
          empty={{
            title: 'Henüz gönderim yok.',
            level: 3,
            children: canCompose ? (
              <NavButton variant="outline" href={composeHref()}>
                <Plus aria-hidden />
                Yeni gönderim
              </NavButton>
            ) : undefined,
          }}
        />
      </Section>
      <CsvDownloadsSection />
      <TestMailsSection />
    </>
  );
}
