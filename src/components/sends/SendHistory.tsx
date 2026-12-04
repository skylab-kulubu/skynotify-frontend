'use client';

// A send's Geçmiş tab (skynotify-backend B3): what happened to it, oldest
// first — who made it or asked for it, who paused, resumed or cancelled it or
// retried its failures, the mailer's retries, when it finished and the
// numbers each step tells.

import Link from 'next/link';
import {
  Ban,
  CheckCircle2,
  FileCheck2,
  History,
  ListPlus,
  Lock,
  MailX,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  type LucideIcon,
} from 'lucide-react';
import { Button, StateCard, Timeline, type TimelineItem } from '@skylab-kulubu/skylcn-ui';
import { useApiLoad } from '@/lib/api/react';
import { approvalHref } from '@/lib/mail-approvals/approvals';
import { eventCounts, eventLine, eventTime, eventTone, fetchSendEvents, type SendEvent, type SendEventKind } from '@/lib/send-events';
import type { Send } from '@/lib/sends';
import { loadFailureArt } from '@/components/common/load-failure';

const ICON: Partial<Record<SendEventKind, LucideIcon>> = {
  created: Plus,
  queued: ListPlus,
  paused: Pause,
  resumed: Play,
  retried: RotateCw,
  cancelled: Ban,
  finished: CheckCircle2,
  bounced: MailX,
  retry_requested: RotateCcw,
};

/** The numbers, a note, and on the request's first step a link to it. */
function EventDetail({ event, approval }: { event: SendEvent; approval: string | null }) {
  const counts = eventCounts(event);
  const note = event.note?.trim();
  if (counts.length === 0 && !note && !approval) return null;
  return (
    <span className="flex flex-col gap-0.5">
      {counts.length > 0 ? <span className="tabular-nums">{counts.join(' · ')}</span> : null}
      {note ? (
        <span className="break-words whitespace-pre-line text-secondary-foreground">
          {event.kind === 'approval_rejected' ? 'Gerekçe: ' : 'Not: '}“{note}”
        </span>
      ) : null}
      {approval ? (
        <Link href={approvalHref(approval)} className="text-skylab-300 w-fit hover:underline">
          Onay isteği
        </Link>
      ) : null}
    </span>
  );
}

function timelineItems(events: readonly SendEvent[]): TimelineItem[] {
  const first = events.findIndex((event) => event.approval_id);
  return events.map((event, index) => timelineItem(event, index, index === first ? event.approval_id ?? null : null));
}

function timelineItem(event: SendEvent, index: number, approval: string | null): TimelineItem {
  const { who, what } = eventLine(event);
  return {
    id: `${index}:${event.kind}`,
    title: who ? (
      <>
        <span className="font-semibold">{who}</span> <span className="font-normal text-secondary-foreground">{what}</span>
      </>
    ) : (
      what
    ),
    description: <EventDetail event={event} approval={approval} />,
    time: eventTime(event),
    icon: ICON[event.kind] ?? FileCheck2,
    tone: eventTone(event),
  };
}

export function SendHistory({ send }: { send: Send }) {
  // A pause, a resume, a cancel or a retry on this page changes the send: the history is read again.
  const state = useApiLoad(
    (api, signal) => fetchSendEvents(api, send.id, signal),
    `${send.id}:events:${send.paused_at ?? ''}:${send.cancelled_at ?? ''}:${send.retry_rounds ?? 0}`,
  );

  return (
    <section aria-labelledby="history-title" className="space-y-3">
      <h2 id="history-title" className="sr-only">
        Geçmiş
      </h2>
      {state.status === 'loading' ? (
        <StateCard loading title="Geçmiş yükleniyor" />
      ) : state.status === 'error' ? (
        state.error.status === 403 ? (
          <StateCard icon={Lock} title="Geçmişi görme yetkin yok" />
        ) : (
          <StateCard {...loadFailureArt(state.error)} tone="danger" title="Geçmiş yüklenemedi" description={state.error.message}>
            <Button variant="outline" onClick={() => void state.reload()}>
              Tekrar dene
            </Button>
          </StateCard>
        )
      ) : state.data.length === 0 ? (
        <StateCard icon={History} title="Kayıt yok" />
      ) : (
        <Timeline items={timelineItems(state.data)} className="max-w-2xl" />
      )}
    </section>
  );
}
