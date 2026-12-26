// Raporlar's table: the send, its five figures and its date. Below `lg` the
// figures go under the send's name, each with its label, so a phone compares
// them too; the date has a column of its own from `xl`.

import type { DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { PausedBadge, RecipientStatusBadge, SendStatusBadge } from '@/components/sends/StatusBadge';
import {
  clickedFigure,
  deliveredFigure,
  NONE,
  openedFigure,
  reportBadge,
  undeliveredFigure,
  unsubscribedFigure,
  type ReportFigure,
  type SendReport,
} from '@/lib/send-reports';
import { audienceLabel, formatSendTime, templateLabel } from '@/lib/sends';

const FIGURES: ReadonlyArray<Readonly<{ id: string; label: string; width: string; sortable?: true; read: (send: SendReport) => ReportFigure }>> = [
  { id: 'delivered', label: 'Teslim', width: '6rem', read: deliveredFigure },
  { id: 'open_rate', label: 'Açılma', width: '6rem', sortable: true, read: openedFigure },
  { id: 'clicked', label: 'Tıklama', width: '6rem', read: clickedFigure },
  { id: 'unsubscribed', label: 'Çıkış', width: '5rem', read: unsubscribedFigure },
  { id: 'undelivered', label: 'Kalıcı ret', width: '5rem', read: undeliveredFigure },
];

function FigureCell({ value, note, unknown }: ReportFigure) {
  return (
    <span className="flex flex-col items-end leading-tight tabular-nums">
      <span className={unknown ? 'text-2xs text-subtle-foreground' : 'text-sm text-secondary-foreground'}>{value}</span>
      {note ? <span className="text-2xs text-subtle-foreground">{note}</span> : null}
    </span>
  );
}

/** "Teslim %96 (192 / 200)   Açılma %40 (72 / 180)": what the columns say, for a screen without room for them. */
function FiguresLine({ send }: { send: SendReport }) {
  const figures = FIGURES.map(({ label, read }) => ({ label, ...read(send) })).filter(({ value }) => value !== NONE);
  if (figures.length === 0) return null;
  return (
    <span className="text-2xs mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-subtle-foreground tabular-nums lg:hidden">
      {figures.map(({ label, value, note, unknown }) => (
        <span key={label} className="whitespace-nowrap">
          {label} <span className={unknown ? undefined : 'font-medium text-secondary-foreground'}>{value}</span>
          {note ? ` (${note})` : null}
        </span>
      ))}
    </span>
  );
}

/** Why the send's figures are not final (it still goes out, waits to be resumed, or was cancelled), or that it was sent to nobody. */
function StateBadge({ send }: { send: SendReport }) {
  const status = reportBadge(send);
  if (status === 'skipped') return <RecipientStatusBadge status={status} />;
  if (status === 'paused') return <PausedBadge reason={send.paused_reason} />;
  return status ? <SendStatusBadge send={{ status }} /> : null;
}

export const REPORT_COLUMNS: DataListColumn<SendReport>[] = [
  {
    id: 'send',
    width: 'minmax(0,1fr)',
    header: 'Gönderim',
    cell: (send) => (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="max-w-full truncate text-sm font-medium text-foreground">{templateLabel(send)}</span>
          <StateBadge send={send} />
        </span>
        <span className="text-2xs truncate text-subtle-foreground">
          <span className="tabular-nums xl:hidden">{formatSendTime(send.created_at)} · </span>
          {audienceLabel(send.audience).name}
        </span>
        <FiguresLine send={send} />
      </span>
    ),
  },
  ...FIGURES.map(
    ({ id, label, width, sortable, read }): DataListColumn<SendReport> => ({
      id,
      width,
      from: 'lg',
      align: 'end',
      header: label,
      sortable,
      cell: (send) => <FigureCell {...read(send)} />,
    }),
  ),
  {
    id: 'created_at',
    width: '9rem',
    from: 'xl',
    align: 'end',
    header: 'Tarih',
    sortable: true,
    cell: (send) => <span className="text-xs text-muted-foreground tabular-nums">{formatSendTime(send.created_at)}</span>,
  },
];
