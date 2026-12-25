'use client';

import { useId } from 'react';
import { CheckboxCard } from '@skylab-kulubu/skylcn-ui';
import { FormField, FormTextArea } from '@/components/common/FormField';
import { INBOX_LIMITS, type DeliveryInput, type DeliveryProblems } from '@/lib/mail-approvals/plan';

/** The approver's edit of where the request goes and what its inbox items say. */
export function DeliveryFields({
  input,
  onChange,
  problems,
  disabled,
}: {
  input: DeliveryInput;
  onChange: (input: DeliveryInput) => void;
  problems: DeliveryProblems | null;
  disabled: boolean;
}) {
  const wrong = useId();
  return (
    <div className="space-y-4">
      <fieldset disabled={disabled} aria-label="Kanallar" aria-describedby={problems?.channels ? wrong : undefined} className="min-w-0 space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <CheckboxCard checked={input.email} onCheckedChange={(checked) => onChange({ ...input, email: checked === true })} label="E-posta" />
          <CheckboxCard checked={input.inbox} onCheckedChange={(checked) => onChange({ ...input, inbox: checked === true })} label="Uygulama içi kutu" />
        </div>
        {problems?.channels ? (
          <p id={wrong} role="alert" className="text-xs text-destructive">
            {problems.channels}
          </p>
        ) : null}
      </fieldset>
      {input.inbox ? (
        <div className="space-y-3">
          <FormField
            label="Kutu başlığı"
            value={input.title}
            onChange={(event) => onChange({ ...input, title: event.target.value })}
            maxLength={INBOX_LIMITS.title}
            error={problems?.title}
            autoComplete="off"
            disabled={disabled}
          />
          <FormTextArea
            label="Kutu özeti (isteğe bağlı)"
            value={input.summary}
            onChange={(event) => onChange({ ...input, summary: event.target.value })}
            rows={3}
            maxLength={INBOX_LIMITS.summary}
            error={problems?.summary}
            disabled={disabled}
          />
          <FormField
            label="Kutu bağlantısı (isteğe bağlı)"
            value={input.link}
            onChange={(event) => onChange({ ...input, link: event.target.value })}
            hint="Uygulama içi yol (/events/…) ya da yildizskylab.com adresi."
            autoComplete="off"
            disabled={disabled}
          />
        </div>
      ) : null}
    </div>
  );
}
