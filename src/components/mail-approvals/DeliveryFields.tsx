'use client';

import { useId } from 'react';
import { CheckboxCard } from '@skylab-kulubu/skylcn-ui';
import { FormField, FormTextArea } from '@/components/common/FormField';
import type { DeliveryInput, DeliveryProblems } from "@/lib/mail-approvals/plan";
import { INBOX_LIMITS } from "@/lib/send-channels";

/** What an inbox field left empty says; none for a field that must be written. */
export type InboxHints = Readonly<{ title: string; summary: string; link: string }>;

/** Where a send goes and what its inbox items say: the send form's, and an approver's edit. */
export function DeliveryFields({
  input,
  onChange,
  problems,
  disabled,
  closed = null,
  hints,
}: {
  input: DeliveryInput;
  onChange: (input: DeliveryInput) => void;
  problems: DeliveryProblems | null;
  disabled: boolean;
  /** Why this audience has no inbox: it goes by mail, with nothing to pick; null when it has one. */
  closed?: string | null;
  /** Every inbox field may be left empty, and what it then says. */
  hints?: InboxHints;
}) {
  const wrong = useId();
  return (
    <div className="space-y-4">
      <fieldset disabled={disabled} aria-label="Kanallar" aria-describedby={problems?.channels ? wrong : undefined} className="min-w-0 space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <CheckboxCard checked={input.email} onCheckedChange={(checked) => onChange({ ...input, email: checked === true })} label="E-posta" disabled={closed !== null} />
          <CheckboxCard checked={input.inbox} onCheckedChange={(checked) => onChange({ ...input, inbox: checked === true })} label="Uygulama içi kutu" description={closed ?? undefined} disabled={closed !== null} />
        </div>
        {problems?.channels ? (
          <p id={wrong} role="alert" tabIndex={-1} data-step-problem className="text-xs text-destructive outline-none">
            {problems.channels}
          </p>
        ) : null}
      </fieldset>
      {input.inbox ? (
        <div className="space-y-3">
          <FormField
            label={hints ? 'Kutu başlığı (isteğe bağlı)' : 'Kutu başlığı'}
            hint={hints?.title}
            value={input.title}
            onChange={(event) => onChange({ ...input, title: event.target.value })}
            maxLength={INBOX_LIMITS.title}
            error={problems?.title}
            autoComplete="off"
            disabled={disabled}
          />
          <FormTextArea
            label="Kutu özeti (isteğe bağlı)"
            hint={hints?.summary}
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
            hint={`${hints ? `${hints.link} ` : ''}Uygulama içi yol (/events/…) ya da yildizskylab.com adresi.`}
            autoComplete="off"
            disabled={disabled}
          />
        </div>
      ) : null}
    </div>
  );
}
