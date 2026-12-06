// The rewrite's figure strip (hub spec skynotify-frontend-rewrite §2.2, §12):
// a page's figures in one row with dividers, each small, beside its change
// and over what it compares with. No stack of cards. The panel's own part
// until Kaan says where it belongs in skylcn (spec §12 K1: StatCard side by
// side, or a StatStrip variant); then this file gives way to it.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Sparkline, TrendBadge } from '@skylab-kulubu/skylcn-ui';

export type StripFigure = Readonly<{
  key: string;
  label: string;
  value: string;
  /** Under the number: what it compares with, in words ("dün 10"). */
  note?: ReactNode;
  /** The change against the previous period, in percent (changeOf); null says there is none to say. */
  change?: number | null;
  riseIsGood?: boolean;
  /** Recent figures, oldest first: a small line beside the number, from wide screens up. */
  trend?: readonly number[];
  tone?: 'bad' | 'busy';
  /** Makes the number a link, such as to the list it counts. */
  href?: string;
}>;

/** A page's figures in one row with dividers: a small label, the number, its change, what it compares with. */
export function FigureStrip({ figures, label = 'Sayılar' }: { figures: readonly StripFigure[]; label?: string }) {
  return (
    <section aria-label={label} className="border-border-subtle grid grid-cols-2 rounded-lg border sm:flex sm:divide-x sm:divide-border-subtle">
      {figures.map((figure) => (
        <div
          key={figure.key}
          className="flex min-w-0 flex-1 items-end justify-between gap-3 px-4 py-3 max-sm:border-border-subtle max-sm:odd:border-r max-sm:[&:nth-child(n+3)]:border-t"
        >
          <dl className="min-w-0">
            <dt className="text-2xs text-subtle-foreground truncate">{figure.label}</dt>
            <dd className="mt-0.5 flex items-baseline gap-2">
              {figure.href ? (
                <Link href={figure.href} aria-label={`${figure.label}: ${figure.value}`} className={`text-lg font-semibold tabular-nums underline-offset-4 hover:underline ${toneText(figure.tone)}`}>
                  {figure.value}
                </Link>
              ) : (
                <span className={`text-lg font-semibold tabular-nums ${toneText(figure.tone)}`}>{figure.value}</span>
              )}
              {figure.change !== undefined ? <TrendBadge value={figure.change} riseIsGood={figure.riseIsGood ?? true} /> : null}
            </dd>
            {figure.note ? <dd className="text-2xs text-muted-foreground truncate tabular-nums">{figure.note}</dd> : null}
          </dl>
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
