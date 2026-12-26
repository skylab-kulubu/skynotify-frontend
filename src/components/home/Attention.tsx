'use client';

// Dikkat isteyenler: what waits, in one list. Requests waiting for the
// approver's decision (an approver only), requests returned to the viewer,
// sends with a problem in the last 30 days, scheduled ones that could not go,
// and sends still going: at most three of each, the whole list a row away when there are more. Each kind
// says its own failure in its own row, so one that does not load leaves
// the rest. Nothing waiting is one line: "Bekleyen iş yok."

import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle, CalendarX, CirclePause, CircleSlash, ChevronRight, ClipboardCheck, Loader, RotateCw, Undo2 } from 'lucide-react';
import { Button, ListItem, ListPanel, RelativeTime, Section } from '@skylab-kulubu/skylcn-ui';
import { useCan } from '@/components/layout/ConsoleContext';
import type { ApiPage } from '@/lib/api/client';
import { useApiLoad, type Query } from '@/lib/api/react';
import {
  approvalAudience,
  approvalHref,
  approvalListHref,
  approvalSubject,
  answerBy,
  deadlineHint,
  fetchApprovalPage,
  submitterName,
  type ApprovalItem,
} from '@/lib/mail-approvals/approvals';
import {
  sendAudienceLabel,
  fetchSendPage,
  formatCount,
  readSendListView,
  sendFigures,
  allSkipped,
  pausedLabel,
  RECIPIENT_SHOWN_LABEL,
  SEND_STATUS_LABEL,
  sendHref,
  sendListHref,
  sendShownStatus,
  templateLabel,
  type Send,
} from '@/lib/sends';
import { ATTENTION_ROWS, moreLabel } from './figures';

const BASE_VIEW = readSendListView(new URLSearchParams());

type Kind = 'pending' | 'returned' | 'failed' | 'fire_failed' | 'sending';

/** What a kind failed to load says in its row. */
const FAILED_TEXT: Readonly<Record<Kind, string>> = {
  pending: 'Kararını bekleyen istekler okunamadı.',
  returned: 'Sana geri gönderilen istekler okunamadı.',
  failed: 'Sorunlu gönderimler okunamadı.',
  fire_failed: 'Başlatılamayan gönderimler okunamadı.',
  sending: 'Süren gönderimler okunamadı.',
};

/**
 * `failed` is the sends with a problem over the summary's days, which the
 * figures read too: null data until the summary says its first day, as
 * `failedHref` is null until then. `notStarted` is the scheduled sends that
 * could not go over the same days: null when the summary has none.
 */
export function Attention({
  failed,
  failedHref,
  notStarted,
  notStartedHref,
}: {
  failed: Query<ApiPage<Send> | null>;
  failedHref: string | null;
  notStarted: Query<ApiPage<Send> | null>;
  notStartedHref: string;
}) {
  const approver = useCan('approval.decide');
  const viewer = { approver };
  const pending = useApiLoad(
    (api, signal) => (approver ? fetchApprovalPage(api, { state: 'pending', mine: false, page: 1 }, viewer, signal) : Promise.resolve(null)),
    `home-pending:${approver}`,
  );
  const returned = useApiLoad(
    (api, signal) => fetchApprovalPage(api, { state: 'returned', mine: true, page: 1 }, viewer, signal),
    `home-returned:${approver}`,
  );
  const sending = useApiLoad((api, signal) => fetchSendPage(api, { ...BASE_VIEW, status: 'sending' }, null, signal), 'home-sending');

  const loading = [pending, returned, failed, notStarted, sending].some((query) => query.status === 'loading') || (failed.status === 'success' && !failed.data);
  const groups: ReactNode[] = [];
  let shown = 0;

  const approvals = (kind: 'pending' | 'returned', query: Query<ApiPage<ApprovalItem> | null>, icon: ReactNode, lead: string, href: string) => {
    if (query.status === 'error') {
      groups.push(<FailedRow key={kind} kind={kind} retry={query.reload} />);
      shown += 1;
      return;
    }
    if (query.status !== 'success' || !query.data) return;
    const items = query.data.items.slice(0, ATTENTION_ROWS);
    const total = query.data.total ?? query.data.items.length;
    groups.push(...items.map((item) => <ApprovalRow key={item.id} item={item} icon={icon} lead={lead} />));
    if (total > items.length) groups.push(<MoreRow key={`${kind}-more`} href={href} label={moreLabel(total, kind)} />);
    shown += items.length;
  };
  const sends = (kind: 'failed' | 'fire_failed' | 'sending', query: Query<ApiPage<Send> | null>, icon: ReactNode, lead: string, href: string) => {
    if (query.status === 'error') {
      groups.push(<FailedRow key={kind} kind={kind} retry={query.reload} />);
      shown += 1;
      return;
    }
    if (query.status !== 'success' || !query.data) return;
    const items = query.data.items.slice(0, ATTENTION_ROWS);
    const total = query.data.total ?? query.data.items.length;
    groups.push(...items.map((send) => <SendRow key={`${kind}-${send.id}`} send={send} {...(ownWords(send) ?? { icon, lead })} />));
    if (total > items.length) groups.push(<MoreRow key={`${kind}-more`} href={href} label={moreLabel(total, kind)} />);
    shown += items.length;
  };

  approvals(
    'pending',
    pending,
    <ClipboardCheck className="h-4 w-4 text-warning" aria-hidden />,
    'Kararını bekliyor',
    approvalListHref({ state: 'pending', mine: false, page: 1 }, viewer),
  );
  approvals(
    'returned',
    returned,
    <Undo2 className="h-4 w-4 text-info" aria-hidden />,
    'Sana geri gönderildi',
    approvalListHref({ state: 'returned', mine: true, page: 1 }, viewer),
  );
  sends('failed', failed, <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden />, 'Sorunlu', failedHref ?? sendListHref({ status: 'failed' }));
  sends('fire_failed', notStarted, <CalendarX className="h-4 w-4 text-destructive" aria-hidden />, 'Başlatılamadı', notStartedHref);
  sends('sending', sending, <Loader className="h-4 w-4 text-warning" aria-hidden />, 'Sürüyor', sendListHref({ status: 'sending' }));

  return (
    <Section title="Dikkat isteyenler" aria-label="Dikkat isteyenler">
      <ListPanel framed status={loading ? { kind: 'loading' } : shown === 0 ? { kind: 'empty', message: 'Bekleyen iş yok.' } : { kind: 'ready' }}>
        {groups}
      </ListPanel>
    </Section>
  );
}

/** What the send list says of a send in place of its group's word: the API files a paused or a cancelled one by its recipients, and one that skipped them all among the failed. */
function ownWords(send: Send): { icon: ReactNode; lead: string } | null {
  const status = sendShownStatus(send);
  if (status === 'paused') {
    return { icon: <CirclePause className={`h-4 w-4 ${send.paused_reason === 'failure_rate' ? 'text-destructive' : 'text-warning'}`} aria-hidden />, lead: pausedLabel(send.paused_reason) };
  }
  const lead = status === 'cancelled' ? SEND_STATUS_LABEL.cancelled : allSkipped(send) ? RECIPIENT_SHOWN_LABEL.skipped : null;
  return lead ? { icon: <CircleSlash className="h-4 w-4 text-muted-foreground" aria-hidden />, lead } : null;
}

/**
 * One row: skylcn ListItem's look, the whole row a link named by what it is
 * ("Kararını bekliyor: Kasım bülteni"), where ListItem names its link only
 * by a title given as text.
 */
function Row({ href, label, icon, lead, title, subtitle, trailing }: { href: string; label: string; icon: ReactNode; lead: string; title: string; subtitle: ReactNode; trailing: ReactNode }) {
  return (
    <div data-attention-row className="group/row relative transition-colors duration-(--motion-duration-fast) hover:bg-row-highlight">
      <Link href={href} className="absolute inset-0 outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <span className="sr-only">{label}</span>
      </Link>
      <div className="flex items-center gap-3 px-3 py-2.5 pointer-coarse:py-3">
        {icon}
        <div className="min-w-0 flex-1">
          {/* On a phone the lead goes above the title, which keeps the row's width. */}
          <p className="flex min-w-0 flex-col text-sm font-medium text-secondary-foreground transition-colors group-hover/row:text-foreground-strong sm:flex-row sm:items-baseline sm:gap-2">
            <span className="text-2xs shrink-0 font-normal text-subtle-foreground">{lead}</span>
            <span className="max-sm:line-clamp-2 sm:truncate">{title}</span>
          </p>
          <p className="text-3xs mt-0.5 truncate text-subtle-foreground">{subtitle}</p>
        </div>
        <div className="flex items-center gap-1">
          {trailing}
          <span className="pointer-events-none inline-flex size-6 items-center justify-center text-muted-foreground transition-colors group-hover/row:text-skylab-300">
            <ChevronRight className="size-4 transition-transform duration-(--motion-duration-fast) group-hover/row:translate-x-0.5" aria-hidden />
          </span>
        </div>
      </div>
    </div>
  );
}

function ApprovalRow({ item, icon, lead }: { item: ApprovalItem; icon: ReactNode; lead: string }) {
  const deadline = deadlineHint(answerBy(item));
  const subject = approvalSubject(item);
  return (
    <Row
      href={approvalHref(item.id)}
      label={`${lead}: ${subject}`}
      icon={icon}
      lead={lead}
      title={subject}
      subtitle={
        <span className="tabular-nums">
          {approvalAudience(item).name} · {submitterName(item.submitter)} · <RelativeTime date={item.submitted_at} tooltip={false} />
        </span>
      }
      trailing={deadline ? <span className={`text-2xs tabular-nums ${deadline.urgent ? 'text-destructive' : 'text-muted-foreground'}`}>{deadline.text}</span> : null}
    />
  );
}

function SendRow({ send, icon, lead }: { send: Send; icon: ReactNode; lead: string }) {
  const figures = sendFigures(send);
  const name = templateLabel(send);
  return (
    <Row
      href={sendHref(send.id)}
      label={`${lead}: ${name}`}
      icon={icon}
      lead={lead}
      title={name}
      subtitle={
        <span className="tabular-nums">
          {sendAudienceLabel(send).name} · <RelativeTime date={send.created_at} tooltip={false} />
        </span>
      }
      trailing={
        figures.total === 0 ? null : (
          <span className="text-2xs tabular-nums text-muted-foreground">
            {formatCount(figures.reached)} / {formatCount(figures.total)}
            {figures.notReached > 0 ? <span className="text-destructive"> · {formatCount(figures.notReached)} ulaşmadı</span> : figures.skipped > 0 ? ` · ${formatCount(figures.skipped)} gönderilmedi` : null}
          </span>
        )
      }
    />
  );
}

function MoreRow({ href, label }: { href: string; label: string }) {
  return <ListItem href={href} title={label} className="[&_p]:text-xs [&_p]:font-normal [&_p]:text-muted-foreground" />;
}

function FailedRow({ kind, retry }: { kind: Kind; retry: () => Promise<void> }) {
  return (
    <ListItem
      leading={<AlertTriangle className="h-4 w-4 text-destructive" aria-hidden />}
      title={<span className="text-xs text-secondary-foreground">{FAILED_TEXT[kind]}</span>}
      trailing={
        <Button variant="ghost" size="sm" onClick={() => void retry()}>
          <RotateCw aria-hidden />
          Tekrar dene
        </Button>
      }
    />
  );
}
