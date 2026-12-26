'use client';

// A send's controls: pause, resume and cancel among the actions at the top of
// its page, and what the page says while it is paused or once it was
// cancelled. A cancel asks first: it cannot be undone. The page's header lays
// the actions out (OverflowActions), so this gives them as actions plus the
// dialog and the error line they need.

import { useState, type ReactNode } from 'react';
import { ConfirmDialog, Notice, type OverflowAction } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { StatusSeparator, StatusText } from '@/components/common/StatusText';
import { useApi } from '@/lib/api/react';
import { CONTROL_LABEL, cancelConfirmText, controlNotice, controlRefusal, controlSend, sendControls, type SendControl } from '@/lib/send-controls';
import { neverWentOut, scheduleNotice } from '@/lib/send-schedule';
import type { Send } from '@/lib/sends';

/** "Duraklatıldı" or "İptal edildi" beside the send's status; one cancelled before its time says so as its status. */
export function SendControlBadge({ send }: { send: Send }) {
  if (neverWentOut(send)) return null;
  if (!send.cancelled_at && !send.paused_at) return null;
  return (
    <>
      <StatusSeparator />
      {send.cancelled_at ? <StatusText label="İptal edildi" /> : <StatusText label="Duraklatıldı" trouble={send.paused_reason === 'failure_rate'} />}
    </>
  );
}

export function SendControlNotice({ send }: { send: Send }) {
  const notice = scheduleNotice(send) ?? controlNotice(send);
  if (!notice) return null;
  return (
    <Notice tone={notice.tone} title={notice.title}>
      {notice.text}
    </Notice>
  );
}

const BUSY_LABEL: Readonly<Record<SendControl, string>> = {
  pause: 'Duraklatılıyor…',
  resume: 'Sürdürülüyor…',
  cancel: 'İptal ediliyor…',
};

/**
 * The controls the viewer may use on the send, as header actions (none when
 * there are none), the cancel's confirmation and a refusal's line.
 */
export function useSendControls(
  send: Send,
  onChanged: () => Promise<void>,
  /** Reads the send again quietly: a refusal means the page is behind. */
  onRefresh: () => Promise<unknown>,
): { actions: OverflowAction[]; dialog: ReactNode; problem: string | null; busy: boolean } {
  const api = useApi();
  const { access: { can }, user } = useConsole();
  const [busy, setBusy] = useState<SendControl | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const controls = sendControls(send, { can, sub: user.sub });

  async function run(control: SendControl) {
    setBusy(control);
    setProblem(null);
    try {
      await controlSend(api, send.id, control);
      await onChanged();
    } catch (error) {
      setProblem(controlRefusal(send, error));
      await onRefresh();
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  }

  const actions = controls.map(
    (control): OverflowAction => ({
      key: control,
      label: busy === control ? BUSY_LABEL[control] : CONTROL_LABEL[control],
      disabled: busy !== null,
      onSelect: control === 'cancel' ? () => setConfirming(true) : () => void run(control),
    }),
  );

  const dialog =
    controls.length > 0 ? (
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Gönderim iptal edilsin mi?"
        description={cancelConfirmText(send)}
        actionLabel="Gönderimi iptal et"
        cancelLabel="Vazgeç"
        destructive
        pending={busy === 'cancel'}
        onAction={() => void run('cancel')}
      />
    ) : null;

  return { actions, dialog, problem, busy: busy !== null };
}
