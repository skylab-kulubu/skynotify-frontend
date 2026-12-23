'use client';

// Açılma ve tıklama in a tracked send's right column: who opened it (likely
// real), who only showed automatic opens, and — only for a mail with buttons
// the backend names (B-2) — who clicked and each button by its text and
// target. How many were tracked and why not in one line, the caveat in one
// line with its long form in a tooltip, a small line for the hours and days
// and the same counts in a table that opens. A year after the send only the
// kept totals are left.

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button, Section, Sparkline, Tooltip } from '@skylab-kulubu/skylcn-ui';
import type { Query } from '@/lib/api/react';
import { formatCount } from '@/lib/sends';
import { shareOf, TRACKING_CAVEAT, TRACKING_EXPIRED_TEXT, type TrackingAggregate, type TrackingSummary } from '@/lib/tracking-report';
import { mailButtonRows, seriesColumns, seriesRows, sparkValues, trackedLine, type MailButtons } from './tracking-block';

export const TRACKING_SECTION_ID = 'acilma-ve-tiklama';

/** The block of a tracked send; the page loads the summary once, for the recipients too. */
export function TrackingBlock({ summary }: { summary: Query<TrackingSummary | null> }) {
  return (
    <Section id={TRACKING_SECTION_ID} aria-label="Açılma ve tıklama" title="Açılma ve tıklama" level={2}>
      <TrackingBody summary={summary} />
    </Section>
  );
}

/** In the block's place for a send that is never tracked: why, and no counts. */
export function NeverTrackedBlock({ text }: { text: string }) {
  return (
    <Section id={TRACKING_SECTION_ID} aria-label="Açılma ve tıklama" title="Açılma ve tıklama" level={2}>
      <p className="text-xs text-muted-foreground">{text}</p>
    </Section>
  );
}

function TrackingBody({ summary }: { summary: Query<TrackingSummary | null> }) {
  if (summary.status === 'loading') return <div className="shimmer-block h-24 rounded-md" aria-label="Takip bilgisi yükleniyor" role="status" />;
  if (summary.status === 'error') {
    return (
      <div className="space-y-2 text-xs">
        <p role="alert" className="text-destructive">
          Takip bilgisi yüklenemedi: {summary.error.message}
        </p>
        <Button variant="outline" size="sm" onClick={() => void summary.reload()}>
          Tekrar dene
        </Button>
      </div>
    );
  }
  const data = summary.data;
  if (!data || !data.tracking_requested) return <p className="text-xs text-muted-foreground">Bu gönderim için takip bilgisi yok.</p>;
  const report = data.report;
  if (data.retained) {
    // A year on: the kept totals of a send to at least ten tracked recipients, or nothing.
    return report ? (
      <div className="space-y-3">
        <Figures report={report} buttons={mailButtonRows(report.clicks_by_link)} />
        <p className="text-2xs text-muted-foreground">{TRACKING_EXPIRED_TEXT}</p>
        <Buttons buttons={mailButtonRows(report.clicks_by_link)} />
      </div>
    ) : (
      <p className="text-xs text-muted-foreground">Bu gönderimin toplamı saklanmadı: 10'dan az kişi takip edilmişti.</p>
    );
  }
  if (!report) return <p className="text-xs text-muted-foreground">Bu gönderim için takip bilgisi yok.</p>;
  const buttons = mailButtonRows(report.clicks_by_link);
  const rows = seriesRows(report);
  const spark = sparkValues(rows, buttons.any);
  return (
    <div className="space-y-3">
      <Tooltip label={<span className="block max-w-64">{TRACKING_CAVEAT}</span>}>
        <span tabIndex={0} className="text-2xs w-fit cursor-help text-subtle-foreground underline decoration-dotted underline-offset-2">
          Açılma kesin değil; tıklama daha güçlü işaret.
          <span className="sr-only"> {TRACKING_CAVEAT}</span>
        </span>
      </Tooltip>
      <Figures report={report} buttons={buttons} />
      {spark.length > 1 ? <Sparkline values={spark} className="h-8 w-full" /> : null}
      <Buttons buttons={buttons} />
      {rows.length > 0 ? <SeriesTable rows={rows} buttons={buttons.any} /> : null}
    </div>
  );
}

function Mini({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs truncate text-subtle-foreground">{label}</dt>
      <dd className="flex items-baseline gap-1">
        <span className="text-sm font-semibold text-foreground tabular-nums">{value}</span>
        {note ? <span className="text-2xs text-muted-foreground tabular-nums">{note}</span> : null}
      </dd>
    </div>
  );
}

/** Açan, Tıklayan (only a mail with buttons), Yalnız otomatik (not in kept totals), and how many were tracked. */
function Figures({ report, buttons }: { report: TrackingAggregate; buttons: MailButtons }) {
  const tracked = trackedLine(report);
  const share = (part: number) => shareOf(part, report.tracked_recipients);
  return (
    <div className="space-y-1">
      <dl className="grid grid-cols-3 gap-2">
        <Mini label="Açan" value={formatCount(report.unique_likely_human_opens)} note={share(report.unique_likely_human_opens)} />
        {/* From B-2 on the backend answers null for a send without buttons of its own: nothing to show, not 0. */}
        {buttons.any && typeof report.unique_clickers === 'number' ? (
          <Mini label="Tıklayan" value={formatCount(report.unique_clickers)} note={share(report.unique_clickers)} />
        ) : null}
        {report.automated_only_recipients !== undefined ? (
          <Mini label="Yalnız otomatik" value={formatCount(report.automated_only_recipients)} note={share(report.automated_only_recipients)} />
        ) : null}
      </dl>
      {tracked.reasons ? (
        <Tooltip label={tracked.reasons}>
          <p tabIndex={0} className="text-2xs w-fit cursor-help text-muted-foreground tabular-nums underline decoration-dotted underline-offset-2">
            {tracked.text}
            <span className="sr-only"> ({tracked.reasons})</span>
          </p>
        </Tooltip>
      ) : (
        <p className="text-2xs text-muted-foreground tabular-nums">{tracked.text}</p>
      )}
    </div>
  );
}

/** The mail's own buttons by name and target, with who and how many times clicked; nothing for a mail without them. */
function Buttons({ buttons }: { buttons: MailButtons }) {
  if (!buttons.any) return null;
  return (
    <div className="space-y-1">
      {buttons.rows.length > 0 ? (
        <table className="w-full table-fixed text-xs">
          <caption className="sr-only">Düğmeler</caption>
          <thead>
            <tr className="text-2xs text-subtle-foreground">
              <th scope="col" className="py-1 text-left font-normal">
                Düğme
              </th>
              <th scope="col" className="w-10 py-1 text-right font-normal">
                Kişi
              </th>
              <th scope="col" className="w-14 py-1 pl-2 text-right font-normal">
                Tıklama
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {buttons.rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                  <span className="block truncate text-secondary-foreground">{row.name}</span>
                  {row.target && row.target !== row.name ? (
                    <span className="text-2xs block truncate text-subtle-foreground" title={row.url}>
                      {row.target}
                    </span>
                  ) : null}
                </th>
                <td className="py-1.5 text-right align-top tabular-nums">{formatCount(row.clickers)}</td>
                <td className="py-1.5 pl-2 text-right align-top tabular-nums">{formatCount(row.clicks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {buttons.cleared ? (
        <p className="text-2xs text-muted-foreground">{buttons.cleared === 'erased' ? 'Bazı bağlantı adları silindi.' : 'Bağlantı adları bir yıl sonra silindi.'}</p>
      ) : null}
    </div>
  );
}

/** The hours and days after the send, as a table that opens: the opens, and the clicks for a mail with buttons. */
function SeriesTable({ rows, buttons }: { rows: ReturnType<typeof seriesRows>; buttons: boolean }) {
  const [open, setOpen] = useState(false);
  const columns = seriesColumns(buttons);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-2xs inline-flex items-center gap-1 rounded-sm text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRight aria-hidden className={`size-3 transition-transform ${open ? 'rotate-90' : ''}`} />
        Zaman içinde
      </button>
      {open ? (
        <div className="mt-2">
          <table className="text-2xs w-full table-fixed">
            <caption className="sr-only">Zaman içinde</caption>
            <thead>
              <tr className="text-subtle-foreground">
                <th scope="col" className="w-22 py-1 pr-2 text-left align-bottom font-normal">
                  Zaman
                </th>
                {columns.map((column) => (
                  <th key={column.key} scope="col" className="py-1 pl-1 text-right align-bottom leading-tight font-normal">
                    {/* The narrow column says it short; a screen reader hears the whole name. */}
                    <span aria-hidden>{column.short}</span>
                    <span className="sr-only">{column.label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {rows.map((row) => (
                <tr key={row.at}>
                  <th scope="row" className="truncate py-1 pr-2 text-left font-normal text-secondary-foreground">
                    {row.label}
                  </th>
                  {columns.map((column) => (
                    <td key={column.key} className="py-1 pl-1 text-right tabular-nums">
                      {formatCount(row[column.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
