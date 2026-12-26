/**
 * Raporlar: the sends side by side, each with what came of it
 * (skynotify-backend `GET /mail_tasks/report`, for one who reads the sends).
 *
 * Counts only, no person. A count SkyNotify does not know is null, never 0:
 * it is shown as "bilinmiyor" and no rate is worked out from it. A send that was
 * never tracked is "izlenmiyor" instead: there is nothing to know.
 */
import type { ApiClient, ApiPage } from "./api/client";
import type { CsvSource } from "./csv-download";
import { pageRange, readOption, readPage, viewHref } from "./list-view";
import { DEFAULT_SEND_SORT, formatCount, readCalendarDays, SEND_PAGE_SIZE, type SendAudience, type SendSort, type SendStatus } from "./sends";
import type { MailTemplate } from "./templates";

export type SendReport = Readonly<{
  id: string;
  created_at: string;
  kind: "bulk" | "single" | "system";
  /** Not whether it is done: `failed` from its first failure on, `sent` also when it was cancelled on the way (`reportState`). */
  status: SendStatus;
  /** `duyuru` has an unsubscribe link, `islem` has none; null for a send from before purposes. */
  purpose: "islem" | "duyuru" | null;
  template_id: string | null;
  template_name: string | null;
  template_key: string | null;
  audience: SendAudience;
  /** Every recipient, the skipped ones included. */
  recipients: number;
  /** The ones never sent to on purpose; an older backend does not say. */
  skipped?: number;
  /** The inbox items it wrote; an older backend does not say. */
  inbox_written?: number;
  sent: number;
  /** The recipients whose mail has not gone out yet; an older backend does not say (no `cancelled_at` and `tracking_requested` either). */
  pending?: number;
  /** While set, the pending ones wait until the send is resumed; an older backend does not say. */
  paused_at?: string | null;
  paused_reason?: "operator" | "failure_rate" | null;
  cancelled_at?: string | null;
  delivered: number | null;
  /** Hard bounces, the ones refused while sending included. */
  undelivered: number | null;
  /** Refused for good while sending; known also when `undelivered` is not. */
  refused: number | null;
  /** False for a send never tracked; `tracking` is null then, and also once a tracked send's counts are gone. */
  tracking_requested?: boolean | null;
  tracking: Readonly<{
    retained: boolean;
    tracked_recipients: number;
    unique_likely_human_opens: number;
    /** Null for a mail whose links have no role. */
    unique_clickers: number | null;
  }> | null;
  unsubscribed: number | null;
}>;

// ---------------------------------------------------------------------------
// The view: /reports?kind=single&template=<id>&from=2026-11-01&to=2026-11-30&sort=open_rate&order=asc&page=2

export const REPORTS_PATH = "/reports";

export type ReportKind = "bulk" | "single" | "system" | "all";

/** Sends to many first: they are the ones worth comparing. */
export const REPORT_KINDS: ReadonlyArray<Readonly<{ value: ReportKind; label: string }>> = [
  { value: "bulk", label: "Toplu" },
  { value: "single", label: "Tek kişiye" },
  { value: "system", label: "Otomatik" },
  { value: "all", label: "Tümü" },
];

export type ReportView = Readonly<{
  kind: ReportKind;
  /** A Mail template's id, or empty for every template. */
  template: string;
  /** Calendar days in the club's zone (`YYYY-MM-DD`), or empty. */
  from: string;
  to: string;
  sort: SendSort;
  page: number;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The view an address asks for; what the API would refuse means the default. */
export function readReportView(params: URLSearchParams): ReportView {
  const template = params.get("template")?.trim() ?? "";
  return {
    kind: readOption(params, "kind", REPORT_KINDS, "bulk"),
    template: UUID.test(template) ? template.toLowerCase() : "",
    ...readCalendarDays(params),
    sort: {
      field: params.get("sort") === "open_rate" ? "open_rate" : "created_at",
      direction: params.get("order") === "asc" ? "asc" : "desc",
    },
    page: readPage(params),
  };
}

export function reportHref(view: ReportView): string {
  return viewHref(REPORTS_PATH, {
    kind: [view.kind, "bulk"],
    template: [view.template, ""],
    from: [view.from, ""],
    to: [view.to, ""],
    sort: [view.sort.field, DEFAULT_SEND_SORT.field],
    order: [view.sort.direction, DEFAULT_SEND_SORT.direction],
    page: [view.page, 1],
  });
}

/** Whether a template or a date narrows the sends: what the chips say and Temizle clears. */
export function reportFiltered(view: Pick<ReportView, "template" | "from" | "to">): boolean {
  return Boolean(view.template || view.from || view.to);
}

type ReportFilter = Pick<ReportView, "kind" | "template" | "from" | "to">;

/** The table, the summary and the CSV file ask for the same sends. */
function filterQuery(view: ReportFilter): Record<string, string> {
  return {
    ...(view.kind === "all" ? {} : { kind: view.kind }),
    ...(view.template ? { template_id: view.template } : {}),
    ...(view.from ? { from: view.from } : {}),
    ...(view.to ? { to: view.to } : {}),
  };
}

export function fetchReportPage(api: ApiClient, view: ReportView, signal?: AbortSignal): Promise<ApiPage<SendReport>> {
  const order = { _sort: view.sort.field, _order: view.sort.direction };
  return api.getPage<SendReport>("/mail_tasks/report", { query: { ...filterQuery(view), ...order, ...pageRange(view.page, SEND_PAGE_SIZE) }, signal });
}

/** The most sends one request answers with (skynotify-backend maxReportPage), and so what the summary adds up. */
export const REPORT_SUMMARY_SIZE = 100;

/** The newest sends of the filter, whatever the table's order and page: the API gives no totals over them. */
export function fetchReportSummary(api: ApiClient, view: ReportFilter, signal?: AbortSignal): Promise<ApiPage<SendReport>> {
  return api.getPage<SendReport>("/mail_tasks/report", { query: { ...filterQuery(view), ...pageRange(1, REPORT_SUMMARY_SIZE) }, signal });
}

/** Every send of the filter, not only the page shown; the API gives them newest first. */
export function reportCsv(view: ReportFilter): CsvSource {
  return { path: "/mail_tasks.csv", query: filterQuery(view), name: "raporlar.csv" };
}

const TEMPLATE_PAGE = 100;

/** Every template, the archived ones too: their sends are still here to compare. */
export async function fetchReportTemplates(api: ApiClient, signal?: AbortSignal): Promise<MailTemplate[]> {
  const templates: MailTemplate[] = [];
  for (let start = 0; ; start += TEMPLATE_PAGE) {
    const { items } = await api.getPage<MailTemplate>("/templates", { query: { lifecycle: "all", _start: start, _end: start + TEMPLATE_PAGE }, signal });
    templates.push(...items);
    if (items.length < TEMPLATE_PAGE) return templates.sort((a, b) => a.name.localeCompare(b.name, "tr-TR"));
  }
}

// ---------------------------------------------------------------------------
// A send's figures

export const UNKNOWN = "bilinmiyor";
export const UNTRACKED = "izlenmiyor";
/** Nothing to count here: no recipients, or a mail nobody can unsubscribe by. */
export const NONE = "—";

/** What a cell says: the figure, and under it what it is of. */
export type ReportFigure = Readonly<{ value: string; note?: string; unknown?: true }>;

const unknown: ReportFigure = { value: UNKNOWN, unknown: true };
const untracked: ReportFigure = { value: UNTRACKED, unknown: true };

/** How far a send got. `paused`: some still wait until it is resumed. `skipped`: it skipped every recipient on purpose, so there is nothing to rate. `inbox`: no mail went out, but inbox items did. `unsure`: an older backend, which does not say whether anyone still waits. */
export type ReportState = "done" | "going" | "paused" | "cancelled" | "scheduled" | "fire_failed" | "empty" | "skipped" | "inbox" | "unsure";

export function reportState({
  status,
  recipients,
  skipped,
  pending,
  paused_at,
  cancelled_at,
  inbox_written,
}: Pick<SendReport, "status" | "recipients" | "skipped" | "pending" | "paused_at" | "cancelled_at" | "inbox_written">): ReportState {
  if (cancelled_at || status === "cancelled") return "cancelled";
  if (status === "scheduled" || status === "fire_failed") return status;
  if (paused_at && (pending ?? 0) > 0) return "paused";
  if (status === "sending" || (pending ?? 0) > 0) return "going";
  if (pending === undefined) return "unsure";
  if (inbox_written && (recipients === 0 || skipped === recipients)) return "inbox";
  if (recipients === 0) return "empty";
  return skipped === recipients ? "skipped" : "done";
}

/** What the send's badge says when its figures are not final, or when it has none as everyone was skipped; none for the rest. */
export function reportBadge(send: SendReport): SendStatus | "skipped" | "paused" | null {
  const state = reportState(send);
  // In the send list's words: one with a failure is "Sorunlu" while the rest still goes out.
  if (state === "going") return send.status === "failed" ? "failed" : "sending";
  return state === "paused" || state === "skipped" || state === "cancelled" || state === "scheduled" || state === "fire_failed" ? state : null;
}

const PERCENT = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

/** "%95". Only everyone is "%100" and only no one "%0": next to them a decimal says so ("%99,8"). */
function shareText(part: number, whole: number): string {
  const rounded = Math.round((part / whole) * 100);
  if (rounded === 100 && part < whole) return `%${PERCENT.format(Math.floor((part * 1000) / whole) / 10)}`;
  if (rounded === 0 && part > 0) return `%${PERCENT.format(Math.max(1, Math.round((part * 1000) / whole)) / 10)}`;
  return `%${rounded}`;
}

/** The share of a send that is done, else the counts alone: a rate of one still going, or cancelled on the way, would read as a poor result. */
function rated(send: SendReport, part: number, whole: number): ReportFigure {
  const of = `${formatCount(part)} / ${formatCount(whole)}`;
  return reportState(send) === "done" ? { value: shareText(part, whole), note: of } : { value: of };
}

/** The recipients a mail was for: a rate counts no one left out on purpose. */
const meant = ({ recipients, skipped = 0 }: SendReport) => recipients - skipped;

/** Of every recipient but the skipped. */
export function deliveredFigure(send: SendReport): ReportFigure {
  if (meant(send) === 0) return { value: NONE };
  return send.delivered === null ? unknown : rated(send, send.delivered, meant(send));
}

/** Of the recipients whose mail was tracked, as the send's own page counts them. */
export function openedFigure(send: SendReport): ReportFigure {
  if (meant(send) === 0) return { value: NONE };
  if (send.tracking_requested === false) return untracked;
  if (!send.tracking?.tracked_recipients) return unknown;
  return rated(send, send.tracking.unique_likely_human_opens, send.tracking.tracked_recipients);
}

export function clickedFigure(send: SendReport): ReportFigure {
  if (meant(send) === 0) return { value: NONE };
  if (send.tracking_requested === false) return untracked;
  if (!send.tracking?.tracked_recipients || send.tracking.unique_clickers === null) return unknown;
  return rated(send, send.tracking.unique_clickers, send.tracking.tracked_recipients);
}

export function unsubscribedFigure(send: SendReport): ReportFigure {
  if (send.unsubscribed !== null) return { value: formatCount(send.unsubscribed) };
  return meant(send) === 0 || send.purpose === "islem" ? { value: NONE } : unknown;
}

/** With the bounces unknown, the ones refused while sending are still known: at least that many. */
export function undeliveredFigure(send: SendReport): ReportFigure {
  if (meant(send) === 0) return { value: NONE };
  if (send.undelivered !== null) return { value: formatCount(send.undelivered) };
  return send.refused ? { value: `en az ${formatCount(send.refused)}` } : unknown;
}

// ---------------------------------------------------------------------------
// The summary: the same figures over the sends

export type ReportTotal = Readonly<{
  key: "delivered" | "opened" | "clicked" | "unsubscribed";
  label: string;
  value: string;
  note?: string;
  /** Its share send by send, oldest first, in percent; none while some of them are not known. */
  trend?: readonly number[];
}>;

type Part = Readonly<{ part: number; whole: number }>;

/** The figure's parts over the sends that have one, newest first; how many have it unknown, and how many none because they are not tracked. */
function gather(sends: readonly SendReport[], read: (send: SendReport) => Part | null, ofTracking = false): { parts: Part[]; missing: number; off: number } {
  const asked = ofTracking ? sends.filter((send) => send.tracking_requested !== false) : sends;
  const parts = asked.map(read).filter((part): part is Part => part !== null && part.whole > 0);
  return { parts, missing: asked.length - parts.length, off: sends.length - asked.length };
}

/** The most sends a small line can draw apart. */
const TREND_SENDS = 24;

function total(key: ReportTotal["key"], label: string, { parts, missing, off }: ReturnType<typeof gather>): ReportTotal {
  const part = parts.reduce((sum, one) => sum + one.part, 0);
  const whole = parts.reduce((sum, one) => sum + one.whole, 0);
  // Some of the sends are not in the figure: that is what the reader must know about it.
  const without = missing > 0 && off > 0 ? `${formatCount(missing)} ${UNKNOWN}, ${formatCount(off)} ${UNTRACKED}` : null;
  if (parts.length === 0) {
    if (missing + off === 0) return { key, label, value: NONE };
    return { key, label, value: missing > 0 ? UNKNOWN : UNTRACKED, note: without ?? `${formatCount(missing + off)} gönderim` };
  }
  const left = without ?? (missing > 0 ? `${formatCount(missing)} gönderimde ${UNKNOWN}` : off > 0 ? `${formatCount(off)} gönderim ${UNTRACKED}` : null);
  if (key === "unsubscribed") return { key, label, value: formatCount(part), note: left ?? `${formatCount(whole)} kişi` };
  return {
    key,
    label,
    value: shareText(part, whole),
    note: left ?? `${formatCount(part)} / ${formatCount(whole)}`,
    // Delivery moves by a point or two: a line fitted to its own range would make a cliff of that.
    trend: left || key === "delivered" ? undefined : parts.slice(0, TREND_SENDS).reverse().map((one) => (one.part / one.whole) * 100),
  };
}

const inSummary = (send: SendReport) => reportState(send) === "done";

const LEFT_OUT: ReadonlyArray<Readonly<{ state: ReportState; label: string }>> = [
  { state: "going", label: "süren" },
  { state: "paused", label: "duraklatılan" },
  { state: "cancelled", label: "iptal edilen" },
  { state: "scheduled", label: "zamanlanmış" },
  { state: "fire_failed", label: "gönderilemeyen" },
  { state: "empty", label: "alıcısız" },
  { state: "skipped", label: "gönderilmeyen" },
  { state: "inbox", label: "yalnız kutuya giden" },
];

/** How many sends the summary adds up, and how many it leaves out for what; `total` is the filter's. Null when an older backend does not say which are done. */
export function summaryScope(reports: readonly SendReport[], total: number | null): string | null {
  const states = reports.map(reportState);
  if (states.includes("unsure")) return null;
  const counted = states.filter((state) => state === "done").length;
  const out = LEFT_OUT.map(({ state, label }) => ({ label, count: states.filter((one) => one === state).length })).filter(({ count }) => count > 0);
  const partial = (total ?? 0) > reports.length;
  let scope = `${formatCount(counted)} gönderimin özeti`;
  if (counted === 0) scope = "Özetlenecek gönderim yok";
  else if (partial) scope = out.length > 0 ? `Son ${formatCount(reports.length)} gönderimden ${formatCount(counted)} tanesinin özeti` : `Son ${formatCount(reports.length)} gönderimin özeti`;
  return out.length > 0 ? `${scope}; ${out.map(({ label, count }) => `${formatCount(count)} ${label}`).join(", ")} gönderim katılmadı` : scope;
}

/**
 * The finished sends' figures added up, so a send to 500 weighs more than one
 * to 5. A send whose figure is not known is in neither side of the rate, and
 * the note says how many there are. None of them done: no figures.
 */
export function reportTotals(reports: readonly SendReport[]): ReportTotal[] {
  const sends = reports.filter(inSummary);
  if (sends.length === 0) return [];
  return [
    total("delivered", "Teslim", gather(sends, (send) => (send.delivered === null ? null : { part: send.delivered, whole: meant(send) }))),
    total("opened", "Açılma", gather(sends, ({ tracking }) => tracking && { part: tracking.unique_likely_human_opens, whole: tracking.tracked_recipients }, true)),
    total(
      "clicked",
      "Tıklama",
      gather(sends, ({ tracking }) => (tracking && tracking.unique_clickers !== null ? { part: tracking.unique_clickers, whole: tracking.tracked_recipients } : null), true),
    ),
    total(
      "unsubscribed",
      "Çıkış",
      gather(
        sends.filter((send) => send.unsubscribed !== null || send.purpose !== "islem"),
        (send) => (send.unsubscribed === null ? null : { part: send.unsubscribed, whole: meant(send) }),
      ),
    ),
  ];
}
