'use client';

import { RadioCard, RadioGroup } from '@skylab-kulubu/skylcn-ui';
import type { ScheduleInput } from '@/lib/send-schedule';
import { ScheduleFields } from '../ScheduleFields';

/** When a request for approval goes: as it is approved, or at a time asked for. The two never mix: a time counts only while the second is picked. */
export type AskedTime = Readonly<{ later: boolean; when: ScheduleInput }>;

export function ApprovalTime({ value, onChange, problem, disabled }: { value: AskedTime; onChange: (value: AskedTime) => void; problem: string | null; disabled: boolean }) {
  return (
    <div className="space-y-2">
      <RadioGroup
        aria-label="Ne zaman gitsin"
        value={value.later ? 'later' : 'approved'}
        onValueChange={(kind) => onChange({ ...value, later: kind === 'later' })}
        disabled={disabled}
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        <RadioCard value="approved" label="Onaylanınca hemen" />
        <RadioCard value="later" label="İleri bir saatte" />
      </RadioGroup>
      {value.later ? <ScheduleFields value={value.when} onChange={(when) => onChange({ ...value, when })} problem={problem} disabled={disabled} /> : null}
    </div>
  );
}
