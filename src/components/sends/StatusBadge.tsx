import { RECIPIENT_SHOWN_LABEL, SEND_PAUSED_LABEL, SEND_STATUS_LABEL, sendShownStatus, type RecipientShown, type Send, type SendStatus } from '@/lib/sends';
import { ToneBadge, type Tone } from '@/components/common/ToneBadge';

const SEND_TONE: Readonly<Record<SendStatus, Tone>> = {
  sent: 'good',
  sending: 'busy',
  failed: 'bad',
  scheduled: 'idle',
  fire_failed: 'bad',
  cancelled: 'idle',
};

const RECIPIENT_TONE: Readonly<Record<RecipientShown, Tone>> = {
  sent: 'good',
  processing: 'busy',
  pending: 'idle',
  failed: 'bad',
  skipped: 'idle',
};

/** The send's status as the list files it (sendShownStatus); as the API gives it where its recipients are not at hand. */
export function SendStatusBadge({ send }: { send: Pick<Send, 'status'> & Partial<Pick<Send, 'recipient_counts' | 'failures' | 'paused_at' | 'paused_reason' | 'cancelled_at' | 'inbox_written'>> }) {
  const { recipient_counts, ...rest } = send;
  const status = recipient_counts ? sendShownStatus({ ...rest, recipient_counts }) : send.status;
  if (status === 'skipped') return <RecipientStatusBadge status="skipped" />;
  if (status === 'paused') return <PausedBadge reason={send.paused_reason} />;
  return <ToneBadge tone={SEND_TONE[status]} label={SEND_STATUS_LABEL[status]} />;
}

/** In red when the send paused itself, as too many of its recipients failed. */
export function PausedBadge({ reason }: { reason: Send['paused_reason'] }) {
  return <ToneBadge tone={reason === 'failure_rate' ? 'bad' : 'busy'} label={SEND_PAUSED_LABEL} />;
}

export function RecipientStatusBadge({ status }: { status: RecipientShown }) {
  return <ToneBadge tone={RECIPIENT_TONE[status]} label={RECIPIENT_SHOWN_LABEL[status]} />;
}
