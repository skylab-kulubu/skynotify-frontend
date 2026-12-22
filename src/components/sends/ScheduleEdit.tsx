'use client';

// "Düzenle" on a scheduled send's page, in the place of its recipients: when
// it goes and the values it goes with, on the version it was scheduled with,
// until 2 minutes before its time. Only what was changed is sent.

import { useMemo, useState } from 'react';
import { Button, Notice, Section, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { asApiError } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { approvalFields, editedVariables, fetchPinnedSource, inputFromVariables } from '@/lib/mail-approvals/edit';
import type { NoticeData } from '@/lib/notice';
import { changeSchedule, scheduleInput, scheduleRefusal, scheduleTime, scheduleWords, timeRefusal, type SendSchedule } from '@/lib/send-schedule';
import { fieldValues, fieldWarnings, type FieldInput, type FieldSource } from '@/lib/send-form/fields';
import { previewValues, sampleRecipientName } from '@/lib/send-form/send';
import type { Send } from '@/lib/sends';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { SendPreview } from './compose/SendPreview';
import { VariableFields } from './compose/VariableFields';
import { ScheduleFields } from './ScheduleFields';

type Props = {
  send: Send;
  schedule: SendSchedule;
  onClose: () => void;
  /** Saved, or too late to change: said on the page, which reads the send again. */
  onDone: (notice: NoticeData) => void;
};

export function ScheduleEdit(props: Props) {
  const { access: { can } } = useConsole();
  const { template_id: template } = props.send;
  const version = props.schedule.template_version_id;
  const asks = can['approval.submit'] && template && version ? { id: template, version_id: version } : null;
  const pinned = useApiLoad(
    (api, signal) => (asks ? fetchPinnedSource(api, asks, signal) : Promise.resolve(null)),
    `pinned:${asks?.id}:${asks?.version_id}`,
  );
  return (
    <Section aria-label="Düzenle" title="Düzenle" level={2} className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
      {pinned.status === 'loading' ? (
        <StateCard loading title="Gönderimin alanları yükleniyor" />
      ) : (
        <EditForm {...props} source={pinned.status === 'success' ? pinned.data : null} />
      )}
    </Section>
  );
}

function EditForm({ send, schedule, source, onClose, onDone }: Props & { source: FieldSource | null }) {
  const api = useApi();
  const variables = send.body_variables ?? null;
  const fields = useMemo(() => approvalFields(source, variables, send.template_key), [source, variables, send.template_key]);
  // The form as it opened: what differs from it is the change.
  const [initial] = useState(() => ({ when: scheduleInput(schedule.scheduled_at), ...inputFromVariables(fields, variables) }));
  const [when, setWhen] = useState(initial.when);
  const [input, setInput] = useState<FieldInput>(initial.input);
  const [timeProblem, setTimeProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const leaving = useAskBeforeLosing([when, input], { sending: busy });

  const edit = editedVariables(fields, variables, initial.input, input);
  const inexact = fields.filter((field) => initial.inexact.includes(field.name));
  const moved = when.day !== initial.when.day || when.time !== initial.when.time;

  async function save() {
    if (busy) return;
    setTried(true);
    const time = moved ? scheduleTime(when) : null;
    setTimeProblem(time && !time.ok ? time.problem : null);
    setProblem(edit.ok && !moved && edit.changed.length === 0 ? 'Hiçbir şeyi değiştirmedin.' : null);
    if (!edit.ok || (time && !time.ok) || (!moved && edit.changed.length === 0)) return;
    setBusy(true);
    try {
      const saved = await changeSchedule(api, send.id, {
        ...(time?.ok ? { scheduled_at: time.at } : {}),
        ...(edit.changed.length > 0 ? { body_variables: edit.variables } : {}),
      });
      onDone({ tone: 'success', text: `Değişiklik kaydedildi. Gidiş: ${scheduleWords(saved.schedule?.scheduled_at ?? schedule.scheduled_at)}.` });
    } catch (error) {
      const refusal = asApiError(error);
      // Too late, or no longer waiting: the page reads the send again and says so.
      if (refusal.status === 409) onDone({ tone: 'warning', text: `Değişiklik kaydedilmedi. ${scheduleRefusal(refusal)}` });
      else if (timeRefusal(refusal)) setTimeProblem(timeRefusal(refusal));
      else setProblem(`Değişiklik kaydedilmedi. ${scheduleRefusal(refusal)}`);
      setBusy(false);
    }
  }

  const { recipient_full_name: name, recipient_email: email } = send.audience;
  const recipient = send.audience.kind === 'single' && email ? { name: name ?? '', email } : null;
  return (
    <div className="space-y-6">
      <ScheduleFields value={when} onChange={setWhen} problem={timeProblem} disabled={busy} />
      {inexact.length > 0 ? (
        <Notice tone="warning">
          {inexact.map((field) => field.label).join(', ')} görsel düzenleyiciye birebir aktarılamadı: değiştirmezsen olduğu gibi gider.
        </Notice>
      ) : null}
      {fields.length > 0 ? (
        <VariableFields
          fields={fields}
          input={input}
          onValue={(field, value) => setInput((previous) => ({ ...previous, values: { ...previous.values, [field]: value } }))}
          onRich={(field, value) => setInput((previous) => ({ ...previous, rich: { ...previous.rich, [field]: value } }))}
          problems={tried && !edit.ok ? edit.problems : null}
          warnings={fieldWarnings(fields, input)}
          tuck
        />
      ) : null}
      {problem || (tried && !edit.ok) ? <Notice tone="danger">{problem ?? 'İşaretli alanları düzelt.'}</Notice> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button variant="primary" onClick={() => void save()} disabled={busy}>
          {busy ? 'Kaydediliyor…' : 'Kaydet'}
        </Button>
      </div>
      {source ? <SendPreview template={source} sample={previewValues(fieldValues(fields, input), recipient, fields)} sampleName={sampleRecipientName(recipient)} /> : null}
      {leaving}
    </div>
  );
}
