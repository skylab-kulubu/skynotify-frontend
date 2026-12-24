'use client';

// "Gönderimi zamanla": the send as Gözden geçir showed it, and when it goes.
// A window of its own, apart from ConfirmSend: what is confirmed here is only
// ever scheduled (send-form/schedule.ts), never sent now. A missing, past or
// refused time keeps it open with the reason under the fields.

import { useState } from 'react';
import { Notice } from '@skylab-kulubu/skylcn-ui';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { EMPTY_SUBJECT } from '@/lib/mail-render/preview';
import type { ListRow } from '@/lib/mailing-lists';
import { scheduleTime, type ScheduleInput } from '@/lib/send-schedule';
import { peopleSentApart, type PersonRow } from '@/lib/send-form/audience';
import type { ListSendRequest, Retry, SingleSendRequest } from '@/lib/send-form/send';
import type { DeliveryFields } from '@/lib/send-form/delivery';
import { channelsText, goesByMail, goesToInbox } from '@/lib/send-channels';
import { formatCount } from '@/lib/sends';
import { ScheduleFields } from '../ScheduleFields';
import { audienceText, personText } from './ConfirmSend';
import type { Progress } from './use-sending';

/** What the window is asked to schedule, as the form said it when it opened; `again`: the same send may be scheduled already. */
export type Scheduling =
  | { kind: 'list'; request: ListSendRequest; list: ListRow; what: string; again: boolean; subjectEmpty?: boolean }
  | { kind: 'people'; requests: readonly SingleSendRequest[]; what: string; subjectEmpty?: boolean }
  | { kind: 'retry'; retry: Retry; what: string };

export function ScheduleSend({
  scheduling,
  when,
  onWhen,
  size,
  draftNote,
  progress,
  onCancel,
  onSchedule,
}: {
  scheduling: Scheduling;
  when: ScheduleInput;
  onWhen: (when: ScheduleInput) => void;
  /** How many the list has now; null when not known. */
  size: number | null;
  draftNote: string | null;
  progress: Progress | null;
  onCancel: () => void;
  /** Schedules it for `at`; what is wrong with the time, when the server says so. */
  onSchedule: (scheduling: Scheduling, at: string) => Promise<string | null>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const busy = progress !== null;
  const people: PersonRow[] =
    scheduling.kind === 'people' ? scheduling.requests.map((request) => ({ name: request.recipient_full_name, email: request.recipient_email })) : [];
  const uncertain = scheduling.kind === 'retry' ? scheduling.retry.uncertain : [];
  /** Each person's is a send of its own. */
  const apart = scheduling.kind === 'retry' ? uncertain.length + scheduling.retry.notSent.length : people.length;
  const again = scheduling.kind === 'list' ? scheduling.again : uncertain.length > 0;

  const goes: Partial<DeliveryFields> = scheduling.kind === 'list' ? scheduling.request : {};

  async function schedule() {
    if (busy) return;
    const time = scheduleTime(when);
    setProblem(time.ok ? null : time.problem);
    if (time.ok) setProblem(await onSchedule(scheduling, time.at));
  }

  return (
    <PanelDialog isOpen onClose={busy ? () => {} : onCancel} title={scheduling.kind === 'retry' ? 'Kişilere yeniden zamanla' : 'Gönderimi zamanla'}>
      <div className="space-y-4">
        <dl className="space-y-2">
          <div>
            <dt className="text-xs text-subtle-foreground">Gönderilecek</dt>
            <dd className="break-words text-foreground">{scheduling.what}</dd>
          </div>
          <div>
            <dt className="text-xs text-subtle-foreground">Kime</dt>
            {scheduling.kind === 'list' ? (
              <dd className="break-words text-foreground">{audienceText(scheduling.list, size)}</dd>
            ) : scheduling.kind === 'people' ? (
              <>
                <dd className="break-words text-foreground">{peopleSentApart(people.length)}</dd>
                <dd className="mt-1 max-h-32 overflow-y-auto text-xs text-muted-foreground">{people.map(({ name, email }) => name || email).join(', ')}</dd>
              </>
            ) : (
              <dd className="break-words text-foreground">{[...uncertain, ...scheduling.retry.notSent].map(personText).join(', ')}</dd>
            )}
          </div>
          {goesToInbox(goes) ? (
            <div>
              <dt className="text-xs text-subtle-foreground">Kanallar</dt>
              <dd className="text-foreground">{channelsText(goes.channels)}</dd>
            </div>
          ) : null}
        </dl>
        {scheduling.kind !== 'retry' && scheduling.subjectEmpty ? <p className="text-xs text-warning">{EMPTY_SUBJECT}</p> : null}
        {again ? (
          <Notice tone="warning">
            {scheduling.kind === 'list'
              ? 'Az önceki istek zamanlanmış olabilir. Yeniden zamanlamak listedeki herkese aynı postayı ikinci kez gönderebilir.'
              : `Bu kişilere gönderim zamanlanmış olabilir; aynı posta ikinci kez gidebilir: ${uncertain.map(personText).join(', ')}`}
          </Notice>
        ) : null}
        <ScheduleFields value={when} onChange={onWhen} problem={problem} disabled={busy} />
        <p className="text-xs text-subtle-foreground">
          {scheduling.kind === 'list' ? 'Alıcılar gidiş saatinde listeden okunur. ' : ''}
          {goesByMail(goes) ? `${draftNote ?? 'Şablonun şu anki yayımlanmış sürümü gider.'} ` : ''}
          {apart > 1
            ? `${formatCount(apart)} kişi için ${formatCount(apart)} ayrı gönderim açılır; gidene kadar her biri kendi sayfasından değiştirilir ya da iptal edilir.`
            : 'Gidene kadar gönderimin sayfasından iptal edilebilir.'}
        </p>
        {progress && progress.total > 1 ? (
          <p className="text-xs text-secondary-foreground" role="status">
            Zamanlanıyor: {progress.done}/{progress.total}
          </p>
        ) : null}
      </div>
      <PrimaryActions
        onCancel={onCancel}
        onConfirm={() => void schedule()}
        confirmLabel={again ? 'Yine de yeniden zamanla' : scheduling.kind === 'retry' ? 'Yeniden zamanla' : 'Zamanla'}
        pendingLabel="Zamanlanıyor…"
        isPending={busy}
      />
    </PanelDialog>
  );
}
