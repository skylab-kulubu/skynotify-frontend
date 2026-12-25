'use client';

// A send submitted for approval (ticket 20) once the sender confirms it: a
// new request (`POST /mail_approvals`) or a rejected or declined one again
// (`…/resubmit`). It lands on the request's page, which says whether the
// approvers were told; a refusal is said on the form, in the words
// mail-approvals/refusals.ts has for it, and what it found wrong with a
// person is put on their row. One whose answer was lost is looked for before
// it is submitted again, so it is never submitted twice (submitted.ts).

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useApi } from '@/lib/api/react';
import { approvalHref, notificationNote, type MailApproval } from '@/lib/mail-approvals/approvals';
import { approvalsChanged } from '@/lib/mail-approvals/changes';
import type { ApprovalRequest } from '@/lib/mail-approvals/edit';
import { submissionRefusal, type SubmissionRefusal } from '@/lib/mail-approvals/refusals';
import { findSubmitted, type LostSubmission } from '@/lib/mail-approvals/submitted';
import { asApiError } from '@/lib/api/errors';
import { timeRefusal, unanswered } from '@/lib/send-schedule';
import { flashNotice } from '@/lib/notice';
import type { PersonRow } from '@/lib/send-form/audience';
import { trackingDropped } from '@/lib/send-form/tracking';

/** What became of a submission; `time`: what is wrong with the time it asked for. */
export type Submitted = Readonly<{ went: true } | { went: false; time?: string }>;

export function useSubmitting() {
  const api = useApi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<SubmissionRefusal | null>(null);
  /** One submission at a time, whatever is pressed. */
  const underway = useRef(false);
  const lost = useRef<LostSubmission | null>(null);

  const stop = (text: string) => setFailure({ text, reload: false, addresses: null });

  /** What became of the submission whose answer was lost: its request, already there; 'stopped', said on the form; null to go on. */
  async function lostOne(request: ApprovalRequest): Promise<string | 'stopped' | null> {
    if (!lost.current) return null;
    const same = JSON.stringify(lost.current.request) === JSON.stringify(request);
    try {
      const found = await findSubmitted(api, lost.current);
      lost.current = null;
      if (!found) return null;
      if (same) return found.id;
      stop('Az önceki istek sunulmuş, ama son değişikliklerin onda yok. Onu Onaylar listesinden geri çekebilirsin. Yeniden sunarsan ikinci bir istek açılır.');
    } catch {
      stop('Az önceki isteğin sunulup sunulmadığı okunamadı; yeni istek açılmadı. Tekrar dene.');
    }
    return 'stopped';
  }

  /**
   * Submits `request`, or resubmits the request `resubmitId`; `said` is what
   * the request's page says of it, `people` the form's rows it was made
   * from. `before` is done first, and what it gives stops it: why, or '' for
   * what the form says already. `went` is done once it did, before its page
   * opens, and gives what to add. Whether it went: on its way to the request's page, or refused and
   * said so here; a refused time is given back for the window that asks it. Null while one is on its way already.
   */
  async function submit(
    request: ApprovalRequest,
    { resubmitId, said, people, before, went }: { resubmitId: string | null; said: string; people: readonly PersonRow[]; before?: () => Promise<string | null>; went?: () => Promise<string | null> },
  ): Promise<Submitted | null> {
    if (underway.current) return null;
    underway.current = true;
    setBusy(true);
    setFailure(null);
    const done = (time?: string): Submitted => {
      underway.current = false;
      setBusy(false);
      return { went: false, time };
    };
    const standing = resubmitId ? null : await lostOne(request);
    if (standing === 'stopped') return done();
    if (standing !== null) {
      const left = (await went?.()) ?? null;
      flashNotice(approvalHref(standing), { tone: left ? 'warning' : 'success', text: ['İstek zaten sunulmuş.', left].filter(Boolean).join(' ') });
      approvalsChanged();
      router.push(approvalHref(standing));
      return { went: true };
    }
    const stopped = (await before?.()) ?? null;
    if (stopped !== null) {
      if (stopped) stop(stopped);
      return done();
    }
    const at = Date.now();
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
      return { went: true };
    } catch (error) {
      const refusal = asApiError(error);
      const time = request.scheduled_at ? timeRefusal(refusal) : null;
      if (time) return done(time);
      if (!resubmitId && unanswered(refusal)) lost.current = { request, at };
      setFailure(submissionRefusal(error, resubmitId ? 'resubmit' : 'submit', people));
      return done();
    }
  }

  return { busy, failure, submit, clear: () => setFailure(null) };
}
