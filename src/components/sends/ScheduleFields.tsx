'use client';

import { useId } from 'react';
import { DatePicker, TimePicker } from '@skylab-kulubu/skylcn-ui';
import { dateOf, dayOf } from '@/lib/calendar-day';
import { scheduleDays, scheduleWarning, type ScheduleInput } from '@/lib/send-schedule';
import { dayLabel } from '@/lib/sends';

/** When a send goes: a day and a time on the club's clock, whatever the browser's, and what is wrong with them. */
export function ScheduleFields({
  value,
  onChange,
  problem,
  disabled = false,
}: {
  value: ScheduleInput;
  onChange: (value: ScheduleInput) => void;
  problem: string | null;
  disabled?: boolean;
}) {
  const hint = useId();
  const { first, last } = scheduleDays();
  const warning = scheduleWarning(value);
  return (
    // A fieldset: while disabled, its pickers are.
    <fieldset disabled={disabled} aria-label="Gidiş zamanı" aria-describedby={hint} className="min-w-0 space-y-1.5">
      <div className="grid gap-2 sm:grid-cols-2">
        <DatePicker
          aria-label={value.day ? `Gün: ${dayLabel(value.day)}` : 'Gün'}
          placeholder="Gün seç"
          value={dateOf(value.day) ?? null}
          onValueChange={(date) => onChange({ ...value, day: dayOf(date ?? undefined) })}
          min={dateOf(first)}
          max={dateOf(last)}
        />
        <TimePicker
          aria-label={value.time ? `Saat: ${value.time}` : 'Saat'}
          placeholder="Saat seç"
          value={value.time || null}
          onValueChange={(time) => onChange({ ...value, time: time ?? '' })}
        />
      </div>
      <p id={hint} className="text-xs text-subtle-foreground">
        İstanbul saati. En erken 10 dakika, en geç 30 gün sonrası.
      </p>
      {problem ? (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      ) : null}
      {warning ? <p className="text-xs text-warning">{warning}</p> : null}
    </fieldset>
  );
}
