'use client';

// "Düzenle" on a scheduled send's page, in the place of its recipients: when
// it goes and the values it goes with, on the version it was scheduled with,
// until 2 minutes before its time; a News send only when it goes. Only what was
// changed is sent. A refused
// save leaves the form as it was written; one refused because someone else
// changed the send meanwhile starts from the send as they left it.

import { useState } from 'react';
import { Button, Notice, Section, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { asApiError } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { fetchPinnedSource } from '@/lib/mail-approvals/edit';
import type { NoticeData } from '@/lib/notice';
import { draftVariables, editLabel, hasChanges, openEdit, rebaseEdit, timeMoved, timeOnlyNote, type EditDraft } from '@/lib/schedule-edit';
import { SCHEDULE_CHANGED, changeSchedule, scheduleRefusal, scheduleTime, scheduleWords, sendWaits, timeRefusal, unanswered, type SendSchedule } from '@/lib/send-schedule';
import { fieldValues, type FieldSource } from '@/lib/send-form/fields';
import { FREE_TEMPLATE_KEY, previewValues, sampleRecipientName, sendFieldWarnings } from '@/lib/send-form/send';
import { sendVariables, type Send } from '@/lib/sends';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { SendPreview } from './compose/SendPreview';
import { VariableFields } from './compose/VariableFields';
import { ScheduleFields } from './ScheduleFields';

const CHANGED = 'Değişiklik kaydedilmedi: bu gönderimi başkası değiştirdi.';
const MAYBE_SAVED = 'Değişiklik kaydedilmiş olabilir';

type Props = {
  send: Send;
  schedule: SendSchedule;
  onClose: () => void;
  /** Said on the page, which reads the send again. */
  onSaved: (notice: NoticeData) => void;
  /** Reads the send again behind the form; what it answered, or null. */
  onRefresh: () => Promise<Send | null>;
};

export function ScheduleEdit(props: Props) {
  const { access: { can } } = useConsole();
  const { template_id: template } = props.send;
  const version = props.schedule.template_version_id;
  // Kept from the opening: a send refreshed behind the form does not take it away.
  const [asks] = useState(() => (can['approval.submit'] && template && version && !props.send.source && sendVariables(props.send) ? { id: template, version_id: version } : null));
  const pinned = useApiLoad(
    (api, signal) => (asks ? fetchPinnedSource(api, asks, signal) : Promise.resolve(null)),
    `pinned:${asks?.id}:${asks?.version_id}`,
  );
  return (
    <Section aria-label={editLabel(props.send)} title={editLabel(props.send)} level={2} className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
      {pinned.status === 'loading' ? (
        <StateCard loading title="Gönderimin alanları yükleniyor" />
      ) : (
        <EditForm {...props} source={pinned.status === 'success' ? pinned.data : null} />
      )}
    </Section>
  );
}

function EditForm({ send, schedule, source, onClose, onSaved, onRefresh }: Props & { source: FieldSource | null }) {
  const api = useApi();
  // The send the form was filled from, and what is written in it: what differs is the change.
  const [from, setFrom] = useState(send);
  const [opened, setOpened] = useState(() => openEdit(send, source));
  const [draft, setDraft] = useState<EditDraft>(() => ({ when: opened.when, input: opened.input }));
  const [timeProblem, setTimeProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const leaving = useAskBeforeLosing(draft, { sending: busy });

  const { fields } = opened;
  const { when, input } = draft;
  const edit = draftVariables(opened, draft);
  const moved = timeMoved(opened, draft);
  const inexact = fields.filter((field) => opened.inexact.includes(field.name));
  const timeOnly = timeOnlyNote(from);
  const waits = sendWaits(send);

  /**
   * After a save that someone else's change refused, or whose answer never came (`cause`): the send is
   * read again. Changed meanwhile, the form starts from it: their values where nothing was written, and
   * what was written over them.
   */
  async function readAgain(cause: string | null) {
    const newer = await onRefresh();
    if (!newer?.schedule) {
      return setProblem(cause ? `${cause} ${MAYBE_SAVED}, sayfadaki bilgiler eski olabilir. Biraz sonra yeniden kaydet.` : `${CHANGED} Son hâli okunamadı; biraz sonra yeniden kaydet.`);
    }
    const now = openEdit(newer, source);
    const { draft: kept, clashes } = rebaseEdit(opened, draft, now);
    // The save got there; only its answer did not.
    if (!hasChanges(now, kept)) return saved(newer);
    if (cause && newer.schedule.revision === from.schedule?.revision) {
      return setProblem(`${cause} ${MAYBE_SAVED}, ama gönderimde henüz görünmüyor. Yeniden kaydedebilirsin.`);
    }
    setFrom(newer);
    setOpened(now);
    setDraft((written) => rebaseEdit(opened, written, now).draft);
    setTried(false);
    setProblem(`${cause ? `${cause} ${MAYBE_SAVED}; gönderim o sırada değişti.` : CHANGED} Son hâli yüklendi, yazdıkların duruyor.${clashes.length > 0 ? ` İkiniz de değiştirdiniz: ${clashes.join(', ')}. Kaydedersen seninki geçer.` : ' Bakıp yeniden kaydet.'}`);
  }

  const saved = (as: Send) =>
    onSaved({ tone: 'success', text: `Değişiklik kaydedildi. Gidiş: ${scheduleWords(as.schedule?.scheduled_at ?? schedule.scheduled_at)}.` });

  async function save() {
    if (busy) return;
    setTried(true);
    const time = moved ? scheduleTime(when) : null;
    setTimeProblem(time && !time.ok ? time.problem : null);
    setProblem(edit.ok && !moved && edit.changed.length === 0 ? 'Hiçbir şeyi değiştirmedin.' : null);
    if (!edit.ok || (time && !time.ok) || (!moved && edit.changed.length === 0)) return;
    setBusy(true);
    try {
      const answer = await changeSchedule(api, send.id, {
        ...(time?.ok ? { scheduled_at: time.at } : {}),
        ...(edit.changed.length > 0 ? { body_variables: edit.variables } : {}),
        ...(from.schedule?.revision === undefined ? {} : { revision: from.schedule.revision }),
      });
      saved(answer);
    } catch (error) {
      const refusal = asApiError(error);
      const wrongTime = timeRefusal(refusal);
      const cause = unanswered(refusal);
      if (cause || refusal.code === SCHEDULE_CHANGED) await readAgain(cause);
      else if (wrongTime) setTimeProblem(wrongTime);
      else {
        setProblem(`Değişiklik kaydedilmedi. ${scheduleRefusal(refusal)}`);
        // Too late, or no longer waiting: the page is behind.
        if (refusal.status === 409) await onRefresh();
      }
      setBusy(false);
    }
  }

  const { recipient_full_name: name, recipient_email: email } = send.audience;
  const recipient = send.audience.kind === 'single' && email ? { name: name ?? '', email } : null;
  const said = problem ?? (tried && !edit.ok ? 'İşaretli alanları düzelt.' : null);
  return (
    <div className="space-y-6">
      <ScheduleFields value={when} onChange={(value) => setDraft((previous) => ({ ...previous, when: value }))} problem={timeProblem} disabled={busy} />
      {timeOnly ? <p className="text-xs text-muted-foreground">{timeOnly}</p> : null}
      {inexact.length > 0 ? (
        <Notice tone="warning">
          {inexact.map((field) => field.label).join(', ')} görsel düzenleyiciye birebir aktarılamadı: değiştirmezsen olduğu gibi gider.
        </Notice>
      ) : null}
      {fields.length > 0 ? (
        <VariableFields
          key={from.schedule?.revision}
          fields={fields}
          input={input}
          onValue={(field, value) => setDraft(({ when: at, input: was }) => ({ when: at, input: { ...was, values: { ...was.values, [field]: value } } }))}
          onRich={(field, value) => setDraft(({ when: at, input: was }) => ({ when: at, input: { ...was, rich: { ...was.rich, [field]: value } } }))}
          problems={tried && !edit.ok ? edit.problems : null}
          warnings={sendFieldWarnings(fields, input, { free: send.template_key === FREE_TEMPLATE_KEY })}
          tuck
        />
      ) : null}
      {said ? <Notice tone="danger">{said}</Notice> : null}
      {waits ? null : <Notice tone="warning">Gönderim artık beklemiyor; değişiklik kaydedilemez.</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button variant="primary" onClick={() => void save()} disabled={busy || !waits}>
          {busy ? 'Kaydediliyor…' : 'Kaydet'}
        </Button>
      </div>
      {source ? <SendPreview template={source} sample={previewValues(fieldValues(fields, input), recipient, fields)} sampleName={sampleRecipientName(recipient)} /> : null}
      {leaving}
    </div>
  );
}
