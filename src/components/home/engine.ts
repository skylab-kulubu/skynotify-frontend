/**
 * Özet's "Gönderim motoru": what waits in each lane of the queue, how much of
 * the send budget went, and what the engine lived through, from the summary's
 * `engine`. Only the figures that are not zero are said, and an idle engine
 * is one line. Counts and times; the server names no person here.
 */
import type { StripFigure } from "@/components/common/FigureStrip";
import { CLUB_TIME_ZONE } from "@/lib/format";
import { formatCount, sendListHref, type EngineBudgetWindow, type EngineLane, type SendSummary } from "@/lib/sends";

/** A thin bar: its share of 100 and what it says in words. */
export type EngineBar = Readonly<{ key: string; label: string; share: number; detail: string }>;

export type EngineView = Readonly<{
  /** Nothing waits, nothing went out in the budget's windows, nothing to say. */
  idle: boolean;
  /** Empty when nothing waits. */
  lanes: readonly EngineBar[];
  /** The windows that have a limit. */
  budget: readonly EngineBar[];
  /** Why bulk mail waits while the budget has room left for the rest; null when it does not. */
  budgetNote: string | null;
  figures: readonly StripFigure[];
}>;

const CLUB_HOUR = new Intl.DateTimeFormat("tr-TR", { timeZone: CLUB_TIME_ZONE, hour: "2-digit", minute: "2-digit" });
/** Without the year: a send is scheduled at most 30 days ahead. */
const CLUB_DAY_HOUR = new Intl.DateTimeFormat("tr-TR", { timeZone: CLUB_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "4 dakikadır": for how long the oldest one has waited; null under a minute, which is the queue's own pace. */
export function waitedText(seconds: number | null): string | null {
  if (seconds === null || seconds < MINUTE) return null;
  if (seconds < HOUR) return `${Math.floor(seconds / MINUTE)} dakikadır`;
  if (seconds < DAY) return `${Math.floor(seconds / HOUR)} saattir`;
  return `${Math.floor(seconds / DAY)} gündür`;
}

const queued = (lane: EngineLane) => lane.pending + lane.processing;

function laneBar(key: string, label: string, lane: EngineLane, longest: number): EngineBar {
  const waited = waitedText(lane.oldest_pending_seconds);
  return {
    key,
    label,
    share: (queued(lane) / longest) * 100,
    detail: [`${formatCount(queued(lane))} posta`, waited ? `en eskisi ${waited}` : null].filter(Boolean).join(" · "),
  };
}

const ofLimit = (used: number, limit: number) => `${formatCount(used)} / ${formatCount(limit)}`;

function budgetBar(key: string, label: string, { used, limit, bulk_used, bulk_limit }: EngineBudgetWindow): EngineBar[] {
  if (limit <= 0) return [];
  return [
    {
      key,
      label,
      share: Math.min((used / limit) * 100, 100),
      detail: [ofLimit(used, limit), bulk_used > 0 && bulk_limit > 0 ? `toplu ${ofLimit(bulk_used, bulk_limit)}` : null].filter(Boolean).join(" · "),
    },
  ];
}

const bulkShareSpent = ({ bulk_used, bulk_limit }: EngineBudgetWindow) => bulk_limit > 0 && bulk_used >= bulk_limit;

/** What the section shows; null for a backend that does not tell the engine's state (none, or its schedules alone). */
export function engineView(summary: Pick<SendSummary, "engine" | "bulk_held_until">, now: Date = new Date()): EngineView | null {
  const { lanes, budget } = summary.engine ?? {};
  if (!lanes || !budget) return null;
  const longest = Math.max(queued(lanes.bulk), queued(lanes.system));
  // Only mail whose time has come waits for the budget: a paused send's stays until someone resumes it.
  const spent = lanes.bulk.oldest_pending_seconds === null ? null : bulkShareSpent(budget.day) ? "günlük" : bulkShareSpent(budget.minute) ? "dakikalık" : null;
  const figures = engineFigures(summary, now);
  return {
    idle: longest === 0 && budget.minute.used === 0 && budget.day.used === 0 && figures.length === 0,
    lanes: longest === 0 ? [] : [laneBar("bulk", "Toplu", lanes.bulk, longest), laneBar("system", "Öncelikli", lanes.system, longest)],
    budget: [...budgetBar("minute", "Son dakika", budget.minute), ...budgetBar("day", "Son 24 saat", budget.day)],
    budgetNote: spent ? `Toplu gönderimin ${spent} payı doldu; bekleyenler yer açıldıkça gider.` : null,
    figures,
  };
}

/** The figures that are not zero. Colour only where something went wrong: a throttled account, a send that paused itself, mail that may have gone out, a schedule that did not start or whose time passed. */
function engineFigures({ engine, bulk_held_until }: Pick<SendSummary, "engine" | "bulk_held_until">, now: Date): StripFigure[] {
  const figures: StripFigure[] = [];
  const throttles = engine?.last_24_hours?.throttles ?? 0;
  const held = bulk_held_until && new Date(bulk_held_until) > now ? bulk_held_until : null;
  if (throttles > 0 || held) {
    figures.push({
      key: "throttles",
      label: "Yavaşlatma · 24 saat",
      value: formatCount(throttles),
      note: held ? `bekleme sonu ${CLUB_HOUR.format(new Date(held))}` : "posta sunucusundan",
      tone: "busy",
    });
  }

  const { operator = 0, failure_rate = 0 } = engine?.paused_sends ?? {};
  if (operator + failure_rate > 0) {
    figures.push({
      key: "paused",
      label: "Duraklatılan",
      value: formatCount(operator + failure_rate),
      note: failure_rate > 0 ? `hata oranından ${formatCount(failure_rate)}` : "elle",
      tone: failure_rate > 0 ? "bad" : undefined,
      // A send that paused itself has failed recipients: the list has it under Sorunlu.
      href: failure_rate > 0 ? sendListHref({ status: "failed" }) : undefined,
    });
  }

  const uncertain = engine?.uncertain_recipients ?? 0;
  if (uncertain > 0) figures.push({ key: "uncertain", label: "Gitmiş olabilir", value: formatCount(uncertain), note: "alıcı, son 7 gün", tone: "busy" });
  const retryable = engine?.retryable_recipients ?? 0;
  if (retryable > 0) figures.push({ key: "retryable", label: "Yeniden denenebilir", value: formatCount(retryable), note: "alıcı, son 7 gün" });

  const schedules = engine?.schedules;
  if (schedules && schedules.next_7_days > 0) {
    const first = schedules.next_at ? new Date(schedules.next_at) : null;
    const overdue = first !== null && now.getTime() - first.getTime() > MINUTE * 1000;
    figures.push({
      key: "schedules",
      label: "Zamanlanan · 7 gün",
      value: formatCount(schedules.next_7_days),
      note: overdue ? "zamanı geçti" : first ? `ilki ${CLUB_DAY_HOUR.format(first)}` : undefined,
      // SkyNotify starts a send within moments of its time: one still waiting after a minute is not being started.
      tone: overdue ? "busy" : undefined,
      href: sendListHref({ status: "scheduled" }),
    });
  }
  const notStarted = engine?.last_24_hours?.schedule_failures ?? 0;
  if (notStarted > 0) {
    figures.push({ key: "notStarted", label: "Başlatılamayan", value: formatCount(notStarted), note: "son 24 saat", tone: "bad", href: sendListHref({ status: "fire_failed" }) });
  }
  return figures;
}
