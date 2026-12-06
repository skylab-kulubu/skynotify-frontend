// The rewrite's send table (hub spec skynotify-frontend-rewrite §8.1, §8.2):
// the same columns on Özet and in Gönderimler, and the Teslim cell.

// An inline type import: theme-sources.test.ts reads `import type { … }` as components.
import { type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { SendStatusBadge } from '@/components/sends/StatusBadge';
import { audienceLabel, formatCount, formatSendTime, peopleLabel, sendFigures, templateLabel, type Send } from '@/lib/sends';

/** "12 / 12", and under it "3 ulaşmadı" in red, or "4 sırada" while some wait. */
export function Delivery({ send }: { send: Pick<Send, 'recipient_counts'> }) {
  const figures = sendFigures(send.recipient_counts);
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
    </span>
  );
}

/** Kime: the list or the person, and under it how many people or the address. */
export function AudienceCell({ send }: { send: Pick<Send, 'audience' | 'recipient_counts'> }) {
  const audience = audienceLabel(send.audience);
  const sub = audience.kind === 'person' && audience.detail ? audience.detail : peopleLabel(send.recipient_counts);
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate text-sm text-secondary-foreground">{audience.name}</span>
      {sub ? <span className="text-2xs truncate text-subtle-foreground">{sub}</span> : null}
    </span>
  );
}

/** The send table's columns: Gönderim, Kime (md+), Durum, Teslim (lg+), Tarih (sm+, sortable). On a phone Kime and the date go under the name. */
export const SEND_COLUMNS: DataListColumn<Send>[] = [
  {
    id: 'send',
    width: 'minmax(0,2fr)',
    header: 'Gönderim',
    cell: (send) => (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-sm font-medium text-foreground">{templateLabel(send)}</span>
        <span className="text-2xs truncate font-mono text-subtle-foreground max-md:hidden">{send.template_key ?? ''}</span>
        <span className="text-2xs truncate text-subtle-foreground md:hidden">
          {audienceLabel(send.audience).name} · {formatSendTime(send.created_at)}
        </span>
      </span>
    ),
  },
  { id: 'audience', width: 'minmax(0,1.6fr)', from: 'md', header: 'Kime', cell: (send) => <AudienceCell send={send} /> },
  { id: 'status', width: '7.5rem', header: 'Durum', cell: (send) => <SendStatusBadge status={send.status} /> },
  { id: 'delivery', width: '7rem', from: 'lg', header: 'Teslim', cell: (send) => <Delivery send={send} /> },
  {
    id: 'created_at',
    width: '9rem',
    from: 'sm',
    header: 'Tarih',
    align: 'end',
    sortable: true,
    cell: (send) => <span className="text-xs text-muted-foreground tabular-nums">{formatSendTime(send.created_at)}</span>,
  },
];
