/**
 * Who downloaded a CSV file (skynotify-backend `GET /csv_downloads`): every
 * download of a send's recipients, the send list or the blocked addresses,
 * newest first, paged with `X-Total-Count`. It holds nobody's name or address
 * but the downloader's: of a search text or a sender only that one was given.
 *
 * Only `skynotify:audit:read` reads it, as it alone reads who opened a
 * sensitive send's content. The roles that download the files do not.
 */
import type { ApiClient, ApiPage } from "./api/client";
import { hasRole, ROLE } from "./access";
import { CLUB_TIME_ZONE } from "./format";
import { pageRange } from "./list-view";
import { dayLabel, SEND_STATUS_LABEL, type SendStatus } from "./sends";
import { REASON_FILTERS } from "./suppressions";

export const CSV_DOWNLOADS_PAGE_SIZE = 20;

export type CsvDownloadRecord = Readonly<{
  id: number;
  /** As the downloader's token named them; Account erasure replaces both. */
  actor: Readonly<{ sub: string | null; name: string | null }>;
  kind: "recipients" | "sends" | "suppressions";
  /** The send, for `recipients`. */
  task_id: string | null;
  row_count: number;
  /** Only the filters given; `q` and `sent_by` say that one was given, never what. */
  filters: Readonly<{
    status?: string;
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
export function readsCsvDownloads(roles: readonly string[]): boolean {
  return hasRole(roles, ROLE.auditRead);
}

export function fetchCsvDownloads(api: ApiClient, page: number, signal?: AbortSignal): Promise<ApiPage<CsvDownloadRecord>> {
  return api.getPage<CsvDownloadRecord>("/csv_downloads", { query: pageRange(page, CSV_DOWNLOADS_PAGE_SIZE), signal });
}

/**
 * Whether the section shows: once the API answered, so nothing appears and
 * goes on a backend without the route (404) or for a role taken away since
 * the token (403). It stays while another page of it loads (`paged`).
 */
export function showsCsvDownloads(
  answer: Readonly<{ status: "loading" } | { status: "error"; code: number } | { status: "success" }>,
  paged: boolean,
): boolean {
  if (answer.status === "loading") return paged;
  return answer.status === "success" || (answer.code !== 403 && answer.code !== 404);
}

/** The file, as the page it was downloaded from names it. */
export const CSV_FILE_LABEL: Readonly<Record<CsvDownloadRecord["kind"], string>> = {
  recipients: "Gönderimin alıcıları",
  sends: "Gönderimler",
  suppressions: "Engellenen adresler",
};

const SEND_KIND_LABEL: Readonly<Record<string, string>> = { bulk: "Toplu", single: "Tek kişiye", system: "Otomatik" };

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: CLUB_TIME_ZONE });

/** The club's calendar day of an instant; `end` is the instant after the day's last. */
function dayOf(instant: string, end = false): string {
  const time = Date.parse(instant);
  return Number.isNaN(time) ? "" : dayLabel(DAY.format(time - (end ? 1 : 0)));
}

function daysText(from: string, to: string): string {
  if (from && to) return from === to ? from : `${from} – ${to}`;
  if (from) return `${from} sonrası`;
  return to ? `${to} öncesi` : "";
}

/** What narrowed the file: "Sorunlu · 1 Kas – 30 Kas · arama"; empty for a whole list. */
export function csvFiltersText({ filters }: Pick<CsvDownloadRecord, "filters">): string {
  return [
    filters.kind?.map((kind) => SEND_KIND_LABEL[kind] ?? kind).join(", "),
    filters.status && (SEND_STATUS_LABEL[filters.status as SendStatus] ?? filters.status),
    filters.reason && (REASON_FILTERS.find((option) => option.value === filters.reason)?.label ?? filters.reason),
    daysText(filters.from ? dayOf(filters.from) : "", filters.before ? dayOf(filters.before, true) : ""),
    filters.template_id && "tek şablon",
    filters.list_id && "tek liste",
    filters.sent_by && "tek gönderen",
    filters.q && "arama",
  ]
    .filter(Boolean)
    .join(" · ");
}
