/**
 * Who downloaded a CSV file (skynotify-backend `GET /csv_downloads`): every
 * download of a send's recipients, the send list or the blocked addresses,
 * newest first, paged with `X-Total-Count`. It holds nobody's name or address
 * but the downloader's: of a search text or a sender only that one was given.
 *
 * Only `csv_download.read` reads it (DK alone). The permissions that download
 * the files do not give it.
 */
import type { ApiClient, ApiPage } from "./api/client";
import type { Can } from "./access";
import { AUDIT_PAGE_SIZE, type RecordActor } from "./audit-records";
import { CLUB_TIME_ZONE } from "./format";
import { pageRange } from "./list-view";
import { dayLabel, MANUAL_KINDS, SEND_FILTER_LABEL } from "./sends";
import { REASON_FILTERS } from "./suppressions";

export type CsvDownloadRecord = Readonly<{
  id: number;
  actor: RecordActor;
  kind: "recipients" | "sends" | "suppressions";
  /** The send, for `recipients`. */
  task_id: string | null;
  row_count: number;
  /** Only the filters given; `q` and `sent_by` say that one was given, never what. */
  filters: Readonly<{
    status?: string;
    /** `recipients`: by their opens and clicks. */
    filter?: string;
    from?: string;
    /** The first instant after the last day asked for. */
    before?: string;
    kind?: readonly string[];
    template_id?: string;
    list_id?: string;
    reason?: string;
    q?: boolean;
    sent_by?: boolean;
  }>;
  created_at: string;
}>;

/** Whether the viewer reads who downloaded a CSV file. */
export function readsCsvDownloads(can: Can): boolean {
  return can["csv_download.read"];
}

export function fetchCsvDownloads(api: ApiClient, page: number, signal?: AbortSignal): Promise<ApiPage<CsvDownloadRecord>> {
  return api.getPage<CsvDownloadRecord>("/csv_downloads", { query: pageRange(page, AUDIT_PAGE_SIZE), signal });
}

/** The file, as the page it was downloaded from names it. */
export const CSV_FILE_LABEL: Readonly<Record<CsvDownloadRecord["kind"], string>> = {
  recipients: "Gönderimin alıcıları",
  sends: "Gönderimler",
  suppressions: "Engellenen adresler",
};

const SEND_KIND_LABEL: Readonly<Record<string, string>> = { bulk: "Toplu", single: "Tek kişiye", system: "Otomatik" };

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: CLUB_TIME_ZONE });

/** The send list asks for its first tab's kinds on every download: they are that tab, not a filter of it. */
function kindsText(kinds: readonly string[]): string {
  if ([...kinds].sort().join(",") === MANUAL_KINDS) return "Elle gönderilenler";
  return kinds.map((kind) => SEND_KIND_LABEL[kind] ?? kind).join(", ");
}

/** The club's calendar day of an instant (`YYYY-MM-DD`), or empty when there is no valid time. */
function clubDay(instant: number): string {
  return Number.isNaN(instant) ? "" : DAY.format(instant);
}

/** "1 Kas", with its year when the file was downloaded in another one. */
function dayText(day: string, downloadedAt: string): string {
  if (!day) return "";
  const year = day.slice(0, 4);
  return clubDay(Date.parse(downloadedAt)).startsWith(year) ? dayLabel(day) : `${dayLabel(day)} ${year}`;
}

/** Both days are in the file. */
function daysText(from: string, to: string): string {
  if (from && to) return from === to ? from : `${from} – ${to}`;
  if (from) return `${from} ve sonrası`;
  return to ? `${to} ve öncesi` : "";
}

/** The filters of a send's page, by the API's words for them. */
const RECIPIENT_FILTER_LABEL: Readonly<Record<string, string>> = {
  not_reached: "Ulaşmayan",
  // An older send's page asked for every failed row under the same filter.
  failed: "Ulaşmayan",
  skipped: "Gönderilmeyen",
  pending: "Sırada",
  processing: "Gönderiliyor",
  // The mail that came back went out too.
  sent: "Gönderilen",
  opened: "Açılma görüldü",
  not_opened: "Açmayan",
  automated_only: "Yalnız otomatik",
  clicked: "Tıklayan",
};

function statusText(kind: CsvDownloadRecord["kind"], status: string): string {
  const labels: Readonly<Record<string, string>> = kind === "recipients" ? RECIPIENT_FILTER_LABEL : SEND_FILTER_LABEL;
  return labels[status] ?? status;
}

/** What narrowed the file: "Toplu · Sorunlu · 1 Kas – 30 Kas · arama"; empty for a whole list. */
export function csvFiltersText({ kind, filters, created_at }: Pick<CsvDownloadRecord, "kind" | "filters" | "created_at">): string {
  return [
    filters.kind && kindsText(filters.kind),
    filters.status && statusText(kind, filters.status),
    filters.filter && (RECIPIENT_FILTER_LABEL[filters.filter] ?? filters.filter),
    filters.reason && (REASON_FILTERS.find((option) => option.value === filters.reason)?.label ?? filters.reason),
    daysText(
      dayText(clubDay(Date.parse(filters.from ?? "")), created_at),
      // The last day ends a moment before `before`.
      dayText(clubDay(Date.parse(filters.before ?? "") - 1), created_at),
    ),
    filters.template_id && "tek şablon",
    filters.list_id && "tek liste",
    filters.sent_by && "tek gönderen",
    filters.q && "arama",
  ]
    .filter(Boolean)
    .join(" · ");
}
