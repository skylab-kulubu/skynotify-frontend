'use client';

// Yeniden yazımın ortak parçaları (prototip): küçük, karşılaştırmalı sayılar
// tek şeritte; gönderim tablosunun sütunları; teslim hücresi. Yeni tasarım
// dili: bilgi tabloda, sayılar küçük, açıklama tek satır.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Sparkline, TrendBadge, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { SendStatusBadge } from '@/components/sends/StatusBadge';
import {
  audienceLabel,
  formatCount,
  formatSendTime,
  peopleLabel,
  sendFigures,
  templateLabel,
  type Send,
} from '@/lib/sends';

export type StripFigure = Readonly<{
  key: string;
  label: string;
  value: string;
  /** Under the number: what it compares with, in words ("dün 10"). */
  note?: ReactNode;
  /** The change against the previous period, in percent. */
  change?: number | null;
  riseIsGood?: boolean;
  /** Recent figures, oldest first: a small line beside the number. */
  trend?: readonly number[];
  tone?: 'bad' | 'busy';
  href?: string;
}>;

/** Sayılar tek şeritte, bölmelerle: etiket küçük, sayı orta boy, yanında değişim. Kart yığını yok. */
export function FigureStrip({ figures, label = 'Sayılar' }: { figures: readonly StripFigure[]; label?: string }) {
  return (
    <section aria-label={label} className="border-border-subtle grid grid-cols-2 rounded-lg border sm:flex sm:divide-x sm:divide-border-subtle">
      {figures.map((figure) => (
        <div key={figure.key} className="flex min-w-0 flex-1 items-end justify-between gap-3 px-4 py-3 max-sm:odd:border-r max-sm:border-border-subtle max-sm:[&:nth-child(n+3)]:border-t">
          <div className="min-w-0">
            <p className="text-2xs text-subtle-foreground truncate">{figure.label}</p>
            <p className="mt-0.5 flex items-baseline gap-2">
              {figure.href ? (
                <Link href={figure.href} className={`text-lg font-semibold tabular-nums underline-offset-4 hover:underline ${toneText(figure.tone)}`}>
                  {figure.value}
                </Link>
              ) : (
                <span className={`text-lg font-semibold tabular-nums ${toneText(figure.tone)}`}>{figure.value}</span>
              )}
              {figure.change !== undefined ? <TrendBadge value={figure.change} riseIsGood={figure.riseIsGood ?? true} /> : null}
            </p>
            {figure.note ? <p className="text-2xs text-muted-foreground truncate tabular-nums">{figure.note}</p> : null}
          </div>
          {figure.trend && figure.trend.length > 1 ? <Sparkline values={figure.trend} className="hidden h-7 w-24 shrink-0 lg:block" /> : null}
        </div>
      ))}
    </section>
  );
}

function toneText(tone: StripFigure['tone']): string {
  if (tone === 'bad') return 'text-destructive';
  if (tone === 'busy') return 'text-warning';
  return 'text-foreground';
}

/** Değişim yüzdesi; önceki dönem sıfırsa söylenmez. */
export function changeOf(now: number, before: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** "12 / 12" ve ulaşmayan varsa kırmızıyla "3 ulaşmadı". */
export function Delivery({ send }: { send: Send }) {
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

/** Kime: liste ya da kişi, altında kaç kişi ya da adres. */
export function AudienceCell({ send }: { send: Send }) {
  const audience = audienceLabel(send.audience);
  const sub = audience.kind === 'person' && audience.detail ? audience.detail : peopleLabel(send.recipient_counts);
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate text-sm text-secondary-foreground">{audience.name}</span>
      {sub ? <span className="text-2xs truncate text-subtle-foreground">{sub}</span> : null}
    </span>
  );
}

/** Gönderim tablosunun sütunları: ana ekranda ve Gönderimler'de aynı. */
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
