/**
 * The rules of a send's Açılma ve tıklama block (hub spec
 * skynotify-frontend-rewrite §2.7, §4.3, §8.3; ticket 05) that are not
 * drawing. Yusuf 06.12: a link goes by its text and its target, never by its
 * place; a mail without buttons has no button figures at all; the links the
 * frame adds are no buttons. Until the backend names each link (B-2), there
 * are no buttons to show: no data rather than wrong data — and the counts of
 * clickers and clicks, which then count the frame's links too, are not shown.
 */
import { linkNames, linkTarget, mailButtons } from "@/components/common/links";
import { formatCount } from "@/lib/sends";
import {
  SERIES_LABELS,
  trackingSeries,
  untrackedParts,
  type TrackingAggregate,
  type TrackingLinkCounts,
  type TrackingSeriesRow,
} from "@/lib/tracking-report";

export type ButtonRow = Readonly<{ id: number; name: string; target: string; url: string; clickers: number; clicks: number }>;

export type MailButtons = Readonly<{
  /** Whether the mail has buttons of its own, as B-2 marks them: only then are clickers and clicks shown. */
  any: boolean;
  /** The buttons that still have a name, in the mail's order. */
  rows: readonly ButtonRow[];
  /** Some button's address and text were cleared a year on: its row is gone, its clicks still count in Tıklayan. */
  cleared: boolean;
}>;

/** The mail's own buttons from the send's whole link list, each by its name and target. */
export function mailButtonRows(links: readonly TrackingLinkCounts[] | null | undefined): MailButtons {
  const all = [...(links ?? [])].sort((a, b) => a.position - b.position);
  const names = linkNames(all);
  const content = mailButtons(all);
  const rows: ButtonRow[] = [];
  for (const link of content) {
    const name = names.get(link) ?? "";
    if (!name) continue;
    rows.push({ id: link.id, name, target: linkTarget(link.url), url: link.url ?? "", clickers: link.unique_clickers, clicks: link.clicks });
  }
  return { any: content.length > 0, rows, cleared: rows.length < content.length };
}

/** "11 kişi takip edildi · 1 edilmedi", and the reasons the untracked were left out, for the tooltip. */
export function trackedLine(report: Pick<TrackingAggregate, "tracked_recipients" | "untracked_by_reason">): { text: string; reasons: string | null } {
  const untracked = untrackedParts(report.untracked_by_reason);
  const text = `${formatCount(report.tracked_recipients)} kişi takip edildi${untracked.total > 0 ? ` · ${formatCount(untracked.total)} edilmedi` : ""}`;
  return { text, reasons: untracked.parts.length > 0 ? untracked.parts.join(" · ") : null };
}

export type SeriesColumn = Readonly<{ key: keyof Omit<TrackingSeriesRow, "at" | "interval" | "label">; label: string }>;

/** The Zaman içinde table's count columns: the opens, and the clicks only for a mail with buttons. */
export function seriesColumns(buttons: boolean): SeriesColumn[] {
  const opens: SeriesColumn[] = [
    { key: "likely_human_opens", label: SERIES_LABELS.likely_human_opens },
    { key: "automated_opens", label: SERIES_LABELS.automated_opens },
  ];
  if (!buttons) return opens;
  return [
    ...opens,
    { key: "likely_human_clicks", label: SERIES_LABELS.likely_human_clicks },
    { key: "automated_clicks", label: SERIES_LABELS.automated_clicks },
  ];
}

/** The rows of the series, the empty hours and days filled; none when nothing happened. */
export function seriesRows(report: Pick<TrackingAggregate, "series">): TrackingSeriesRow[] {
  const rows = trackingSeries(report.series);
  return rows.some((row) => row.likely_human_opens + row.automated_opens + row.likely_human_clicks + row.automated_clicks > 0) ? rows : [];
}

/** The small line beside the figures: likely real opens, and the clicks for a mail with buttons. */
export function sparkValues(rows: readonly TrackingSeriesRow[], buttons: boolean): number[] {
  return rows.map((row) => row.likely_human_opens + (buttons ? row.likely_human_clicks : 0));
}
