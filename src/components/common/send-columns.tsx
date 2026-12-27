// The rewrite's send table: the same columns on Özet and in
// Gönderimler, and the Teslim cell.

// An inline type import: theme-sources.test.ts reads `import type { … }` as components.
import Link from 'next/link';
import { Badge, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { ChannelIcons } from '@/components/sends/ChannelIcons';
import { SendStatusBadge } from '@/components/sends/StatusBadge';
import { sendWaits } from '@/lib/send-schedule';
import { sendAudienceLabel, formatCount, formatSendTime, peopleLabel, sendFigures, templateLabel, type AudienceLabel, type Send } from '@/lib/sends';

/** "12 / 12", and under it "3 ulaşmadı" in red, or "4 sırada" while some wait; then "2 gönderilmedi", who was skipped. */
export function Delivery({ send }: { send: Pick<Send, 'recipient_counts' | 'status' | 'failures'> }) {
  const figures = sendFigures(send);
  if (figures.total === 0) return <span className="text-xs text-muted-foreground">—</span>;
  const waiting = send.recipient_counts.pending + send.recipient_counts.processing;
  return (
    <span className="flex flex-col text-xs tabular-nums leading-tight">
      <span className="text-secondary-foreground">
        {formatCount(figures.reached)} / {formatCount(figures.total)}
      </span>
      {figures.notReached > 0 ? (
        <span className="text-2xs text-destructive">{formatCount(figures.notReached)} ulaşmadı</span>
      ) : waiting > 0 ? (
        <span className="text-2xs text-warning">{formatCount(waiting)} sırada</span>
      ) : null}
      {figures.skipped > 0 ? <span className="text-2xs text-muted-foreground">{formatCount(figures.skipped)} gönderilmedi</span> : null}
    </span>
  );
}

/**
 * Kime: the list or the person, and under it how many people or the address.
 * A club group (Keycloak) carries the Harici tag, as the list screens give it;
 * a Forms form's respondents the Forms tag, with how many answered.
 * With `listHref` a list's name is a link to its page: 24 px high and wide,
 * above the row's own link, so the rest of the cell still opens the send.
 */
export function AudienceCell({ send, listHref }: { send: Pick<Send, 'audience' | 'source' | 'recipient_counts'>; listHref?: (id: string) => string }) {
  const audience = sendAudienceLabel(send);
  const sub = (audience.kind === 'person' || audience.kind === 'form') && audience.detail ? audience.detail : peopleLabel(send.recipient_counts);
  const name =
    listHref && audience.listId ? (
      <Link
        href={listHref(audience.listId)}
        className="relative z-10 flex min-h-6 min-w-6 items-center text-sm text-secondary-foreground underline-offset-4 hover:underline"
      >
        <span className="truncate">{audience.name}</span>
      </Link>
    ) : (
      <span className="truncate text-sm text-secondary-foreground">{audience.name}</span>
    );
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="flex min-w-0 items-center gap-1.5">
        {name}
        {audience.kind === 'group' ? (
          <Badge tone="warning" size="xs" className="shrink-0">
            Harici
          </Badge>
        ) : audience.kind === 'form' ? (
          <Badge tone="info" size="xs" className="shrink-0">
            Forms
          </Badge>
        ) : null}
      </span>
      {sub ? <span className="text-2xs truncate text-subtle-foreground">{sub}</span> : null}
    </span>
  );
}

/** "Gidiş 24 Ara 2026 10:00" of a scheduled send that waits for its time; null for any other. */
function goesAt(send: Pick<Send, 'schedule'>): string | null {
  return send.schedule && sendWaits(send) ? `Gidiş ${formatSendTime(send.schedule.scheduled_at)}` : null;
}

/** On a phone, where Kime goes under the name, its tag in words. */
const AUDIENCE_TAG: Partial<Record<AudienceLabel['kind'], string>> = { group: ' (Harici)', form: ' (Forms)' };

/** Gönderim: the template and its key. On a phone Kime and the date go under the name; `audience={false}` where every row's is the same. */
export function SendName({ send, audience = true }: { send: Send; audience?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-sm font-medium text-foreground">{templateLabel(send)}</span>
        <ChannelIcons channels={send.channels} />
      </span>
      <span className="text-2xs truncate font-mono text-subtle-foreground max-md:hidden">{send.template_key ?? ''}</span>
      <span className="text-2xs truncate text-subtle-foreground md:hidden">
        {audience ? `${sendAudienceLabel(send).name}${AUDIENCE_TAG[sendAudienceLabel(send).kind] ?? ''} · ` : null}
        {goesAt(send) ?? formatSendTime(send.created_at)}
      </span>
    </span>
  );
}

/** The send table's columns: Gönderim, Kime (md+), Durum, Teslim (lg+), Tarih (sm+, sortable). On a phone Kime and the date go under the name. */
export const SEND_COLUMNS: DataListColumn<Send>[] = [
  {
    id: 'send',
    width: 'minmax(0,2fr)',
    header: 'Gönderim',
    cell: (send) => <SendName send={send} />,
  },
  { id: 'audience', width: 'minmax(0,1.6fr)', from: 'md', header: 'Kime', cell: (send) => <AudienceCell send={send} /> },
  { id: 'status', width: '8.25rem', header: 'Durum', cell: (send) => <SendStatusBadge send={send} /> },
  { id: 'delivery', width: '7rem', from: 'lg', header: 'Teslim', cell: (send) => <Delivery send={send} /> },
  {
    id: 'created_at',
    width: '9rem',
    from: 'sm',
    header: 'Tarih',
    align: 'end',
    sortable: true,
    cell: (send) => (
      <span className="flex flex-col text-xs leading-tight text-muted-foreground tabular-nums">
        <span>{formatSendTime(send.created_at)}</span>
        {goesAt(send) ? <span className="text-2xs text-secondary-foreground max-md:hidden">{goesAt(send)}</span> : null}
      </span>
    ),
  },
];
