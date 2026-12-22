import { RECIPIENT_SHOWN_LABEL, SEND_STATUS_LABEL, sendState, type RecipientStatus, type Send, type SendStatus } from '@/lib/sends';
import { ToneBadge, type Tone } from '@/components/common/ToneBadge';

const SEND_TONE: Readonly<Record<SendStatus, Tone>> = {
  sent: 'good',
  sending: 'busy',
  failed: 'bad',
  scheduled: 'idle',
  fire_failed: 'bad',
};

const RECIPIENT_TONE: Readonly<Record<RecipientStatus, Tone>> = {
  sent: 'good',
  processing: 'busy',
  pending: 'idle',
  failed: 'bad',
};

export function SendStatusBadge({ send }: { send: Pick<Send, 'status' | 'schedule'> }) {
  const state = sendState(send);
  if (state === 'cancelled') return <ToneBadge tone="idle" label="İptal edildi" />;
  return <ToneBadge tone={SEND_TONE[state]} label={SEND_STATUS_LABEL[state]} />;
}

export function RecipientStatusBadge({ status }: { status: RecipientStatus }) {
  return <ToneBadge tone={RECIPIENT_TONE[status]} label={RECIPIENT_SHOWN_LABEL[status]} />;
}
