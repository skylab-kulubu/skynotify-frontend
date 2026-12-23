'use client';

import { useState } from 'react';
import { FormTextArea } from '@/components/common/FormField';
import { PanelDialog } from '@/components/common/PanelDialog';
import { DangerActions, PrimaryActions } from '@/components/common/PanelDialog';
import { approvalAudience, recipientName, type MailApproval } from '@/lib/mail-approvals/approvals';
import { DECISIONS, type Decision } from '@/lib/mail-approvals/decisions';
import type { PinnedSource } from '@/lib/mail-approvals/edit';
import { EMPTY_SUBJECT, isEmptySubject } from '@/lib/mail-render/preview';
import { peopleSentApart } from '@/lib/send-form/audience';
import type { VariableField } from '@/lib/send-form/fields';
import { formatCount } from '@/lib/sends';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { EditComparison } from './EditComparison';

/** Who it goes to, and how many, in words: several people as the send form's confirmation says them. */
function audienceText(approval: MailApproval): string {
  if (approval.audience.kind === 'form') return `“${approval.audience.name ?? 'Forms formu'}” formunun ${formatCount(approval.audience.recipient_count ?? 0)} yanıtlayanı (sabit alıcılar)`;
  const people = approval.recipients;
  if (people.length > 1) return peopleSentApart(people.length);
  const audience = approvalAudience(approval);
  if (audience.kind === 'person') return audience.detail ? `${audience.name} <${audience.detail}>` : audience.name;
  const count = approval.recipient_count === null ? 'alıcı sayısı bilinmiyor' : `${formatCount(approval.recipient_count)} alıcı`;
  if (audience.kind === 'team') {
    const teams = audience.more ? `${formatCount(audience.more + 1)} ekip` : `“${audience.name}” ekibi`;
    return `${teams} (${count}; birden çok ekipte olana tek posta)`;
  }
  return `“${audience.name}” ${audience.kind === 'group' ? 'kulüp grubu' : 'listesi'} (${count})`;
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
  edited: Readonly<Record<string, unknown>> | null;
  fields: readonly VariableField[];
  pinned: PinnedSource;
  recipient: Readonly<{ full_name: string; email: string }>;
  busy: boolean;
  onCancel: () => void;
  /** A note, or a rejection's reason, trimmed; empty for none. */
  onConfirm: (decision: Decision, text: string) => void;
}) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const leaving = useAskBeforeLosing(text, { sending: busy });
  if (decision === null) return null;

  const words = DECISIONS[decision];
  const people = approval.recipients;
  const missingReason = words.text?.required === true && text.trim() === '';
  const close = busy ? () => {} : onCancel;
  // An edit's subject is said in the comparison; one refused goes nowhere.
  const goes = words.withEdit || words.refusal ? null : approval.preview;
  const subjectEmpty = goes !== null && (goes.subject_empty ?? isEmptySubject(goes.subject));

  function confirm() {
    if (!decision) return;
    setTried(true);
    if (missingReason) return;
    onConfirm(decision, text.trim());
  }

  return (
    <PanelDialog isOpen onClose={close} title={words.title} size={words.withEdit ? 'wide' : 'md'}>
      <div className="space-y-3">
        <dl className="space-y-2">
          <div>
            <dt className="text-xs text-subtle-foreground">Şablon</dt>
            <dd className="break-words text-foreground">{approval.template.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-subtle-foreground">Kime</dt>
            <dd className="break-words text-foreground">{audienceText(approval)}</dd>
            {people.length > 1 && approval.audience.kind !== 'form' ? (
              <dd className="mt-1 max-h-32 overflow-y-auto text-xs text-muted-foreground">
                {people.map(recipientName).join(', ')}
              </dd>
            ) : null}
          </div>
        </dl>

        {subjectEmpty ? <p className="text-xs text-warning">{EMPTY_SUBJECT}</p> : null}

        {words.withEdit ? (
          <EditComparison
            before={approval.body_variables}
            after={edited}
            fields={fields}
            pinned={pinned}
            recipient={recipient}
            labels={['Sunulan', 'Düzenlenmiş']}
          />
        ) : null}

        <p className="text-xs text-muted-foreground">{words.explains}</p>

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
        <DangerActions onCancel={onCancel} onConfirm={confirm} confirmLabel={words.title} pendingLabel={words.pending} isPending={busy} />
      ) : (
        <PrimaryActions onCancel={onCancel} onConfirm={confirm} confirmLabel={words.title} pendingLabel={words.pending} isPending={busy} />
      )}
      {leaving}
    </PanelDialog>
  );
}
