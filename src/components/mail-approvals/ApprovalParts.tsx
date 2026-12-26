'use client';

import Link from 'next/link';
import { ToneBadge, type Tone } from '@/components/common/ToneBadge';
import { useCan } from '@/components/layout/ConsoleContext';
import { formatClubTime } from '@/lib/format';
import {
  APPROVAL_STATE_LABEL,
  APPROVED_SCHEDULE_LABEL,
  RECIPIENTS_ANCHOR,
  answerBy,
  approvedSchedule,
  deadlineHint,
  effectiveState,
  isWaiting,
  submitterAddress,
  submitterName,
  type ApprovalItem,
  type ApprovalState,
  type ApprovalSubmitter,
  type ApprovedSchedule,
} from '@/lib/mail-approvals/approvals';
import { sendHref } from '@/lib/sends';

const STATE_TONE: Readonly<Record<ApprovalState, Tone>> = {
  pending: 'busy',
  returned: 'busy',
  approved: 'good',
  rejected: 'bad',
  declined: 'idle',
  expired: 'idle',
  withdrawn: 'idle',
};

const SCHEDULE_TONE: Readonly<Record<ApprovedSchedule, Tone>> = { scheduled: 'busy', fire_failed: 'bad', cancelled: 'idle' };

/** The state; of an approved request with a time of its own, where that stands: waiting, given up or cancelled. */
export function ApprovalStateBadge({ state, schedule }: { state: ApprovalState } & Pick<ApprovalItem, 'schedule'>) {
  const stands = approvedSchedule({ state, schedule });
  if (stands) return <ToneBadge tone={SCHEDULE_TONE[stands]} label={APPROVED_SCHEDULE_LABEL[stands]} />;
  return <ToneBadge tone={STATE_TONE[state]} label={APPROVAL_STATE_LABEL[state]} />;
}

/**
 * When a request's time runs out, in the club's zone, and how long is left:
 * only while it waits for someone. An expired one says so; a decided one has
 * no deadline any more.
 */
export function Deadline({ item, now = new Date(), inline = false }: { item: Pick<ApprovalItem, 'state' | 'deadline_at' | 'schedule'>; now?: Date; inline?: boolean }) {
  const state = effectiveState(item, now);
  if (state === 'expired') return <span className="text-muted-foreground">Süresi doldu</span>;
  if (!isWaiting(state)) return <span className="text-faint-foreground">—</span>;
  const by = answerBy(item, now);
  const hint = deadlineHint(by, now);
  return (
    <span className={inline ? 'inline-flex flex-wrap items-baseline gap-x-1.5' : 'flex flex-col'}>
      <span className="text-secondary-foreground tabular-nums">{formatClubTime(by)}</span>
      {hint ? <span className={`text-2xs ${hint.urgent ? 'text-warning' : 'text-subtle-foreground'}`}>{hint.text}</span> : null}
    </span>
  );
}

/**
 * Where an approved request's sends are, for someone who reads sends: its
 * one send, or — one per person — the people on the page, each beside theirs.
 */
export function SendsLink({ item, className = 'text-sm' }: { item: Pick<ApprovalItem, 'task_ids'>; className?: string }) {
  const canSeeSends = useCan('send.read');
  const sends = item.task_ids;
  if (!canSeeSends || sends.length === 0) return null;
  const style = `text-skylab-300 hover:underline ${className}`;
  return sends.length === 1 ? (
    <Link href={sendHref(sends[0])} className={style}>
      Gönderimi gör
    </Link>
  ) : (
    <a href={`#${RECIPIENTS_ANCHOR}`} className={style}>
      Gönderimleri gör
    </a>
  );
}

/** Who submitted it: a name and, under it, when (`at`) or else the address; Silinmiş kullanıcı has none. */
export function Submitter({ submitter, at }: { submitter: ApprovalSubmitter; at?: string }) {
  const name = submitterName(submitter);
  const email = submitterAddress(submitter);
  const under = at ? formatClubTime(at) : email && email !== name ? email : null;
  return (
    <span className="flex max-w-[14rem] min-w-0 flex-col" title={email ?? undefined}>
      <span className="truncate text-secondary-foreground">{name}</span>
      {under ? <span className={`text-2xs truncate text-subtle-foreground ${at ? 'tabular-nums' : ''}`}>{under}</span> : null}
    </span>
  );
}
