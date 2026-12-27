'use client';

import { formatClubTime } from '@/lib/format';
import { approvedSchedule, eventActorName, type MailApproval } from '@/lib/mail-approvals/approvals';
import { Notice } from '@skylab-kulubu/skylcn-ui';

/**
 * What the send form was filled from, said above it: a rejected request and
 * its reason, a returned edit the submitter declined, one they took back, an approved one that was
 * cancelled or did not start, or an expired request a new one starts from; and anything that could not be filled as it was.
 */
export function PrefillIntro({ approval, mode, notes }: { approval: MailApproval; mode: 'copy' | 'resubmit'; notes: readonly string[] }) {
  // Approved since: an earlier rejection is not why it is submitted again.
  const stands = approvedSchedule(approval);
  const withdrawn = approval.state === 'withdrawn';
  const decision = stands || withdrawn ? undefined : [...(approval.history ?? [])].reverse().find((event) => event.kind === 'rejected' || event.kind === 'declined');
  return (
    <div className="space-y-3">
      {mode === 'copy' ? (
        <Notice tone="info">
          “{approval.template.name}” isteğinin değerleriyle dolduruldu ({formatClubTime(approval.submitted_at)} sunulmuştu). Onaya
          sunarsan yeni bir istek olur.
        </Notice>
      ) : stands ? (
        <Notice tone="info">
          {stands === 'cancelled' ? 'Onaylanan gönderim iptal edildi.' : 'Onaylanan gönderim başlatılamadı.'} Yeniden sunarsan yeniden onaylanması gerekir.
        </Notice>
      ) : withdrawn ? (
        <Notice tone="info">Geri çektiğin istek. Yeniden sunarsan onaycılara yeniden haber gider.</Notice>
      ) : decision?.kind === 'rejected' ? (
        <Notice tone="warning">
          <p className="font-medium">
            {eventActorName(decision)} {formatClubTime(decision.at)} tarihinde reddetti.
          </p>
          {decision.note ? <p className="mt-1 whitespace-pre-line">Gerekçe: {decision.note}</p> : null}
        </Notice>
      ) : decision ? (
        <Notice tone="info">
          Onaycının düzenlemesini kabul etmedin{decision.note ? ` (“${decision.note}”)` : ''}. Form senin değerlerinle dolduruldu.
        </Notice>
      ) : null}
      <PrefillNotes notes={notes} />
    </div>
  );
}

/** What could not be filled as it was; nothing for none. */
export function PrefillNotes({ notes }: { notes: readonly string[] }) {
  if (notes.length === 0) return null;
  return (
    <Notice tone="warning">
      <ul className="list-disc space-y-0.5 pl-4">
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </Notice>
  );
}
