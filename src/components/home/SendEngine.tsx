'use client';

// Özet's sender engine: what waits in each lane and how much of the send
// budget went, as thin bars, and under them the figures that are not zero.
// It reads the summary Özet already has. A backend that does not tell the
// engine's state shows nothing.

import { BarList, Section } from '@skylab-kulubu/skylcn-ui';
import { FigureStrip } from '@/components/common/FigureStrip';
import type { SendSummary } from '@/lib/sends';
import { engineView, type EngineBar } from './engine';

const TITLE = 'Gönderim motoru';

export function SendEngineSection({ summary }: { summary: SendSummary }) {
  const engine = engineView(summary);
  if (!engine) return null;
  return (
    <Section aria-label={TITLE} title={TITLE}>
      {engine.idle ? (
        <Empty />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
            <div className="min-w-0">
              <Heading>Sırada</Heading>
              {engine.lanes.length > 0 ? <Bars bars={engine.lanes} /> : <Empty />}
            </div>
            {engine.budget.length > 0 ? (
              <div className="min-w-0">
                <Heading>Gönderim bütçesi</Heading>
                <Bars bars={engine.budget} />
                {engine.budgetNote ? <p className="text-2xs text-muted-foreground">{engine.budgetNote}</p> : null}
              </div>
            ) : null}
          </div>
          {engine.figures.length > 0 ? <FigureStrip figures={engine.figures} label="Yavaşlatma, duraklama ve zamanlama" /> : null}
        </div>
      )}
    </Section>
  );
}

function Heading({ children }: { children: string }) {
  return <h3 className="text-2xs text-subtle-foreground mb-1">{children}</h3>;
}

function Empty() {
  return <p className="text-xs text-muted-foreground">Kuyruk boş.</p>;
}

/** Each bar against 100; the row's own padding is for a list one picks from, so the bars start where the heading does. */
function Bars({ bars }: { bars: readonly EngineBar[] }) {
  return <BarList className="-mx-2.5" max={100} items={bars.map(({ key, label, share, detail }) => ({ key, label, value: share, detail }))} />;
}
