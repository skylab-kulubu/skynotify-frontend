'use client';

// A send submitted for approval (ticket 20) once the sender confirms it: a
// new request (`POST /mail_approvals`) or a rejected or declined one again
// (`…/resubmit`). It lands on the request's page, which says whether the
// approvers were told; a refusal is said on the form, in the words
// mail-approvals/refusals.ts has for it, and what it found wrong with a
// person is put on their row.

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApi } from '@/lib/api/react';
import { approvalHref, notificationNote, type MailApproval } from '@/lib/mail-approvals/approvals';
import { approvalsChanged } from '@/lib/mail-approvals/changes';
import type { ApprovalRequest } from '@/lib/mail-approvals/edit';
import { submissionRefusal, type SubmissionRefusal } from '@/lib/mail-approvals/refusals';
import { flashNotice } from '@/lib/notice';
import type { PersonRow } from '@/lib/send-form/audience';
import { trackingDropped } from '@/lib/send-form/tracking';

export function useSubmitting() {
  const api = useApi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<SubmissionRefusal | null>(null);

  /**
   * Submits `request`, or resubmits the request `resubmitId`; `said` is what
   * the request's page says of it, `people` the form's rows it was made
   * from. `before` is done first, and what it gives stops it: why, or '' for
   * what the form says already. `went` is done once it did, before its page
   * opens, and gives what to add. Whether it went: on its way to the request's page, or refused and
   * said so here.
   */
  async function submit(
    request: ApprovalRequest,
    { resubmitId, said, people, before, went }: { resubmitId: string | null; said: string; people: readonly PersonRow[]; before?: () => Promise<string | null>; went?: () => Promise<string | null> },
  ): Promise<boolean> {
    setBusy(true);
    setFailure(null);
    const stopped = (await before?.()) ?? null;
    if (stopped !== null) {
      if (stopped) setFailure({ text: stopped, reload: false, addresses: null });
      setBusy(false);
      return false;
    }
    try {
      const approval = resubmitId
        ? await api.post<MailApproval>(`/mail_approvals/${encodeURIComponent(resubmitId)}/resubmit`, request)
        : await api.post<MailApproval>('/mail_approvals', request);
      const problems = [
        notificationNote(approval.notification),
        trackingDropped('tracking' in request ? request.tracking : undefined, approval.tracking),
        (await went?.()) ?? null,
      ].filter((problem): problem is string => problem !== null);
      flashNotice(approvalHref(approval.id), { tone: problems.length > 0 ? 'warning' : 'success', text: [said, ...problems].join(' ') });
      approvalsChanged();
      // Busy until the request's page takes over.
      router.push(approvalHref(approval.id));
      return true;
    } catch (error) {
      setFailure(submissionRefusal(error, resubmitId ? 'resubmit' : 'submit', people));
      setBusy(false);
      return false;
    }
  }

  return { busy, failure, submit, clear: () => setFailure(null) };
}
