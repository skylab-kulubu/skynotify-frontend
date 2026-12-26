'use client';

import { RadioCard, RadioGroup } from '@skylab-kulubu/skylcn-ui';
import { ScheduleFields } from '@/components/sends/ScheduleFields';
import { scheduleTime, scheduleWords, type ScheduleInput } from '@/lib/send-schedule';
import type { GoesAt } from '@/lib/mail-approvals/decisions';

/** What an approver picks: the time asked for, another, or now. */
export type TimePick = Readonly<{ kind: GoesAt['kind']; when: ScheduleInput }>;

/** The pick as the API takes it, or what is wrong with its time. */
export function pickedTime({ kind, when }: TimePick): { ok: true; goes: GoesAt } | { ok: false; problem: string } {
  if (kind !== 'other') return { ok: true, goes: { kind } };
  const time = scheduleTime(when);
  return time.ok ? { ok: true, goes: { kind, at: time.at } } : time;
}

/** When the approved send goes. `requested`: the time asked for, while it is still ahead; null when it cannot be kept. */
export function TimeChoice({
  requested,
  value,
  onChange,
  problem,
  disabled,
}: {
  requested: string | null;
  value: TimePick;
  onChange: (value: TimePick) => void;
  problem: string | null;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <RadioGroup
        aria-label="Ne zaman gitsin"
        value={value.kind}
        onValueChange={(kind) => onChange({ ...value, kind: kind as TimePick['kind'] })}
        disabled={disabled}
        className="grid grid-cols-1 gap-2"
      >
        {requested ? <RadioCard value="requested" label="İstenen zamanda" description={scheduleWords(requested)} /> : null}
        <RadioCard value="other" label="Başka bir zamanda" />
        <RadioCard value="now" label="Hemen" />
      </RadioGroup>
      {value.kind === 'other' ? <ScheduleFields value={value.when} onChange={(when) => onChange({ ...value, when })} problem={problem} disabled={disabled} /> : null}
    </div>
  );
}
