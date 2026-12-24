/**
 * Raporlar: the sends side by side, each with what came of it
 * (skynotify-backend `GET /mail_tasks/report`, for one who reads the sends).
 *
 * Counts only, no person. A count SkyNotify does not know is null, never 0:
 * it is shown as "bilinmiyor" and no rate is worked out from it. Its opens and
 * clicks are null alike for a send that was not tracked and one whose counts
 * are gone, so nothing here says which.
 */
import type { ApiClient, ApiPage } from "./api/client";
import type { CsvSource } from "./csv-download";
import { pageRange, readOption, readPage, viewHref } from "./list-view";
import { formatCount, readCalendarDays, SEND_PAGE_SIZE, type SendAudience, type SendSort, type SendStatus } from "./sends";
import type { MailTemplate } from "./templates";
import { shareOf } from "./tracking-report";

export type SendReport = Readonly<{
  id: string;
  created_at: string;
  kind: "bulk" | "single" | "system";
  status: SendStatus;
  /** `duyuru` has an unsubscribe link, `islem` has none; null for a send from before purposes. */
  purpose: "islem" | "duyuru" | null;
  template_id: string | null;
  template_name: string | null;
  template_key: string | null;
  audience: SendAudience;
  /** Every recipient, the skipped ones included. */
  recipients: number;
  sent: number;
  delivered: number | null;
  /** Hard bounces, the ones refused while sending included. */
  undelivered: number | null;
  /** Refused for good while sending; known also when `undelivered` is not. */
  refused: number | null;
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

const NEWEST_FIRST: SendSort = { field: "created_at", direction: "desc" };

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
    sort: [view.sort.field, NEWEST_FIRST.field],
    order: [view.sort.direction, NEWEST_FIRST.direction],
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
/** Nothing to count here: no recipients, or a mail nobody can unsubscribe by. */
export const NONE = "—";

/** What a cell says: the figure, and under it what it is of. */
export type ReportFigure = Readonly<{ value: string; note?: string; unknown?: true }>;

const unknown: ReportFigure = { value: UNKNOWN, unknown: true };

/** Its mails have all gone out: a rate of one still going, or cancelled halfway, would read as a poor result. */
function finished({ status }: Pick<SendReport, "status">): boolean {
  return status === "sent" || status === "failed";
}

function rated(send: SendReport, part: number, whole: number): ReportFigure {
  const of = `${formatCount(part)} / ${formatCount(whole)}`;
  const share = finished(send) ? shareOf(part, whole) : null;
  return share ? { value: share, note: of } : { value: of };
}

/** Of every recipient, as Gönderimler counts them. */
export function deliveredFigure(send: SendReport): ReportFigure {
  if (send.recipients === 0) return { value: NONE };
  return send.delivered === null ? unknown : rated(send, send.delivered, send.recipients);
}

/** Of the recipients whose mail was tracked, as the send's own page counts them. */
export function openedFigure(send: SendReport): ReportFigure {
  if (send.recipients === 0) return { value: NONE };
  if (!send.tracking?.tracked_recipients) return unknown;
  return rated(send, send.tracking.unique_likely_human_opens, send.tracking.tracked_recipients);
}

export function clickedFigure(send: SendReport): ReportFigure {
  if (send.recipients === 0) return { value: NONE };
  if (!send.tracking?.tracked_recipients || send.tracking.unique_clickers === null) return unknown;
  return rated(send, send.tracking.unique_clickers, send.tracking.tracked_recipients);
}

export function unsubscribedFigure(send: SendReport): ReportFigure {
  if (send.unsubscribed !== null) return { value: formatCount(send.unsubscribed) };
  return send.recipients === 0 || send.purpose === "islem" ? { value: NONE } : unknown;
}

/** With the bounces unknown, the ones refused while sending are still known: at least that many. */
export function undeliveredFigure(send: SendReport): ReportFigure {
  if (send.recipients === 0) return { value: NONE };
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

/** The figure's parts over the sends that have one, newest first, and how many have it unknown. */
function gather(sends: readonly SendReport[], read: (send: SendReport) => Part | null): { parts: Part[]; missing: number } {
  const parts = sends.map(read).filter((part): part is Part => part !== null && part.whole > 0);
  return { parts, missing: sends.length - parts.length };
}

/** The most sends a small line can draw apart. */
const TREND_SENDS = 24;

function total(key: ReportTotal["key"], label: string, { parts, missing }: ReturnType<typeof gather>): ReportTotal {
  const part = parts.reduce((sum, one) => sum + one.part, 0);
  const whole = parts.reduce((sum, one) => sum + one.whole, 0);
  // Some of the sends are not in the figure: that is what the reader must know about it.
  if (parts.length === 0) return missing > 0 ? { key, label, value: UNKNOWN, note: `${formatCount(missing)} gönderim` } : { key, label, value: NONE };
  const left = missing > 0 ? `${formatCount(missing)} gönderimde ${UNKNOWN}` : null;
  if (key === "unsubscribed") return { key, label, value: formatCount(part), note: left ?? `${formatCount(whole)} kişi` };
  return {
    key,
    label,
    value: shareOf(part, whole) ?? NONE,
    note: left ?? `${formatCount(part)} / ${formatCount(whole)}`,
    // Delivery moves by a point or two: a line fitted to its own range would make a cliff of that.
    trend: left || key === "delivered" ? undefined : parts.slice(0, TREND_SENDS).reverse().map((one) => (one.part / one.whole) * 100),
  };
}

/**
 * The finished sends' figures added up, so a send to 500 weighs more than one
 * to 5. A send whose figure is not known is in neither side of the rate, and
 * the note says how many there are.
 */
export function reportTotals(reports: readonly SendReport[]): ReportTotal[] {
  const sends = reports.filter((send) => finished(send) && send.recipients > 0);
  return [
    total("delivered", "Teslim", gather(sends, (send) => (send.delivered === null ? null : { part: send.delivered, whole: send.recipients }))),
    total("opened", "Açılma", gather(sends, ({ tracking }) => tracking && { part: tracking.unique_likely_human_opens, whole: tracking.tracked_recipients })),
    total(
      "clicked",
      "Tıklama",
      gather(sends, ({ tracking }) => (tracking && tracking.unique_clickers !== null ? { part: tracking.unique_clickers, whole: tracking.tracked_recipients } : null)),
    ),
    total(
      "unsubscribed",
      "Çıkış",
      gather(
        sends.filter((send) => send.unsubscribed !== null || send.purpose !== "islem"),
        (send) => (send.unsubscribed === null ? null : { part: send.unsubscribed, whole: send.recipients }),
      ),
    ),
  ];
}
