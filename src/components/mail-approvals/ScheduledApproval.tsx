'use client';

// An approved request that waits for its time: an approver gives it another
// or sends it now, and its submitter or an approver cancels it. A refusal
// that means the request moved on is followed by the request as it is now.

import { useState } from 'react';
import { Button, ConfirmDialog } from '@skylab-kulubu/skylcn-ui';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { asApiError } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import type { ViewerActions } from '@/lib/mail-approvals/actions';
import type { MailApproval } from '@/lib/mail-approvals/approvals';
import { approvalsChanged } from '@/lib/mail-approvals/changes';
import { approvalRefusal, type ApprovalActionName } from '@/lib/mail-approvals/refusals';
import type { NoticeData } from '@/lib/notice';
import { scheduleInput, scheduleWords, timeRefusal } from '@/lib/send-schedule';
import { TimeChoice, pickedTime, type TimePick } from './TimeChoice';

export function ScheduledApprovalActions({
  approval,
  actions,
  onNotice,
  reload,
}: {
  approval: MailApproval;
  actions: ViewerActions;
  onNotice: (notice: NoticeData | null) => void;
  reload: () => Promise<void>;
}) {
  const api = useApi();
  const at = approval.schedule?.scheduled_at ?? '';
  const [open, setOpen] = useState<'reschedule' | 'cancel' | null>(null);
  const [pick, setPick] = useState<TimePick>(() => ({ kind: 'other', when: scheduleInput(at) }));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = `/mail_approvals/${encodeURIComponent(approval.id)}`;

  function show(next: 'reschedule' | 'cancel') {
    onNotice(null);
    setProblem(null);
    setPick({ kind: 'other', when: scheduleInput(at) });
    setOpen(next);
  }

  async function run(action: Extract<ApprovalActionName, 'reschedule' | 'cancel'>, ask: () => Promise<string>) {
    setBusy(true);
    try {
      const text = await ask();
      approvalsChanged();
      await reload();
      onNotice({ tone: 'success', text });
    } catch (thrown) {
      const wrongTime = timeRefusal(asApiError(thrown));
      if (wrongTime) {
        setProblem(wrongTime);
        setBusy(false);
        return;
      }
      const refusal = approvalRefusal(thrown, action);
      if (refusal.reload) await reload();
      onNotice({ tone: 'error', text: refusal.text });
    }
    setOpen(null);
    setBusy(false);
  }

  function reschedule() {
    const picked = pickedTime(pick);
    setProblem(picked.ok ? null : picked.problem);
    if (!picked.ok) return;
    const { goes } = picked;
    void run('reschedule', async () => {
      const answer = await api.patch<MailApproval>(`${path}/schedule`, goes.kind === 'other' ? { scheduled_at: goes.at } : { send_now: true });
      return goes.kind === 'other' ? `Gidiş zamanı değişti: ${scheduleWords(answer.schedule?.scheduled_at ?? goes.at)}.` : 'Gönderim yarım dakika içinde başlar.';
    });
  }

  const can = (action: 'reschedule' | 'cancel') => actions.actions.includes(action);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {can('reschedule') ? (
          <Button variant="outline" onClick={() => show('reschedule')} disabled={busy}>
            Zamanı değiştir…
          </Button>
        ) : null}
        {can('cancel') ? (
          <Button variant="destructive" onClick={() => show('cancel')} disabled={busy}>
            Gönderimi iptal et…
          </Button>
        ) : null}
      </div>
      <PanelDialog isOpen={open === 'reschedule'} onClose={busy ? () => {} : () => setOpen(null)} title="Gidiş zamanını değiştir">
        <TimeChoice requested={null} value={pick} onChange={setPick} problem={problem} disabled={busy} />
        <PrimaryActions
          onCancel={() => setOpen(null)}
          onConfirm={reschedule}
          cancelLabel="Vazgeç"
          confirmLabel={pick.kind === 'now' ? 'Hemen gönder' : 'Kaydet'}
          pendingLabel="Kaydediliyor…"
          isPending={busy}
        />
      </PanelDialog>
      <ConfirmDialog
        open={open === 'cancel'}
        onOpenChange={(next) => (next ? undefined : setOpen(null))}
        title="Gönderim iptal edilsin mi?"
        description={`${scheduleWords(at)} için onaylandı. İptal edilirse gönderilmez; isteyen düzenleyip yeniden sunabilir.`}
        actionLabel="Gönderimi iptal et"
        cancelLabel="Vazgeç"
        destructive
        pending={busy}
        onAction={() =>
          void run('cancel', async () => {
            await api.post<MailApproval>(`${path}/cancel`);
            return 'Gönderim iptal edildi.';
          })
        }
      />
    </>
  );
}
