/**
 * Sends — mail tasks — as the home screen, the send list and a send show
 * them: the shapes skynotify-backend answers with, the addresses the screens
 * keep their view in, and the wording the panel puts on them.
 *
 * A send has no status of its own. The API derives one from its recipients'
 * queue rows (`mail_task_status`, skynotify-backend PR #21): `failed` when any
 * recipient failed (or none was queued a minute after the send), `sending`
 * while any is pending or processing, `sent` otherwise. The summary and the
 * `?status=` filter use that one definition, so the failed tile on the home
 * screen always equals the failed list's total. The list, a send and the
 * summary's recent sends are the same object, audience included, so a
 * Keycloak group carries the same name on every screen.
 *
 * A scheduled send (send-schedule.ts) has three more: `scheduled` until it
 * goes, `fire_failed` when it could not, `cancelled` when it was cancelled
 * before its time. One cancelled later has its recipients' status.
 */
import type { ApiClient, ApiPage } from "./api/client";
import { ApiError } from "./api/errors";
import type { CsvSource } from "./csv-download";
import { formatClubTime } from "./format";
import { pageRange } from "./list-view";
import { newsAudienceName } from "./news-audience";
import type { NewsSource } from "./news-source";
import { mailRecipientLabel, recipientLabel } from "./people";
import type { InboxCounts, InboxMessage, SendChannels } from "./send-channels";
import type { FailureCounts } from "./send-retry";
import type { SendSchedule } from "./send-schedule";

export const SEND_PAGE_SIZE = 25;
export const RECIPIENT_PAGE_SIZE = 25;

export type SendStatus = "failed" | "sending" | "sent" | "scheduled" | "fire_failed" | "cancelled";
export type RecipientStatus = "pending" | "processing" | "sent" | "failed";

/**
 * Queue rows by status; each row is one mail to one recipient. `cancelled`
 * (skynotify-backend, duyuru-haber 05 G4): pending recipients of a cancelled
 * send, in failed too; absent from a backend before it.
 */
export type RecipientCounts = Readonly<Record<RecipientStatus, number> & { cancelled?: number }>;

/**
 * A send's recipients by status, and what the suppression list did to them
 * (skynotify-backend QueueTotals; missing from an older backend): undelivered
 * are the mail that definitely did not reach, null when SkyNotify does not
 * know them. The relay refused some while sending (`refused`, in failed too;
 * null when not known) and a report said the rest later (in sent):
 * returnedCount. suppressed were never sent (in failed); suppressed_but_sent
 * were account mail sent to a suppressed address anyway, flagged (in their
 * status). opted_out, inactive and ambiguous were never sent either (in
 * failed, not in suppressed). skipped is all of them, the reserved and the
 * cancelled too; a backend that gives it also filters by them (skippedCount,
 * fetchRecipientPage).
 */
export type SendRecipientCounts = RecipientCounts &
  Readonly<Partial<Record<"skipped" | "suppressed" | "suppressed_but_sent" | "opted_out" | "inactive" | "ambiguous", number>>> &
  Readonly<Partial<Record<"undelivered" | "refused", number | null>>>;

/** Who a send went to. Fields that do not apply to the kind are null. */
export type SendAudience = Readonly<{
  /** `people` only on a Mail onayı request to several (mail-approvals/approvals.ts): a send goes to one person or a list. */
  kind: "mailing_list" | "single" | "people" | "form";
  mail_list_id: string | null;
  /** A list's name; a Keycloak group's as Keycloak gave it, or null when it could not. */
  name: string | null;
  source: "internal" | "keycloak" | "forms" | null;
  recipient_full_name: string | null;
  recipient_email: string | null;
  form_source_id?: string;
  form_id?: string;
  recipient_count?: number;
  prepared_at?: string;
}>;

/** One send, as `GET /mail_tasks`, `GET /mail_tasks/:id` and the summary's recent sends all give it. */
export type Send = Readonly<{
  id: string;
  created_at: string;
  sent_by: string;
  template_id: string | null;
  template_name: string | null;
  template_key: string | null;
  mail_list_id: string | null;
  mail_list_name: string | null;
  audience: SendAudience;
  status: SendStatus;
  /** Ekip postası: an approved request to a Leader's Teams, its audience the Team's group; absent from a backend before it, which reads as a send to that group. */
  team_mail?: boolean;
  /** `system`: mail a service or SkyNotify sent (a notification, a ticket, a login code); absent from a backend before it. */
  kind?: "bulk" | "single" | "system";
  /** Its time, if it was scheduled, also after it went; null for a send that went at once, absent from a backend that cannot schedule. */
  schedule?: SendSchedule | null;
  /** The values it goes with, read with sendVariables: null for a sensitive send and once emptied, not an object from some backends. */
  body_variables?: unknown;
  recipient_counts: SendRecipientCounts;
  /** The News record it was made of (news-source.ts); null for any other send, absent from a backend before it. */
  source?: NewsSource | null;
  /**
   * Whether the viewer may open the send's content (skynotify-backend, sent mail
   * content): its recipients' mails as they were sent. Missing from a backend
   * that cannot show content.
   */
  content_access?: ContentAccess;
  /**
   * Whether the send is sensitive (its mail may carry a code or a one-time
   * link): each opening of its content is recorded. Absent from a backend
   * that does not say.
   */
  content_sensitive?: boolean;
  /** When the content is emptied; null unless content_access is available or masked. */
  content_expires_at?: string | null;
  /**
   * Whether the send is tracked (SkyNotify's tracking was on when it was
   * queued). Missing from a backend before tracking.
   */
  tracking?: boolean;
  /** Why it is never tracked, `erase_after_send` (tracking-report.ts neverTrackedText); null for any other send, absent from a backend before it. */
  tracking_skip_reason?: string | null;
  /** While set, its pending recipients wait (send-controls.ts); absent from a backend before task controls. */
  paused_at?: string | null;
  /** `operator`: paused by hand; `failure_rate`: paused itself as its recipients failed past the threshold. */
  paused_reason?: "operator" | "failure_rate" | null;
  /** When the send was cancelled: its pending recipients were skipped. */
  cancelled_at?: string | null;
  /** Its failed recipients by why they failed (skynotify-backend motor 04, send-retry.ts); absent from a backend before it. */
  failures?: FailureCounts;
  /** Its failed recipients whose mail may have gone out (`failures.uncertain`). */
  uncertain?: number;
  /** The recipients "Başarısızları yeniden dene" would put back now, uncertain ones not counted; 0 when a retry would be refused (motor 05). */
  retryable?: number;
  /** The uncertain recipients a retry with them would put back now; 0 when it would be refused (skynotify-backend #166). Absent from a backend before it. */
  retryable_uncertain?: number;
  /** How many times its failures were retried by hand. */
  retry_rounds?: number;
  /** Where it goes: by e-mail, to the in-app inbox, or both; absent from a backend before the channels, which sends mail. */
  channels?: SendChannels;
  /** What its inbox items say; null for none and once its content is emptied. On the send's own page only. */
  inbox?: InboxMessage | null;
  /** The inbox items written, and who got none; null without the inbox and until a scheduled send goes. On the send's own page only. */
  inbox_counts?: InboxCounts | null;
  /** How many inbox items it wrote, on the list too; absent from a backend before the channels. */
  inbox_written?: number;
}>;

/**
 * Whether a send's content can be opened, and if not why (skynotify-backend,
 * sent mail content). Whoever reads sends (skynotify:mails:read) reads every
 * send's content as sent, nothing masked (B8).
 * `available`: as sent; `masked`: a sensitive send an older release masked
 * (every code and one-time link `••••••`), shown as it was kept; `expired`:
 * past the retention period, emptied; `not_kept`: a sensitive send emptied
 * before such content was kept, or one that could not be masked for certain.
 * `pending` and `restricted` (an older backend: masking not done yet, or
 * someone else's send) and `sensitive` (a backend from before masking) are no
 * longer answered; the page reads them as content it cannot open.
 */
export type ContentAccess = "available" | "masked" | "expired" | "not_kept" | "pending" | "sensitive" | "restricted";

/** Whether a send's recipients' mails open: as sent, or as an older release masked them. */
export function contentOpens(access: ContentAccess | "unavailable" | undefined): boolean {
  return access === "available" || access === "masked";
}

/** `GET /mail_tasks/:id/queue/:rowId/content`: one recipient's mail as it was sent. */
export type SentContent = Readonly<{
  id: string;
  task_id: string;
  /** `unavailable`: nothing kept for this recipient (Account erasure emptied it, or it never rendered). */
  access: ContentAccess | "unavailable";
  subject: string | null;
  plain_text: string | null;
  /** Masked by an older release, each masked value in it is `<mark data-skynotify-masked="">••••••</mark>`. */
  html: string | null;
  expires_at: string | null;
  /** Content an older release masked: the send's variables masked (`link`, `code`, `answers[0].url`). */
  masked_variables?: readonly string[] | null;
  /** Content an older release masked: `variables` or `patterns`. */
  masked_by?: "variables" | "patterns" | null;
}>;

/** A lane of the queue: its mail that waits and that is being sent, and for how long the oldest due one has waited (null when none is due). */
export type EngineLane = Readonly<{ pending: number; processing: number; oldest_pending_seconds: number | null }>;

/**
 * What a window of the send budget took, both lanes together, and the bulk
 * lane's own share. A limit of 0 is no limit. At `bulk_limit` the bulk lane
 * waits; the other one never does, so `used` may pass `limit`.
 */
export type EngineBudgetWindow = Readonly<{ used: number; limit: number; bulk_used: number; bulk_limit: number }>;

/**
 * The summary's `engine`: counts and times, never a person, an address or a
 * send. A backend that can schedule but does not tell the engine's state
 * gives `schedules` alone.
 */
export type SendEngineState = Readonly<{
  /** `bulk`: sends to lists and groups, approved ones, News, and announcements to one person. `system`: the mail that goes first, such as sign-in codes, tickets and reminders. */
  lanes?: Readonly<{ bulk: EngineLane; system: EngineLane }>;
  /** The last minute's and the last 24 hours'. */
  budget?: Readonly<{ minute: EngineBudgetWindow; day: EngineBudgetWindow }>;
  paused_sends?: Readonly<{ operator: number; failure_rate: number }>;
  /** Bulk recipients of the last 7 days whose mail may have gone out, and those a retry would put back. */
  uncertain_recipients?: number;
  retryable_recipients?: number;
  /** The scheduled sends that wait; absent from a backend that cannot schedule. */
  schedules?: Readonly<{ waiting: number; next_7_days: number; next_at: string | null }>;
  last_24_hours?: Readonly<{ throttles: number; schedule_failures: number }>;
}>;

/** `GET /mail_tasks/summary`. */
export type SendSummary = Readonly<{
  /** The zone `daily_sent`'s days are in. */
  time_zone: string;
  queue_counts: RecipientCounts;
  /**
   * True while `MAIL_SENDER=paused` holds the sender back, as during a restore
   * from backup (skynotify-backend ticket 28): sends are queued, none goes out.
   * skynotify-backend always gives it; senderPaused reads it missing as false.
   */
  sender_paused?: boolean;
  /** True while `SKYNOTIFY_TRACKING=on`: a send may ask for open and click tracking. Absent from a backend before tracking. */
  tracking_available?: boolean;
  /** True while `SKYNOTIFY_TRACKING_OPERATOR=on` too: every send a person makes is tracked and the form shows no box. Absent from a backend before it. */
  tracking_always?: boolean;
  /** True while `SKYNOTIFY_MAIL_PURPOSE=on`: a send carries its purpose and category (send-form/purpose.ts). Absent from a backend before it. */
  purpose_available?: boolean;
  /** True while `SKYNOTIFY_LIST_CONSENT=on`: a list's guests need their announcement consent unless the send states it is about the list's own event (send-form/purpose.ts). Absent from a backend before it. */
  list_consent_available?: boolean;
  /** Until when sends to lists, groups and News wait because the relay throttled the account (send-controls.ts); null or absent when not held. */
  bulk_held_until?: string | null;
  /** The sender engine as it stands, whatever `kind` narrows the rest to. Absent from a backend before it. */
  engine?: SendEngineState;
  /** The scheduled ones only from a backend that can schedule; skipped only from one that keeps the sends whose every recipient was skipped out of failed. */
  send_counts: Readonly<Record<"failed" | "sending" | "sent", number> & Partial<Record<"scheduled" | "fire_failed" | "cancelled" | "skipped", number>>>;
  /** Oldest first, ending today; `date` is a calendar day in `time_zone` (`YYYY-MM-DD`). */
  daily_sent: ReadonlyArray<Readonly<{ date: string; sent: number }>>;
  recent_sends: readonly Send[];
}>;

/** A row of `GET /mail_tasks/:id/queue`: one recipient of the send. */
export type RecipientRow = Readonly<{
  id: string;
  recipient_full_name: string;
  recipient_email: string;
  /** sqlc's NullMailQueueStatus. */
  status: Readonly<{ mail_queue_status: string; valid: boolean }> | null;
  error: string | null;
  attempts: number;
  next_attempt_at: string | null;
  created_at: string | null;
  /** It definitely did not reach: a report said so after it was sent, or the relay refused the address; missing from an older backend. */
  undelivered?: boolean;
  /** Why it did not reach (undelivered.ts); missing from an older backend. */
  undelivered_reason?: string | null;
  /** Why a failed row failed (send-retry.ts); null on any other row, absent from a backend before motor 04. */
  failure_class?: string | null;
  /** The error a retry by hand cleared (motor 05). */
  last_failure?: string | null;
  /** How many times the row was put back by hand, at most 3. */
  manual_retries?: number;
}>;

// ---------------------------------------------------------------------------
// Statuses

export const SEND_STATUS_LABEL: Readonly<Record<SendStatus, string>> = {
  sending: "Gönderiliyor",
  sent: "Gönderildi",
  failed: "Sorunlu",
  scheduled: "Zamanlandı",
  fire_failed: "Başlatılamadı",
  cancelled: "İptal edildi",
};

/** What a paused send is called: by hand, or by itself as too many of its recipients failed. */
export const pausedLabel = (reason: Send["paused_reason"]): string => (reason === "failure_rate" ? "Otomatik duraklatıldı" : "Duraklatıldı");

export const RECIPIENT_STATUS_LABEL: Readonly<Record<RecipientStatus, string>> = {
  pending: "Bekliyor",
  processing: "İşleniyor",
  sent: "Gönderildi",
  failed: "Başarısız",
};

/** A recipient's status on a send's page: whether the mail reached them. */
export const RECIPIENT_SHOWN_LABEL: Readonly<Record<RecipientShown, string>> = {
  pending: "Sırada",
  processing: "Gönderiliyor",
  sent: "Ulaştı",
  failed: "Ulaşmadı",
  skipped: "Gönderilmedi",
};

const RECIPIENT_STATUSES: readonly RecipientStatus[] = ["pending", "processing", "sent", "failed"];

function asRecipientStatus(value: string | null | undefined): RecipientStatus | null {
  return RECIPIENT_STATUSES.find((status) => status === value) ?? null;
}

/** A recipient's status as the screens show it: `skipped` is a failed row that was not sent on purpose. */
export type RecipientShown = RecipientStatus | "skipped";

/** The failure classes that were never tried, on purpose; the backend's `skipped`. */
const SKIPPED_CLASSES = ["suppressed", "preference", "same_person", "reserved", "cancelled"] as const;

/** The status shown for a queue row: one that came back did not reach them, and one never tried was not sent. */
export function shownStatus({ status, undelivered, skipped }: Readonly<{ status: RecipientStatus; undelivered?: boolean; skipped?: boolean }>): RecipientShown {
  if (undelivered) return "failed";
  return status === "failed" && skipped ? "skipped" : status;
}

/** A queue row's status; a row without one is pending, as the queue's default is. */
export function recipientStatus(raw: RecipientRow["status"]): RecipientStatus {
  return (raw?.valid ? asRecipientStatus(raw.mail_queue_status) : null) ?? "pending";
}

function pageFromSearch(raw: string | null): number {
  const value = raw?.trim() ?? "";
  return /^\d+$/.test(value) && Number(value) >= 1 ? Number(value) : 1;
}

// ---------------------------------------------------------------------------
// The send list: /mail-tasks?kind=system&status=failed&q=bülten&from=2026-11-01&to=2026-11-30&mine=1&sort=open_rate&order=asc&page=2

export const SEND_LIST_PATH = "/mail-tasks";

/** `skipped`: the sends whose every recipient was skipped. Their own status is `failed`, but the API's failed filter leaves them out. */
export type SendFilter = SendStatus | "skipped" | "all";

export const SEND_FILTER_LABEL: Readonly<Record<Exclude<SendFilter, "all">, string>> = {
  ...SEND_STATUS_LABEL,
  skipped: RECIPIENT_SHOWN_LABEL.skipped,
};

/**
 * Which sends the list shows: `manual`, the sends people make (to a list, a
 * group, a Forms source, an approved request, a News send, or one person),
 * and `system`, the mail services and Notify send by themselves (a login
 * code, a ticket, a Forms copy). The list opens on `manual`.
 */
export type SendKindTab = "manual" | "system";

/** Among the sends people make: all, the ones to many (`bulk`), the ones to one person (`single`). */
export type SendManualType = "all" | "bulk" | "single";

/** The orders skynotify-backend's `_sort` takes: when it was made, and the share of tracked recipients who opened it. */
export type SendSortField = "created_at" | "open_rate";
export type SendSort = Readonly<{ field: SendSortField; direction: "asc" | "desc" }>;

/** Newest first, as the list has always opened. */
export const DEFAULT_SEND_SORT: SendSort = { field: "created_at", direction: "desc" };

export type SendListView = Readonly<{
  kind: SendKindTab;
  /** Only on the `manual` tab; `all` on the other. */
  type: SendManualType;
  status: SendFilter;
  q: string;
  /** A calendar day in the club's zone (`YYYY-MM-DD`), or empty: the API reads it so. */
  from: string;
  to: string;
  /** Only the viewer's own sends (`sent_by` their subject). */
  mine: boolean;
  sort: SendSort;
  page: number;
}>;

/** The sends people make, as skynotify-backend's `kind` (mail_task_kind()) names them: the list's first tab and the home screen. */
export const MANUAL_KINDS = "bulk,single";

/** skynotify-backend's `kind` values behind each tab and type. */
function kindQuery(view: Pick<SendListView, "kind" | "type">): string {
  if (view.kind === "system") return "system";
  return view.type === "all" ? MANUAL_KINDS : view.type;
}

export const KIND_TABS: ReadonlyArray<Readonly<{ value: SendKindTab; label: string }>> = [
  { value: "manual", label: "Elle gönderilenler" },
  { value: "system", label: "Otomatik postalar" },
];

export const MANUAL_TYPES: ReadonlyArray<Readonly<{ value: SendManualType; label: string }>> = [
  { value: "all", label: "Her tür" },
  { value: "bulk", label: "Toplu" },
  { value: "single", label: "Tek kişiye" },
];

export const SEND_SORTS: ReadonlyArray<Readonly<{ value: string; label: string; sort: SendSort }>> = [
  { value: "created_at:desc", label: "Yeni önce", sort: DEFAULT_SEND_SORT },
  { value: "created_at:asc", label: "Eski önce", sort: { field: "created_at", direction: "asc" } },
  { value: "open_rate:desc", label: "Açılma oranı yüksek", sort: { field: "open_rate", direction: "desc" } },
  { value: "open_rate:asc", label: "Açılma oranı düşük", sort: { field: "open_rate", direction: "asc" } },
];

export function sortValue(sort: SendSort): string {
  return `${sort.field}:${sort.direction}`;
}

/** Whether SkyNotify can schedule a send: its summary counts the ones that wait. */
export function canSchedule(summary: Pick<SendSummary, "engine">): boolean {
  return summary.engine?.schedules !== undefined;
}

/**
 * Tümü · Gönderiliyor · Sorunlu, and Zamanlandı where SkyNotify can schedule
 * (an older one refuses the status); Gönderildi, Başlatılamadı, Gönderilmedi
 * and İptal edildi only for a link that asks for them, and Başlatılamadı and
 * Gönderilmedi while there is one.
 */
export function statusFilters(
  current: SendFilter,
  { schedules = false, fireFailed = false, skipped = false }: { schedules?: boolean; fireFailed?: boolean; skipped?: boolean } = {},
): Array<{ value: SendFilter; label: string }> {
  const filters: Array<{ value: SendFilter; label: string }> = [
    { value: "all", label: "Tümü" },
    { value: "sending", label: SEND_STATUS_LABEL.sending },
    { value: "failed", label: SEND_STATUS_LABEL.failed },
  ];
  if (current === "sent") filters.splice(2, 0, { value: "sent", label: SEND_STATUS_LABEL.sent });
  if (schedules || current === "scheduled") filters.splice(1, 0, { value: "scheduled", label: SEND_STATUS_LABEL.scheduled });
  if (fireFailed || current === "fire_failed") filters.push({ value: "fire_failed", label: SEND_STATUS_LABEL.fire_failed });
  if (skipped || current === "skipped") filters.push({ value: "skipped", label: SEND_FILTER_LABEL.skipped });
  if (current === "cancelled") filters.push({ value: "cancelled", label: SEND_STATUS_LABEL.cancelled });
  return filters;
}

const SEND_FILTERS = Object.keys(SEND_FILTER_LABEL) as Array<Exclude<SendFilter, "all">>;

function asSendFilter(raw: string | null): SendFilter {
  const value = raw?.trim().toLowerCase();
  return SEND_FILTERS.find((status) => status === value) ?? "all";
}

/** The longest search the API takes, in characters (skynotify-backend maxSearch). */
export const MAX_SEND_SEARCH = 200;

function searchFromParams(raw: string | null): string {
  return Array.from(raw?.trim() ?? "").slice(0, MAX_SEND_SEARCH).join("");
}

/** A calendar day as the address and the API write it; anything else is no day. */
function dayFromParams(raw: string | null): string {
  const value = raw?.trim() ?? "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "";
  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return day.getUTCMonth() === Number(match[2]) - 1 && day.getUTCDate() === Number(match[3]) ? value : "";
}

function sortFromParams(params: URLSearchParams): SendSort {
  const field = params.get("sort")?.trim().toLowerCase() === "open_rate" ? "open_rate" : "created_at";
  const direction = params.get("order")?.trim().toLowerCase() === "asc" ? "asc" : "desc";
  return { field, direction };
}

/** The address's `from` and `to`; a range typed backwards reads the right way round. */
export function readCalendarDays(params: URLSearchParams): { from: string; to: string } {
  const from = dayFromParams(params.get("from"));
  const to = dayFromParams(params.get("to"));
  return from && to && from > to ? { from: to, to: from } : { from, to };
}

/** The view an address asks for; a status, kind, day or order the API would refuse means the default. */
export function readSendListView(params: URLSearchParams): SendListView {
  const kind = params.get("kind")?.trim().toLowerCase();
  return {
    kind: kind === "system" ? "system" : "manual",
    type: kind === "bulk" || kind === "single" ? kind : "all",
    status: asSendFilter(params.get("status")),
    q: searchFromParams(params.get("q")),
    ...readCalendarDays(params),
    mine: params.get("mine")?.trim() === "1",
    sort: sortFromParams(params),
    page: pageFromSearch(params.get("page")),
  };
}

export function sendListHref({
  kind = "manual",
  type = "all",
  status = "all",
  q = "",
  from = "",
  to = "",
  mine = false,
  sort = DEFAULT_SEND_SORT,
  page = 1,
}: Partial<SendListView> = {}): string {
  const params = new URLSearchParams();
  if (kind === "system") params.set("kind", "system");
  else if (type !== "all") params.set("kind", type);
  if (status !== "all") params.set("status", status);
  if (q.trim()) params.set("q", q.trim());
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (mine) params.set("mine", "1");
  if (sort.field !== DEFAULT_SEND_SORT.field) params.set("sort", sort.field);
  if (sort.direction !== DEFAULT_SEND_SORT.direction) params.set("order", sort.direction);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `${SEND_LIST_PATH}?${search}` : SEND_LIST_PATH;
}

/** Whether any filter beyond the tab, the status and the search is on: what Temizle clears. */
export function sendListFiltered(view: Pick<SendListView, "type" | "from" | "to" | "mine">): boolean {
  return view.type !== "all" || Boolean(view.from) || Boolean(view.to) || view.mine;
}

type ListQueryView = Pick<SendListView, "kind" | "type" | "status" | "q" | "from" | "to" | "mine"> & Partial<Pick<SendListView, "sort">>;

/** The API's query for a view; `viewer` is the subject `mine` keeps the sends of. */
function listQuery(view: ListQueryView, viewer: string | null): Record<string, string> {
  const query: Record<string, string> = { kind: kindQuery(view) };
  if (view.status !== "all") query.status = view.status;
  if (view.q.trim()) query.q = view.q.trim();
  if (view.from) query.from = view.from;
  if (view.to) query.to = view.to;
  if (view.mine && viewer) query.sent_by = viewer;
  const sort = view.sort ?? DEFAULT_SEND_SORT;
  if (sort.field !== DEFAULT_SEND_SORT.field) query._sort = sort.field;
  if (sort.direction !== DEFAULT_SEND_SORT.direction) query._order = sort.direction;
  return query;
}

/** The sends a view lists, every page of them, as a CSV file; the API gives them newest first whatever the list's order. */
export function sendsCsv(view: Omit<ListQueryView, "sort">, viewer: string | null): CsvSource {
  return { path: "/mail_tasks.csv", query: listQuery({ ...view, sort: DEFAULT_SEND_SORT }, viewer), name: "gonderimler.csv" };
}

/** A send's recipients as a CSV file: every one of them, or the ones `query` keeps. */
export function recipientsCsv(id: string, query?: Readonly<{ status: string } | { filter: string }>): CsvSource {
  const whole = { path: `/mail_tasks/${encodeURIComponent(id)}/recipients.csv`, name: "gonderim-alicilari.csv" };
  return query ? { ...whole, query, narrowed: true } : whole;
}

export function fetchSendPage(api: ApiClient, view: SendListView, viewer: string | null, signal?: AbortSignal): Promise<ApiPage<Send>> {
  return api.getPage<Send>("/mail_tasks", { query: { ...listQuery(view, viewer), ...pageRange(view.page, SEND_PAGE_SIZE) }, signal });
}

/** The sends that went to a list or a club group, of every kind, newest first. */
export function fetchListSends(api: ApiClient, listId: string, page: number, signal?: AbortSignal): Promise<ApiPage<Send>> {
  return api.getPage<Send>("/mail_tasks", { query: { list_id: listId, ...pageRange(page, SEND_PAGE_SIZE) }, signal });
}

/** How many sends the other tab holds under the same filters: one row asked for, its total read. */
export async function fetchSendCount(
  api: ApiClient,
  view: Omit<ListQueryView, "sort">,
  viewer: string | null,
  signal?: AbortSignal,
): Promise<number | null> {
  const page = await api.getPage<Send>("/mail_tasks", { query: { ...listQuery(view, viewer), ...pageRange(1, 1) }, signal });
  return page.total;
}

/** "10 kişi", "1 kişi"; empty for a send with no one queued yet. */
export function peopleLabel(counts: RecipientCounts): string {
  const { total } = recipientSummary(counts);
  return total === 0 ? "" : `${formatCount(total)} kişi`;
}

// ---------------------------------------------------------------------------
// The send form: /mail-tasks/create?mail_list_id=<id> (ticket 16)

/** The send form, with a list to preselect: the address superadmin links an Event's list to. */
export function composeHref(listId?: string): string {
  const path = `${SEND_LIST_PATH}/create`;
  return listId ? `${path}?${new URLSearchParams({ mail_list_id: listId })}` : path;
}

// ---------------------------------------------------------------------------
// One send: /mail-tasks/show/<id>?tab=takip, ?tab=gecmis, ?status=failed&page=2

/** The parts of a send's page: its recipients (the default), its opens and clicks, its content, its history. */
export type SendTab = "recipients" | "tracking" | "content" | "history";

const TAB_PARAM: Readonly<Record<Exclude<SendTab, "recipients">, string>> = { tracking: "takip", content: "icerik", history: "gecmis" };

/** The part an address asks for; anything else is the recipients. */
export function readSendTab(params: URLSearchParams): SendTab {
  const raw = params.get("tab")?.trim().toLowerCase();
  if (raw === TAB_PARAM.tracking) return "tracking";
  if (raw === TAB_PARAM.content) return "content";
  if (raw === TAB_PARAM.history) return "history";
  return "recipients";
}

/**
 * Tümü, Açmayan (a tracked send whose people the viewer sees), Ulaşmayan and
 * Gönderilmeyen;
 * a queue status from an older link (Sırada, Gönderiliyor, Gönderilen) still filters.
 */
export type RecipientFilter = RecipientShown | "all" | "not_opened";
export type RecipientView = Readonly<{ status: RecipientFilter; page: number }>;

export function sendHref(id: string, view: Partial<RecipientView> & { tab?: SendTab } = {}): string {
  const params = new URLSearchParams();
  if (view.tab && view.tab !== "recipients") params.set("tab", TAB_PARAM[view.tab]);
  if (view.status && view.status !== "all") params.set("status", view.status);
  if (view.page && view.page > 1) params.set("page", String(view.page));
  const search = params.toString();
  const path = `${SEND_LIST_PATH}/show/${id}`;
  return search ? `${path}?${search}` : path;
}

/** Posta takibi: one recipient's mail, under its send's page. */
export function recipientMailHref(sendId: string, rowId: string): string {
  return `${SEND_LIST_PATH}/show/${sendId}/recipients/${encodeURIComponent(rowId)}`;
}

/** The recipients an address asks for: a filter and a page. */
export function readRecipientView(params: URLSearchParams): RecipientView {
  const raw = params.get("status")?.trim().toLowerCase();
  const status = raw === "not_opened" || raw === "skipped" ? raw : asRecipientStatus(raw);
  return { status: status ?? "all", page: pageFromSearch(params.get("page")) };
}

/** A recipient's status as the page shows it (shownStatus). A row without a class (an older backend) counts as tried. */
export function recipientShownStatus(row: Pick<RecipientRow, "status" | "undelivered" | "failure_class">): RecipientShown {
  return shownStatus({
    status: recipientStatus(row.status),
    undelivered: row.undelivered,
    skipped: SKIPPED_CLASSES.some((name) => name === row.failure_class),
  });
}

type Counted = Pick<Send, "recipient_counts"> & Partial<Pick<Send, "status" | "failures">>;

/**
 * How many of a send's failed recipients were not sent to on purpose. An older
 * backend does not count them. One send's page has them by class. The list has
 * no classes: a send that does not read `failed` has no other failure (the
 * backend's rule), and one that does is counted by its totals, which leave out
 * the reserved addresses.
 */
export function skippedCount({ recipient_counts: counts, status, failures }: Counted): number {
  if (counts.skipped !== undefined) return counts.skipped;
  if (failures) return SKIPPED_CLASSES.reduce((sum, name) => sum + (failures[name] ?? 0), 0);
  if (status && status !== "failed") return counts.failed;
  const { suppressed = 0, opted_out = 0, inactive = 0, ambiguous = 0, cancelled = 0 } = counts;
  return Math.min(counts.failed, suppressed + opted_out + inactive + ambiguous + cancelled);
}

/** Whether nobody was tried: every recipient was skipped, which the API's status counts as failed. */
export function allSkipped(send: Counted): boolean {
  const { failed } = send.recipient_counts;
  return failed > 0 && recipientSummary(send.recipient_counts).total === failed && skippedCount(send) === failed;
}

/** Whether a send's recipients wait until it is resumed; a paused send nobody waits for is over. */
export function sendPaused({ recipient_counts: counts, paused_at, cancelled_at }: Pick<Send, "recipient_counts"> & Partial<Pick<Send, "paused_at" | "cancelled_at">>): boolean {
  return Boolean(paused_at) && !cancelled_at && counts.pending + counts.processing > 0;
}

/**
 * What a send's badge says, on every screen and in the CSV files. A
 * cancelled one says so, whoever it reached before, and a paused one too,
 * though the list files both by their recipients. One whose every recipient
 * was skipped is no trouble though its status is failed: it went to the
 * inbox, or it was not sent (the backend's mail_task_list_status, which its
 * list filters by).
 */
export function sendShownStatus(send: Counted & Pick<Send, "status"> & Partial<Pick<Send, "paused_at" | "cancelled_at" | "inbox_written">>): SendStatus | "skipped" | "paused" {
  if (send.cancelled_at) return "cancelled";
  if (sendPaused(send)) return "paused";
  if (send.status !== "failed" || !allSkipped(send)) return send.status;
  return send.inbox_written ? "sent" : "skipped";
}

/** How many of a send's mails came back after they went out (in sent); null when SkyNotify does not know, which is not zero. */
export function returnedCount(counts: SendRecipientCounts): number | null {
  if (counts.undelivered === null) return null;
  // The refused ones never went out: they are in failed, and counting them here would count them twice.
  return Math.max(0, (counts.undelivered ?? 0) - (counts.refused ?? 0));
}

export const RETURNED_UNKNOWN = "geri dönen bilinmiyor";

/** "4 geri döndü", or that nobody knows; null when none came back. */
export function returnedText(counts: SendRecipientCounts): string | null {
  const returned = returnedCount(counts);
  if (returned) return `${formatCount(returned)} geri döndü`;
  // A mail that never went out cannot come back.
  return returned === null && counts.sent > 0 ? RETURNED_UNKNOWN : null;
}

/** A send's figures: who it reached, who it was tried for and did not reach, and who it was not sent to on purpose. */
export function sendFigures(send: Counted): {
  total: number;
  reached: number;
  notReached: number;
  skipped: number;
  reachedHint: string | undefined;
  notReachedHint: string | undefined;
} {
  const counts = send.recipient_counts;
  const { total } = recipientSummary(counts);
  const returned = returnedCount(counts);
  const skipped = skippedCount(send);
  const waiting = counts.pending + counts.processing;
  const reachedParts: string[] = [];
  if (waiting) reachedParts.push(`${formatCount(waiting)} sırada`);
  if (counts.suppressed_but_sent) reachedParts.push(`${formatCount(counts.suppressed_but_sent)} engellenen adrese gitti`);
  const notReachedParts: string[] = [];
  const returnedPart = returnedText(counts);
  if (returnedPart) notReachedParts.push(returnedPart);
  if (counts.refused) notReachedParts.push(`${formatCount(counts.refused)} gönderilirken reddedildi`);
  if (counts.suppressed) notReachedParts.push(`${formatCount(counts.suppressed)} engellenen adres`);
  if (counts.cancelled) notReachedParts.push(`${formatCount(counts.cancelled)} iptal edildi`);
  return {
    total,
    reached: Math.max(0, counts.sent - (returned ?? 0)),
    notReached: counts.failed - skipped + (returned ?? 0),
    skipped,
    reachedHint: reachedParts.length > 0 ? reachedParts.join(" · ") : undefined,
    notReachedHint: notReachedParts.length > 0 ? notReachedParts.join(" · ") : undefined,
  };
}

/** Every recipient of a send small enough to show at once: the first `limit` queue rows. */
export function fetchAllRecipients(api: ApiClient, id: string, limit: number, signal?: AbortSignal): Promise<ApiPage<RecipientRow>> {
  if (!UUID.test(id)) return Promise.reject(new ApiError(404, "server.not_found"));
  return api.getPage<RecipientRow>(`/mail_tasks/${id}/queue`, { query: { _start: 0, _end: limit }, signal });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A send by id. One that is not a UUID is refused as the API would, without a request. */
/** A send's values, when the API gives them as an object; null otherwise. */
export function sendVariables({ body_variables: variables }: Pick<Send, "body_variables">): Readonly<Record<string, unknown>> | null {
  return typeof variables === "object" && variables !== null && !Array.isArray(variables) ? (variables as Record<string, unknown>) : null;
}

export async function fetchSend(api: ApiClient, id: string, signal?: AbortSignal): Promise<Send> {
  if (!UUID.test(id)) throw new ApiError(400, "request.id_invalid");
  return api.get<Send>(`/mail_tasks/${id}`, { signal });
}

/**
 * The API's word for a queue filter. `failed` is who was tried and not
 * reached, the returned mail included; an older backend (its counts have no
 * `skipped`) has no filter for them and gives every failed row, the skipped
 * ones too.
 */
export function queueStatus(status: RecipientShown, counts?: SendRecipientCounts): string {
  return status === "failed" && counts?.skipped !== undefined ? "not_reached" : status;
}

/** One page of a send's recipients, newest first, filtered by queue status on the server. */
export function fetchRecipientPage(
  api: ApiClient,
  id: string,
  view: RecipientView,
  signal?: AbortSignal,
  counts?: SendRecipientCounts,
): Promise<ApiPage<RecipientRow>> {
  const range = pageRange(view.page, RECIPIENT_PAGE_SIZE);
  const query = view.status === "all" || view.status === "not_opened" ? range : { status: queueStatus(view.status, counts), ...range };
  return api.getPage<RecipientRow>(`/mail_tasks/${id}/queue`, { query, signal });
}

/** One recipient's mail as it was sent; the access says whether its parts are there. */
export function fetchSentContent(api: ApiClient, sendId: string, rowId: string, signal?: AbortSignal): Promise<SentContent> {
  if (!UUID.test(sendId)) return Promise.reject(new ApiError(404, "server.not_found"));
  return api.get<SentContent>(`/mail_tasks/${sendId}/queue/${encodeURIComponent(rowId)}/content`, { signal });
}

/** What a send's page says about its content; null for a backend that does not say. */
export function contentNote(send: Pick<Send, "content_access" | "content_expires_at">): { text: string } | null {
  switch (send.content_access) {
    case "available":
      return {
        text: send.content_expires_at
          ? `Her alıcının postasını gönderildiği hâliyle açabilirsin. İçerik ${formatClubTime(send.content_expires_at)} tarihine kadar saklanır.`
          : "Her alıcının postasını gönderildiği hâliyle açabilirsin.",
      };
    case "masked":
      return { text: MASKED_TEXT };
    case "not_kept":
      return { text: NOT_KEPT_TEXT };
    case "expired":
      return { text: EXPIRED_TEXT };
    case "pending":
    case "sensitive":
    case "restricted":
      return { text: CLOSED_TEXT };
    default:
      return null;
  }
}

/** Content masked between 13 October and 2 December 2026, by a release before B8. */
export const MASKED_TEXT = "Kodlar ve bağlantılar eski sürümde gizlenmişti; geri gelmez.";
const NOT_KEPT_TEXT = "Silindi: kod ya da tek kullanımlık bağlantı taşıyan postaların içeriği o dönemde saklanmıyordu.";
const EXPIRED_TEXT = "Silindi: saklama süresi doldu.";
/** An older backend's answer for content it did not show. */
const CLOSED_TEXT = "Bu postanın içeriği açılamıyor.";

export const CONTENT_MISSING_TEXT: Readonly<Record<SentContent["access"], string>> = {
  available: "",
  masked: "",
  not_kept: NOT_KEPT_TEXT,
  expired: EXPIRED_TEXT,
  unavailable: "Posta yok: alıcının hesabı silindi ya da posta oluşturulamadı.",
  pending: CLOSED_TEXT,
  sensitive: CLOSED_TEXT,
  restricted: CLOSED_TEXT,
};

// ---------------------------------------------------------------------------
// A paused sender (skynotify-backend ticket 28)

/**
 * What the home screen and the send list say while the sender is paused. It
 * cannot be dismissed: it goes away when SkyNotify sends again.
 */
export const SENDER_PAUSED_TEXT =
  "Gönderim duraklatıldı: yeni gönderimler sıraya alınıyor ama hiçbiri gönderilmiyor (geri yükleme sürüyor).";

/** Whether the summary says the sender is paused: only a `true` does; a missing field does not. */
export function senderPaused(summary: SendSummary): boolean {
  return summary.sender_paused === true;
}

/** The smallest summary (a day, a send), for a screen that shows none: whether the sender is paused, what SkyNotify can do. */
export function fetchSmallSummary(api: ApiClient, signal?: AbortSignal): Promise<SendSummary> {
  return api.get<SendSummary>("/mail_tasks/summary", { query: { days: 1, recent: 1 }, signal });
}

// ---------------------------------------------------------------------------
// The home screen

// A calendar day is formatted in UTC from its UTC midnight, so the process's
// zone never moves it to a neighbouring day.
const DAY_LABEL = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", day: "numeric", month: "short" });

function calendarDay(date: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** "23 Eyl", from the `YYYY-MM-DD` an address or the API holds. */
export function dayLabel(date: string): string {
  const day = calendarDay(date);
  return day ? DAY_LABEL.format(day) : date;
}

/** "Tarih: 1 Kas – 30 Kas", "Tarih: 1 Kas sonrası", "Tarih: 30 Kas öncesi". */
export function rangeLabel(from: string, to: string): string {
  if (from && to) return from === to ? `Tarih: ${dayLabel(from)}` : `Tarih: ${dayLabel(from)} – ${dayLabel(to)}`;
  return from ? `Tarih: ${dayLabel(from)} sonrası` : `Tarih: ${dayLabel(to)} öncesi`;
}

// ---------------------------------------------------------------------------
// Audience, Mail template, recipients, time

export type AudienceLabel = Readonly<{
  /**
   * An internal mailing list, a Keycloak group (shown as Harici), the one
   * recipient of a single send, the people of a Mail onayı request or of a News send, or
   * the Teams of a Team mail request (`name` the first, `more` the rest).
   */
  kind: "list" | "group" | "person" | "people" | "form" | "team";
  name: string;
  detail: string | null;
  /** The mailing list to link to, for a list or a group. */
  listId: string | null;
  /** People beyond the ones `name` names. */
  more?: number;
  formId?: string;
  preparedAt?: string;
}>;

const UNNAMED: Readonly<Record<AudienceLabel["kind"], string>> = {
  list: "Liste",
  group: "Kulüp grubu",
  person: "Tek kişi",
  people: "Kişiler",
  form: "Forms formu",
  team: "Ekip",
};

/** Who a send went to. A Keycloak group Keycloak could not name gets a label instead of its name. */
export function audienceLabel(audience: SendAudience): AudienceLabel {
  if (audience.kind === "form") return {
    kind: "form", name: audience.name?.trim() || UNNAMED.form, listId: null,
    detail: `${formatCount(audience.recipient_count ?? 0)} yanıtlayan`,
    formId: audience.form_id, preparedAt: audience.prepared_at,
  };
  // A request's people are its own to name (approvalAudience).
  if (audience.kind === "people") return { kind: "people", name: UNNAMED.people, detail: null, listId: null };
  if (audience.kind === "single") {
    // A send's one person is its first queue row's: none before it is queued, an emptied address once erased.
    const { recipient_full_name: name, recipient_email: email } = audience;
    const person = email === null ? recipientLabel(name, null) : mailRecipientLabel(name, email);
    return { kind: "person", name: person.name || UNNAMED.person, detail: person.address, listId: null };
  }
  const kind = audience.source === "keycloak" ? "group" : "list";
  return { kind, name: audience.name?.trim() || UNNAMED[kind], detail: null, listId: audience.mail_list_id };
}

/** Who a send went to: a News send's audience by its own name, not the first of its people the API gives. */
export function sendAudienceLabel({ audience, source }: Pick<Send, "audience" | "source">): AudienceLabel {
  const news = source ? newsAudienceName(source) : null;
  return news ? { kind: "people", name: news, detail: null, listId: null } : audienceLabel(audience);
}

export function templateLabel(send: { template_name: string | null }): string {
  return send.template_name?.trim() || "Şablon yok";
}

const COUNT = new Intl.NumberFormat("tr-TR");

/** 1532 → "1.532". */
export function formatCount(value: number): string {
  return COUNT.format(value);
}

/** A send's recipients in total, and the statuses among them that occur. */
export function recipientSummary(counts: RecipientCounts): { total: number; parts: string[] } {
  const waiting = counts.pending + counts.processing;
  const cancelled = counts.cancelled ?? 0;
  const failed = counts.failed - cancelled;
  const parts: string[] = [];
  if (counts.sent) parts.push(`${formatCount(counts.sent)} gönderildi`);
  if (failed) parts.push(`${formatCount(failed)} başarısız`);
  if (waiting) parts.push(`${formatCount(waiting)} bekliyor`);
  if (cancelled) parts.push(`${formatCount(cancelled)} iptal edildi`);
  return { total: waiting + counts.sent + counts.failed, parts };
}

const QUEUE_GRACE_MS = 60_000;

/** Why a scheduled send that has not gone out has no recipients. */
const NO_RECIPIENTS_YET: Readonly<Record<Exclude<SendSchedule["state"], "fired">, string>> = {
  scheduled: "Alıcılar gidiş saatinde sıraya alınır.",
  firing: "Alıcılar sıraya alınıyor.",
  fire_failed: "Gönderim başlatılamadı; kimseye posta gitmedi.",
  cancelled: "Gönderim gitmeden iptal edildi.",
};

/**
 * What a send with no queue rows means. The mailer writes the send, then its
 * rows; the API calls such a send sending for its first minute and failed
 * after — its template would not render, or its audience had no one in it.
 */
export function noRecipientsNote(send: Pick<Send, "created_at" | "schedule" | "channels">, now: Date = new Date()): string {
  if (send.schedule && send.schedule.state !== "fired") return NO_RECIPIENTS_YET[send.schedule.state];
  if (send.channels && !send.channels.includes("email")) return "Bu gönderimde e-posta yok; uygulama içi kutuya yazıldı.";
  const age = now.getTime() - new Date(send.schedule?.fired_at ?? send.created_at).getTime();
  return age < QUEUE_GRACE_MS
    ? "Alıcılar sıraya alınıyor. Birkaç saniye sonra sayfayı yenile."
    : "Kimseye posta gitmedi: şablon oluşturulamadı ya da alıcı yoktu.";
}

/** A send's time, as every screen shows it (src/lib/format.ts). */
export const formatSendTime = formatClubTime;
