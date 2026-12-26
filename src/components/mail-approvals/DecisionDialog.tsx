'use client';

import { useState } from 'react';
import { FormTextArea } from '@/components/common/FormField';
import { PanelDialog } from '@/components/common/PanelDialog';
import { DangerActions, PrimaryActions } from '@/components/common/PanelDialog';
import { approvalAudience, recipientName, type MailApproval } from '@/lib/mail-approvals/approvals';
import { decisionWords, returnExplains, type Decision, type GoesAt } from '@/lib/mail-approvals/decisions';
import type { ApproverEdit, PinnedSource } from '@/lib/mail-approvals/edit';
import { timePassed } from '@/lib/mail-approvals/plan';
import { orderedChannels } from '@/lib/send-channels';
import { NO_TIME } from '@/lib/send-schedule';
import { EMPTY_SUBJECT, isEmptySubject } from '@/lib/mail-render/preview';
import { peopleSentApart } from '@/lib/send-form/audience';
import type { VariableField } from '@/lib/send-form/fields';
import { formatCount } from '@/lib/sends';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { EditComparison } from './EditComparison';
import { planFacts } from './SendPlan';
import { TimeChoice, pickedTime, type TimePick } from './TimeChoice';

/**
 * Who it goes to, and at most how many, in words: several people as the send
 * form's confirmation says them. `counted` false: the number is of the
 * channels before the edit, and is not said.
 */
function audienceText(approval: MailApproval, counted: boolean): string {
  if (approval.audience.kind === 'form') return `“${approval.audience.name ?? 'Forms formu'}” formunun ${formatCount(approval.audience.recipient_count ?? 0)} yanıtlayanı (sabit alıcılar)`;
  const people = approval.recipients;
  if (people.length > 1) return peopleSentApart(people.length);
  const audience = approvalAudience(approval);
  if (audience.kind === 'person') return audience.detail ? `${audience.name} <${audience.detail}>` : audience.name;
  const most = approval.channel_counts ? 'en çok ' : '';
  const count = !counted ? null : approval.recipient_count === null ? 'kişi sayısı bilinmiyor' : `${most}${formatCount(approval.recipient_count)} kişi`;
  if (audience.kind === 'team') {
    const teams = audience.more ? `${formatCount(audience.more + 1)} ekip` : `“${audience.name}” ekibi`;
    return `${teams} (${count ? `${count}; ` : ''}birden çok ekipte olana tek posta)`;
  }
  return `“${audience.name}” ${audience.kind === 'group' ? 'kulüp grubu' : 'listesi'}${count ? ` (${count})` : ''}`;
}

/**
 * The last word before a decision: what goes and to whom, an edit beside
 * what was submitted, a note for the submitter or a rejection's reason. A
 * rejection takes a reason; the submitter reads it. The page keys it by
 * the decision, so each one opens empty.
 */
export function DecisionDialog({
  decision,
  approval,
  edited,
  fields,
  pinned,
  recipient,
  busy,
  onCancel,
  onConfirm,
}: {
  decision: Decision | null;
  approval: MailApproval;
  /** The approver's edit, for approveEdited and return. */
  edited: Extract<ApproverEdit, { ok: true }> | null;
  fields: readonly VariableField[];
  pinned: PinnedSource;
  recipient: Readonly<{ full_name: string; email: string }>;
  busy: boolean;
  onCancel: () => void;
  /** A note, or a rejection's reason, trimmed; empty for none. `goes`: when, for a request with a time of its own. What is wrong with that time, when the server says so. */
  onConfirm: (decision: Decision, text: string, goes: GoesAt | null) => Promise<string | null>;
}) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const schedule = approval.schedule ?? null;
  const passed = timePassed(approval);
  // A time that passed cannot be kept: the approver picks another, or now.
  const [pick, setPick] = useState<TimePick>({ kind: passed ? 'other' : 'requested', when: NO_TIME });
  const [timeProblem, setTimeProblem] = useState<string | null>(null);
  const leaving = useAskBeforeLosing(text, { sending: busy });
  if (decision === null) return null;

  const approves = decision === 'approve' || decision === 'approveEdited';
  const asksTime = approves && schedule !== null;
  const words = decisionWords(decision, { later: schedule !== null && !(asksTime && pick.kind === 'now') });
  const title = decisionWords(decision, { later: schedule !== null }).title;
  const people = approval.recipients;
  const channels = edited?.delivery?.channels ?? approval.channels;
  const sameChannels = orderedChannels(channels).join() === orderedChannels(approval.channels).join();
  const missingReason = words.text?.required === true && text.trim() === '';
  const close = busy ? () => {} : onCancel;
  // An edit's subject is said in the comparison; one refused goes nowhere.
  const goes = words.withEdit || words.refusal ? null : approval.preview;
  const subjectEmpty = goes !== null && (goes.subject_empty ?? isEmptySubject(goes.subject));

  function confirm() {
    if (!decision) return;
    setTried(true);
    const picked = asksTime ? pickedTime(pick) : null;
    setTimeProblem(picked && !picked.ok ? picked.problem : null);
    if (missingReason || (picked && !picked.ok)) return;
    void onConfirm(decision, text.trim(), picked?.ok ? picked.goes : null).then(setTimeProblem);
  }

  return (
    <PanelDialog isOpen onClose={close} title={title} size={words.withEdit ? 'wide' : 'md'}>
      <div className="space-y-3">
        <dl className="space-y-2">
          <div>
            <dt className="text-xs text-subtle-foreground">Şablon</dt>
            <dd className="break-words text-foreground">{approval.template.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-subtle-foreground">Kime</dt>
            <dd className="break-words text-foreground">{audienceText(approval, sameChannels)}</dd>
            {people.length > 1 && approval.audience.kind !== 'form' ? (
              <dd className="mt-1 max-h-32 overflow-y-auto text-xs text-muted-foreground">
                {people.map(recipientName).join(', ')}
              </dd>
            ) : null}
          </div>
          {words.refusal
            ? null
            : planFacts({ ...approval, channels })
                // The time is picked below, and one sent at once is said there.
                .filter(({ label }) => label !== 'Gidiş' || (schedule !== null && !asksTime))
                .map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-xs text-subtle-foreground">{label}</dt>
                    <dd className="break-words text-foreground">{value}</dd>
                  </div>
                ))}
        </dl>

        {subjectEmpty ? <p className="text-xs text-warning">{EMPTY_SUBJECT}</p> : null}

        {words.withEdit ? (
          <EditComparison
            before={approval.body_variables}
            after={edited?.variables ?? null}
            delivery={
              edited?.delivery && approval.channels
                ? { before: { channels: approval.channels, inbox: approval.inbox ?? null }, after: edited.delivery }
                : null
            }
            fields={fields}
            pinned={pinned}
            recipient={recipient}
            labels={['Sunulan', 'Düzenlenmiş']}
          />
        ) : null}

        {asksTime ? (
          <TimeChoice requested={passed ? null : schedule.scheduled_at} value={pick} onChange={setPick} problem={timeProblem} disabled={busy} />
        ) : null}

        <p className="text-xs text-muted-foreground">{decision === 'return' ? returnExplains(schedule) : words.explains}</p>

        {words.text ? (
          <FormTextArea
            label={words.text.label}
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            maxLength={2000}
            required={words.text.required}
            placeholder={words.text.placeholder}
            error={tried && missingReason ? 'Gerekçe yaz: isteyen bunu görecek.' : null}
          />
        ) : null}
      </div>
      {words.refusal ? (
        <DangerActions onCancel={onCancel} onConfirm={confirm} cancelLabel="Vazgeç" confirmLabel={words.title} pendingLabel={words.pending} isPending={busy} />
      ) : (
        <PrimaryActions onCancel={onCancel} onConfirm={confirm} cancelLabel="Vazgeç" confirmLabel={words.title} pendingLabel={words.pending} isPending={busy} />
      )}
      {leaving}
    </PanelDialog>
  );
}
