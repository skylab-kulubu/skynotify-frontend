'use client';

// "Zamanla…" of a News send: a window of its own that only ever schedules
// (`POST /news_sends/scheduled`), as the send form's ScheduleSend does. A
// missing, past or refused time keeps it open with the reason under the fields.

import { useRef, useState, type ReactNode } from 'react';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { Facts } from '@/components/common/Facts';
import { NO_TIME, scheduleTime, type ScheduleInput } from '@/lib/send-schedule';
import { ScheduleFields } from '../ScheduleFields';

export function ScheduleNews({ facts, onCancel, onSchedule }: { facts: ReadonlyArray<{ label: string; value: ReactNode }>; onCancel: () => void; onSchedule: (at: string) => Promise<string | null> }) {
  const [when, setWhen] = useState<ScheduleInput>(NO_TIME);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const underway = useRef(false);

  async function schedule() {
    if (underway.current) return;
    const time = scheduleTime(when);
    setProblem(time.ok ? null : time.problem);
    if (!time.ok) return;
    underway.current = true;
    setBusy(true);
    setProblem(await onSchedule(time.at));
    underway.current = false;
    setBusy(false);
  }

  return (
    <PanelDialog isOpen onClose={busy ? () => {} : onCancel} title="Gönderimi zamanla">
      <div className="space-y-4">
        <Facts className="text-sm" items={[...facts]} />
        <ScheduleFields value={when} onChange={setWhen} problem={problem} disabled={busy} />
        <p className="text-xs text-subtle-foreground">Haberin şimdiki hâli zamanlanır. Haberi sonra değiştirirsen gönderimin sayfasına bak; eski hâli duruyorsa oradan yenile. Alıcılar gidiş saatinde yeniden okunur. Gidene kadar gönderim aynı sayfadan iptal edilebilir.</p>
      </div>
      <PrimaryActions onCancel={onCancel} onConfirm={() => void schedule()} confirmLabel="Zamanla" pendingLabel="Zamanlanıyor…" isPending={busy} />
    </PanelDialog>
  );
}
