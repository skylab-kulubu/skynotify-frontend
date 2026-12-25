'use client';

import { formatClubTime } from '@/lib/format';
import { decidedOwnRequest, eventActorName, eventLabel, type ApprovalChange, type MailApproval } from '@/lib/mail-approvals/approvals';
import { channelsIn, inboxIn, valueText } from '@/lib/mail-approvals/edit';
import { deliveryChanges, type DeliveryChange } from '@/lib/mail-approvals/plan';
import type { VariableField } from '@/lib/send-form/fields';
import { namedTeams, teamIdsIn, type TeamNames } from '@/lib/send-form/teams';
import { SendsLink } from './ApprovalParts';
import { variableLabel } from '@/lib/variable-labels';

function short(text: string | null): string {
  if (text === null || text === '') return 'boş';
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

const timeText = (value: unknown) => (typeof value === 'string' && value !== '' ? formatClubTime(value) : 'onaylanınca');

/** A change of where it goes or what the inbox says, each part that differs on its own line. */
function deliveryLines({ field, before, after }: ApprovalChange): DeliveryChange[] {
  if (field === 'channels') return deliveryChanges({ channels: channelsIn(before), inbox: null }, { channels: channelsIn(after), inbox: null });
  return deliveryChanges({ channels: [], inbox: inboxIn(before) }, { channels: [], inbox: inboxIn(after) });
}

function ChangeLine({ change, fields, teamName }: { change: ApprovalChange; fields: readonly VariableField[]; teamName: TeamNames }) {
  if (change.field === 'template') return <li>Şablonun güncel sürümüne geçti.</li>;
  if (change.field === 'audience') {
    // A Team request's Teams an approval took out (skynotify-backend #128).
    const after = new Set(teamIdsIn(change.after).map((id) => id.toLowerCase()));
    const out = teamIdsIn(change.before).filter((id) => !after.has(id.toLowerCase()));
    return <li>{out.length > 0 ? `Gönderimden çıkarılan ekipler: ${namedTeams(out, teamName)}.` : 'Alıcılar değişti.'}</li>;
  }
  if (change.field === 'schedule') {
    return (
      <li>
        <span className="text-secondary-foreground">Gidiş zamanı</span>: {timeText(change.before)} → {timeText(change.after)}
      </li>
    );
  }
  if (change.field === 'channels' || change.field === 'inbox') {
    return deliveryLines(change).map(({ key, label, before, after }) => (
      <li key={key} className="break-words">
        <span className="text-secondary-foreground">{label}</span>: “{short(before)}” → “{short(after)}”
      </li>
    ));
  }
  const field = fields.find((candidate) => candidate.name === change.name);
  const kind = field?.kind ?? 'text';
  return (
    <li className="break-words">
      <span className="text-secondary-foreground">{field?.label ?? (change.name === null ? '' : variableLabel(change.name))}</span>: “{short(valueText(change.before, kind))}” → “
      {short(valueText(change.after, kind))}”
    </li>
  );
}

/**
 * Everything that happened to a request, oldest first: who did what and
 * when, a reason or a note, and each edit's changes before and after. An
 * approver who decided their own request is marked so; Silinmiş kullanıcı
 * never is, as everyone erased has the one subject. The event that sent
 * it names only the first send; each person's is beside them on the page.
 */
export function ApprovalHistory({
  approval,
  fields,
  teamName = () => null,
}: {
  approval: MailApproval;
  fields: readonly VariableField[];
  /** A Team request's Teams by name. */
  teamName?: TeamNames;
}) {
  const events = [...(approval.history ?? [])].sort((a, b) => a.seq - b.seq);
  if (events.length === 0) return <p className="text-xs text-subtle-foreground">Kayıt yok.</p>;
  return (
    <ol className="space-y-3 border-l border-border pl-4">
      {events.map((event) => {
        const own = decidedOwnRequest(event, approval.submitter);
        // An approval for a time of its own opened no send: it goes at that time.
        const label = eventLabel(event, { waits: Boolean(approval.schedule) && !event.task_id });
        // An approval that fell, or a send that did not start, is no one's act: its note is the reason.
        const happened = event.kind === 'dropped' || event.kind === 'schedule_failed';
        return (
          <li key={event.seq} className="relative space-y-1 text-sm">
            <span className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-faint-foreground" aria-hidden />
            <p className="text-secondary-foreground">
              {event.actor && !happened ? (
                <>
                  <span className="font-medium">{eventActorName(event)}</span> {label.toLocaleLowerCase('tr-TR')}
                </>
              ) : (
                label
              )}
              {own ? <span className="text-2xs ml-2 rounded border border-border px-1.5 py-0.5 text-muted-foreground">kendi isteği</span> : null}
            </p>
            <p className="text-2xs text-subtle-foreground tabular-nums">{formatClubTime(event.at)}</p>
            {event.note && happened ? (
              <p className="text-xs break-words text-secondary-foreground">{event.note}</p>
            ) : event.note ? (
              <p className="text-xs break-words whitespace-pre-line text-secondary-foreground">
                {event.kind === 'rejected' ? 'Gerekçe: ' : 'Not: '}“{event.note}”
              </p>
            ) : null}
            {event.changes && event.changes.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                {event.changes.map((change, index) => (
                  <ChangeLine key={`${change.field}:${change.name ?? index}`} change={change} fields={fields} teamName={teamName} />
                ))}
              </ul>
            ) : null}
            {event.task_id ? <SendsLink item={approval} className="text-xs" /> : null}
          </li>
        );
      })}
    </ol>
  );
}
