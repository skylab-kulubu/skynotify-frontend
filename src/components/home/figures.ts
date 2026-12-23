/**
 * Özet's figures: four small numbers, each beside what it compares with.
 * Today against yesterday, the last seven days against the seven before
 * with the month's small line, the mail still queued, and the sends with a
 * problem in the last 30 days.
 */
import type { StripFigure } from "@/components/common/FigureStrip";
import { changeOf } from "@/components/common/figures";
import { CLUB_TIME_ZONE } from "@/lib/format";
import { formatCount, sendListHref, type SendSummary } from "@/lib/sends";

/** The days the summary covers, ending today; the sends with a problem are counted over the same days. */
export const SUMMARY_DAYS = 30;

const CLUB_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: CLUB_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * The first day of a window of `days` days ending today, as the club's
 * calendar has it (`YYYY-MM-DD`, Europe/Istanbul): the send list's `from`
 * reads it so, and the summary's `daily_sent` starts on it.
 */
export function windowStart(days: number, now: Date = new Date()): string {
  const today = CLUB_DAY.format(now);
  const [year, month, day] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - (days - 1))).toISOString().slice(0, 10);
}

/**
 * The summary's first day: where its `daily_sent` starts, as the server's
 * clock and the club's calendar have it. The sends with a problem are
 * counted from it, so the figure and the list it leads to cover the same
 * days as the rest of Özet. A summary without days (none should come) falls
 * back on the browser's clock.
 */
export function summaryStart(summary: Pick<SendSummary, "daily_sent">, now: Date = new Date()): string {
  return summary.daily_sent[0]?.date ?? windowStart(SUMMARY_DAYS, now);
}

/** Where the failed figure and the attention list's "all" lead: Sorunlu, from the summary's first day. */
export function failedListHref(from: string): string {
  return sendListHref({ status: "failed", from });
}

/**
 * The four figures. `failed` is how many sends with a problem the last 30
 * days hold (the send list's total for Sorunlu from the summary's first day):
 * the summary's own `send_counts.failed` counts every day there ever was,
 * which would keep an old bounce on the home screen for good. Null while it
 * is not known; "okunamadı" when it could not be read.
 */
export function homeFigures(summary: SendSummary, failed: number | null | "error"): StripFigure[] {
  const days = summary.daily_sent.map((day) => day.sent);
  const today = days.at(-1) ?? 0;
  const yesterday = days.at(-2) ?? 0;
  const week = days.slice(-7).reduce((sum, n) => sum + n, 0);
  const weekBefore = days.slice(-14, -7).reduce((sum, n) => sum + n, 0);
  const waiting = summary.queue_counts.pending + summary.queue_counts.processing;
  return [
    { key: "today", label: "Bugün gönderilen", value: formatCount(today), change: changeOf(today, yesterday), note: `dün ${formatCount(yesterday)} posta` },
    {
      key: "week",
      label: "Son 7 gün",
      value: formatCount(week),
      change: changeOf(week, weekBefore),
      note: `önceki 7 gün ${formatCount(weekBefore)} posta`,
      trend: days,
    },
    { key: "waiting", label: "Sırada", value: formatCount(waiting), note: "posta", tone: waiting > 0 ? "busy" : undefined },
    failedFigure(failed, summaryStart(summary)),
  ];
}

function failedFigure(failed: number | null | "error", from: string): StripFigure {
  const base = { key: "failed", label: "Sorunlu gönderim" } as const;
  if (failed === null) return { ...base, value: "—", note: `son ${SUMMARY_DAYS} gün` };
  if (failed === "error") return { ...base, value: "—", note: "okunamadı" };
  return {
    ...base,
    value: formatCount(failed),
    note: `son ${SUMMARY_DAYS} gün`,
    tone: failed > 0 ? "bad" : undefined,
    href: failed > 0 ? failedListHref(from) : undefined,
  };
}

/** At most this many rows of each kind in Dikkat isteyenler; more leads to the whole list. */
export const ATTENTION_ROWS = 3;

/** "5 onay isteğinin tümü": the row after the first three, when there are more. */
export function moreLabel(total: number, what: "pending" | "returned" | "failed" | "fire_failed" | "sending"): string {
  const count = formatCount(total);
  switch (what) {
    case "pending":
      return `${count} onay isteğinin tümü`;
    case "returned":
      return `Geri gönderilen ${count} isteğin tümü`;
    case "failed":
      return `${count} sorunlu gönderimin tümü`;
    case "fire_failed":
      return `Başlatılamayan ${count} gönderimin tümü`;
    case "sending":
      return `Süren ${count} gönderimin tümü`;
  }
}
