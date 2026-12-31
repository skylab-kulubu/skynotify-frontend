/**
 * The rules of a send's page that are not drawing: which filters the
 * recipients have, whether the table has a Neden or a Tıkladı column, what a
 * Tıkladı cell says, and which part of the page an old tab address asks for.
 */
import type { CsvSource } from "@/lib/csv-download";
import { linkNames, mailButtons, type LinkFacts } from "@/components/common/links";
import {
  formatCount,
  queueStatus,
  readRecipientView,
  recipientsCsv,
  recipientShownStatus,
  recipientStatus,
  RECIPIENT_SHOWN_LABEL,
  returnedCount,
  sendHref,
  type RecipientRow,
  type RecipientFilter,
  type Send,
  type SendRecipientCounts,
  type SendTab,
} from "@/lib/sends";

/** A tracked send's filters by its opens and clicks (ticket 05), beside the queue's. */
export type TrackingDetailFilter = "opened" | "clicked" | "automated_only";
export type DetailFilter = RecipientFilter | TrackingDetailFilter;
export type DetailView = Readonly<{ status: DetailFilter; page: number }>;

const TRACKING_DETAIL_FILTERS: readonly TrackingDetailFilter[] = ["opened", "clicked", "automated_only"];

/** Whether a filter needs the tracking rows: Açan, Açmayan, Tıklayan, Yalnız otomatik. */
export function tracksOpens(filter: DetailFilter): filter is TrackingDetailFilter | "not_opened" {
  return filter === "not_opened" || (TRACKING_DETAIL_FILTERS as readonly string[]).includes(filter);
}

/** The recipients an address asks for: a queue status, an open or click filter, and a page. */
export function readDetailView(params: URLSearchParams): DetailView {
  const raw = params.get("status")?.trim().toLowerCase() ?? "";
  const view = readRecipientView(params);
  const tracking = TRACKING_DETAIL_FILTERS.find((filter) => filter === raw);
  return tracking ? { status: tracking, page: view.page } : view;
}

/** The send's address with a filter and a page: the queue's through sendHref, an open or click filter beside it. */
export function detailHref(id: string, view: Partial<DetailView>): string {
  if (!view.status || !(TRACKING_DETAIL_FILTERS as readonly string[]).includes(view.status)) {
    return sendHref(id, view as Partial<{ status: RecipientFilter; page: number }>);
  }
  const params = new URLSearchParams({ status: view.status });
  if (view.page && view.page > 1) params.set("page", String(view.page));
  return `${sendHref(id)}?${params.toString()}`;
}

const FILE_LABEL: Readonly<Record<DetailFilter, string>> = {
  all: "Bütün alıcıları indir",
  failed: "Ulaşmayanları indir",
  skipped: "Gönderilmeyenleri indir",
  pending: "Sıradakileri indir",
  processing: "Gönderilmekte olanları indir",
  sent: "Gönderilenleri indir",
  opened: "Açılması görülenleri indir",
  not_opened: "Açmayanları indir",
  automated_only: "Yalnız otomatik açılanları indir",
  clicked: "Tıklayanları indir",
};

/** The recipients a filter shows, as a CSV file, and its button's name. */
export function recipientsFile(send: Pick<Send, "id" | "recipient_counts">, filter: DetailFilter): Readonly<{ source: CsvSource; label: string }> {
  const query = filter === "all" ? undefined : tracksOpens(filter) ? { filter } : { status: queueStatus(filter, send.recipient_counts) };
  return { source: recipientsCsv(send.id, query), label: FILE_LABEL[filter] };
}

export type FilterOption = Readonly<{ value: DetailFilter; label: string; count?: number }>;

/** How many of a joined list Ulaşmayan and each open filter keep; null for a send whose opens are not at hand. */
export type OpenCounts = Readonly<{ notReached: number; opened: number; notOpened: number; automatedOnly: number; clicked: number }>;

/**
 * Tümü, Ulaşmayan, Gönderilmeyen (a send that skipped some), Sırada (until it is done); for a tracked send whose people the viewer reads,
 * Açılma görüldü, Açmayan, Yalnız otomatik and — only for a mail with buttons the
 * backend names — Tıklayan. A joined list counts them (`opens`); a list too
 * big to join asks the API for each (`byServer`), uncounted. An older link's
 * Gönderiliyor or Gönderilen still filters, so it is offered while asked for.
 * Ulaşmayan counts the returned mail only where the list shows it too: a
 * joined list, or a backend that counts the skipped and so filters by who was
 * not reached. An older one's queue filter cannot find a mail that went out.
 */
export function detailFilters(
  counts: SendRecipientCounts,
  current: DetailFilter,
  { skipped = 0, opens = null, byServer = false, buttons = false }: { skipped?: number; opens?: OpenCounts | null; byServer?: boolean; buttons?: boolean } = {},
): FilterOption[] {
  const total = counts.pending + counts.processing + counts.sent + counts.failed;
  const returned = counts.skipped === undefined ? 0 : (returnedCount(counts) ?? 0);
  const filters: FilterOption[] = [
    { value: "all", label: "Tümü", count: total },
    { value: "failed", label: "Ulaşmayan", count: opens ? opens.notReached : counts.failed - skipped + returned },
    ...(skipped > 0 || current === "skipped" ? [{ value: "skipped", label: "Gönderilmeyen", count: skipped } as const] : []),
    ...(counts.pending + counts.processing > 0 || current === "pending" ? [{ value: "pending", label: RECIPIENT_SHOWN_LABEL.pending, count: counts.pending } as const] : []),
  ];
  if (opens || byServer) {
    const count = (value: number) => (opens ? { count: value } : {});
    // "opened" is any open seen, automatic ones too (the API's filter): not the right column's Açan, the likely real ones.
    filters.push({ value: "opened", label: "Açılma görüldü", ...count(opens?.opened ?? 0) });
    filters.push({ value: "not_opened", label: "Açmayan", ...count(opens?.notOpened ?? 0) });
    filters.push({ value: "automated_only", label: "Yalnız otomatik", ...count(opens?.automatedOnly ?? 0) });
    if (buttons) filters.push({ value: "clicked", label: "Tıklayan", ...count(opens?.clicked ?? 0) });
  }
  if (current === "processing" || current === "sent") {
    // "sent" keeps the mail that came back too, so it is not Ulaştı.
    filters.push({ value: current, label: current === "sent" ? "Gönderilen" : RECIPIENT_SHOWN_LABEL.processing, count: counts[current] });
  }
  return filters;
}

/** Whether the list has a Neden column: a send with failures, mail that came back, or one retried by hand. */
export function showsReasons(send: Pick<Send, "failures" | "recipient_counts" | "retry_rounds">): boolean {
  return send.failures !== undefined && (send.recipient_counts.failed > 0 || Boolean(returnedCount(send.recipient_counts)) || (send.retry_rounds ?? 0) > 0);
}

export type ClickedLink = Readonly<{ link_id: number }>;

/**
 * The mail's own buttons (B-2's `content` rows) and each one's name, from
 * the send's whole link list. None for a mail without buttons, a send before
 * B-2, a backend without it: then the table has no Tıkladı column at all.
 */
export function mailButtonNames<T extends LinkFacts>(links: readonly T[] | null | undefined): ReadonlyMap<number, string> {
  const all = [...(links ?? [])];
  const names = linkNames(all);
  const buttons = new Map<number, string>();
  for (const link of mailButtons(all)) {
    const name = names.get(link);
    if (link.id !== undefined && name) buttons.set(link.id, name);
  }
  return buttons;
}

/** "Haberi oku, Etkinlik sayfası": the mail's buttons a recipient pressed, by name, in the mail's order; a dash for none. */
export function clickedButtonsText(clicked: readonly ClickedLink[], buttons: ReadonlyMap<number, string>): string {
  const pressed = new Set(clicked.map((link) => link.link_id));
  const names = [...buttons.entries()].filter(([id]) => pressed.has(id)).map(([, name]) => name);
  return names.length > 0 ? names.join(", ") : "—";
}

/** The page's parts an old tab address scrolls to: `?tab=takip|icerik|gecmis` opens the one page. */
export const SECTION_ID: Readonly<Record<Exclude<SendTab, "recipients">, string>> = {
  tracking: "acilma-ve-tiklama",
  content: "ayrintilar",
  history: "gecmis",
};

/** "12 kişiden 1–12": the footer's line, empty while nothing is shown. */
export function shownRange(total: number | null, page: number, shown: number, pageSize: number): string {
  if (total === null || shown === 0) return "";
  const first = (page - 1) * pageSize + 1;
  return `${formatCount(total)} kişiden ${formatCount(first)}–${formatCount(first + shown - 1)}`;
}

type JoinedTracking = Readonly<{
  tracked: boolean;
  first_open_at: string | null;
  first_likely_human_open_at: string | null;
  automated_only: boolean;
  clicked_links: readonly ClickedLink[];
}>;
type JoinedItem = Readonly<{ row: Pick<RecipientRow, "status" | "undelivered" | "failure_class">; tracking: JoinedTracking | null }>;

const opened = (tracking: JoinedTracking | null) => Boolean(tracking && (tracking.first_open_at || tracking.first_likely_human_open_at));

/** Whether a joined recipient is kept by a filter; Tıklayan counts only the mail's own buttons (`buttons`, by link id). */
export function keptBy(filter: DetailFilter, item: JoinedItem, buttons: ReadonlyMap<number, string>): boolean {
  const { row, tracking } = item;
  switch (filter) {
    case "all":
      return true;
    case "opened":
      return opened(tracking);
    case "not_opened":
      return Boolean(tracking?.tracked) && !opened(tracking);
    case "automated_only":
      // As the API counts it: every event automatic, an open or a scanner's click (false with no event at all).
      return Boolean(tracking?.automated_only);
    case "clicked":
      return Boolean(tracking?.clicked_links.some((link) => buttons.has(link.link_id)));
    case "sent":
      // An older link's: whose mail went out, one that came back too, as the API filters it for a bigger send and for the file.
      return recipientStatus(row.status) === "sent";
    default:
      return recipientShownStatus(row) === filter;
  }
}

/** How many of a joined list Ulaşmayan and each open filter keep. */
export function openCounts(items: readonly JoinedItem[], buttons: ReadonlyMap<number, string>): OpenCounts {
  const count = (filter: DetailFilter) => items.filter((item) => keptBy(filter, item, buttons)).length;
  return { notReached: count("failed"), opened: count("opened"), notOpened: count("not_opened"), automatedOnly: count("automated_only"), clicked: count("clicked") };
}
