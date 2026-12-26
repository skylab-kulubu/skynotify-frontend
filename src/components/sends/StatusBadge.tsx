import { allSkipped, RECIPIENT_SHOWN_LABEL, SEND_STATUS_LABEL, type RecipientShown, type Send, type SendStatus } from '@/lib/sends';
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

/** The send's status; one whose every recipient was skipped is no trouble, though the API counts it as failed. */
export function SendStatusBadge({ send }: { send: Pick<Send, 'status'> & Partial<Pick<Send, 'recipient_counts' | 'failures'>> }) {
  const { recipient_counts, ...rest } = send;
  if (send.status === 'failed' && recipient_counts && allSkipped({ ...rest, recipient_counts })) return <RecipientStatusBadge status="skipped" />;
  return <ToneBadge tone={SEND_TONE[send.status]} label={SEND_STATUS_LABEL[send.status]} />;
}

export function RecipientStatusBadge({ status }: { status: RecipientShown }) {
  return <ToneBadge tone={RECIPIENT_TONE[status]} label={RECIPIENT_SHOWN_LABEL[status]} />;
}
