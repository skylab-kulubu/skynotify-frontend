'use client';

// The submitter takes their own waiting request back: no approver decides it
// any more, and they submit it again when they want. A refusal that means the
// request moved on is followed by the request as it is now.

import { useState } from 'react';
import { Button, ConfirmDialog } from '@skylab-kulubu/skylcn-ui';
import { useApi } from '@/lib/api/react';
import type { MailApproval } from '@/lib/mail-approvals/approvals';
import { approvalsChanged } from '@/lib/mail-approvals/changes';
import { approvalRefusal } from '@/lib/mail-approvals/refusals';
import type { NoticeData } from '@/lib/notice';

export function WithdrawRequest({
  approval,
  disabled = false,
  onNotice,
  reload,
}: {
  approval: MailApproval;
  disabled?: boolean;
  onNotice: (notice: NoticeData | null) => void;
  reload: () => Promise<void>;
}) {
  const api = useApi();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function withdraw() {
    setBusy(true);
    try {
      await api.post<MailApproval>(`/mail_approvals/${encodeURIComponent(approval.id)}/withdraw`);
      approvalsChanged();
      await reload();
      onNotice({ tone: 'success', text: 'İstek geri çekildi.' });
    } catch (thrown) {
      const refusal = approvalRefusal(thrown, 'withdraw');
      if (refusal.reload) await reload();
      onNotice({ tone: 'error', text: refusal.text });
    }
    setOpen(false);
    setBusy(false);
  }

  return (
    <>
      <Button
        variant="outline"
        disabled={disabled || busy}
        onClick={() => {
          onNotice(null);
          setOpen(true);
        }}
      >
        İsteği geri çek…
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => (next || busy ? undefined : setOpen(false))}
        title="İstek geri çekilsin mi?"
        description="Onaycılar artık karar veremez ve gönderilmez. İstersen düzenleyip yeniden sunabilirsin."
        actionLabel="Geri çek"
        cancelLabel="Vazgeç"
        pending={busy}
        onAction={() => void withdraw()}
      />
    </>
  );
}
