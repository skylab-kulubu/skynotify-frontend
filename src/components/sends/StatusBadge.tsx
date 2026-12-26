import { RECIPIENT_SHOWN_LABEL, SEND_STATUS_LABEL, sendShownStatus, type RecipientShown, type Send, type SendStatus } from '@/lib/sends';
import { StatusText } from '@/components/common/StatusText';

const SEND_TROUBLE: readonly SendStatus[] = ['failed', 'fire_failed'];

/** The send's status as the list files it (sendShownStatus); as the API gives it where its recipients are not at hand. */
export function SendStatusBadge({ send }: { send: Pick<Send, 'status'> & Partial<Pick<Send, 'recipient_counts' | 'failures' | 'cancelled_at' | 'inbox_written'>> }) {
  const { recipient_counts, ...rest } = send;
  const status = recipient_counts ? sendShownStatus({ ...rest, recipient_counts }) : send.status;
  if (status === 'skipped') return <RecipientStatusBadge status="skipped" />;
  return <StatusText label={SEND_STATUS_LABEL[status]} trouble={SEND_TROUBLE.includes(status)} />;
}

export function RecipientStatusBadge({ status }: { status: RecipientShown }) {
  return <StatusText label={RECIPIENT_SHOWN_LABEL[status]} trouble={status === 'failed'} />;
}
