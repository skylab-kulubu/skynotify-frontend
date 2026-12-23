/**
 * The suppression list and the reversal of an unsubscribe
 * (skynotify-backend #98).
 *
 *  - `GET /suppressions` gives both records, `reason` bounce (every stream)
 *    or unsubscribed (the duyuru stream), `?reason=` keeping one.
 *  - An unsubscribed row is reversed only when the person asks or after a
 *    mistake, by one with `skynotify:unsubscribes:reactivate`, with a reason of
 *    10–500 characters that names no address
 *    (`POST /suppressions/{id}/reactivate`).
 *  - `GET /suppressions/reactivations` says who reversed one, when and why,
 *    without the address; the same role reads it.
 *
 *  - A bounce row is removed by one with `skynotify:suppressions:manage`
 *    (`DELETE /suppressions/{id}`; skymail-bounce-isleme 08, ADR 0073
 *    decision 7): mail goes to the address again. The same role reads the
 *    bounce rate and the NDR reader's state (`GET /suppressions/bounces`),
 *    and the addresses with repeated soft bounces (`GET
 *    /suppressions/soft-bounces`, ADR 0073 decision 5): never suppressed,
 *    only marked.
 *
 * `GET /suppressions` takes either role.
 */
import type { Can } from "./access";
import type { ApiClient } from "./api/client";
import { ApiError, apiErrorMessage, asApiError } from "./api/errors";
import type { CsvSource } from "./csv-download";
import { formatDateTime } from "./format";
import { pageRange } from "./list-view";
import { ERASED_PERSON, isErasedSubject } from "./people";

export type SuppressionReason = "bounce" | "unsubscribed";

export type Suppression = Readonly<{
  id: string;
  address: string;
  reason: SuppressionReason;
  stream: "all" | "duyuru";
  source: "dsn" | "smtp" | "link";
  reason_code?: string | null;
  count: number;
  first_seen: string;
  last_seen: string;
  /** When account mail (a login code, a verification, a password reset) last went to a bounced address anyway; null if never. */
  exempt_flagged_at?: string | null;
}>;

export type Reactivation = Readonly<{
  id: number;
  actor: "recipient" | "operator";
  actor_sub: string | null;
  reason: string | null;
  stream: "duyuru";
  source: "link";
  unsubscribed_at: string;
  reactivated_at: string;
}>;

export const SUPPRESSION_PAGE_SIZE = 50;

/** A row's reason when its code says nothing more. */
export const REASON_LABEL: Readonly<Record<SuppressionReason, string>> = {
  bounce: "Ulaşmadı",
  unsubscribed: "Abonelikten çıktı",
};

/**
 * What a bounce's enhanced status code (RFC 3463, the subject and detail after
 * the class) says, in words. 5.1.10 and 5.4.1 are how Exchange Online, where
 * most of the club's addresses live, refuses an address it does not have
 * (RecipientNotFound; access denied by directory-based edge blocking).
 */
const BOUNCE_REASON: Readonly<Record<string, string>> = {
  "1.1": "Adres yok",
  "1.2": "Alan adı bulunamadı",
  "1.3": "Adres hatalı",
  "1.6": "Adres taşınmış",
  "1.10": "Adres yok",
  "2.1": "Posta kutusu kapalı",
  "2.2": "Posta kutusu dolu",
  "4.1": "Adres yok",
  "4.4": "Alan adı bulunamadı",
};

const ENHANCED_CODE = /\b[45]\.(\d{1,3})\.(\d{1,3})\b/;

/** A relay's refusal of the recipient without an enhanced code ("RCPT TO 550", skynotify-backend internal/mailer/suppression.go): no such mailbox. */
const RECIPIENT_REFUSED = /^RCPT TO 55[013]$/;

/** Why an address is blocked, as a person reads it: "Adres yok", "Abonelikten çıktı", "Posta kutusu dolu (3 kez)". */
export function reasonText(row: Pick<Suppression, "reason" | "reason_code" | "count">): string {
  let text = REASON_LABEL[row.reason];
  if (row.reason === "bounce") {
    const reasonCode = row.reason_code?.trim() ?? "";
    const code = ENHANCED_CODE.exec(reasonCode);
    if (code) text = BOUNCE_REASON[`${code[1]}.${code[2]}`] ?? (code[1] === "7" ? "Alıcının sunucusu reddetti" : text);
    else if (RECIPIENT_REFUSED.test(reasonCode)) text = "Adres yok";
  }
  return row.count > 1 ? `${text} (${row.count} kez)` : text;
}

export type ReasonFilter = "all" | SuppressionReason;

export const REASON_FILTERS: ReadonlyArray<{ value: ReasonFilter; label: string }> = [
  { value: "all", label: "Tümü" },
  { value: "bounce", label: "Ulaşılamayan" },
  { value: "unsubscribed", label: "Abonelikten çıkan" },
];

/** The API's limit on a search, in bytes: a Turkish letter is two. */
export const MAX_SEARCH_BYTES = 254;

const SEARCH_TOO_LONG = "suppression.query_too_long";

/** Why a search may not go; null when it may. Checked here too: an older backend refuses it without a code of its own. */
export function searchProblem(raw: string): string | null {
  return new TextEncoder().encode(raw.trim()).length > MAX_SEARCH_BYTES ? apiErrorMessage(new ApiError(400, SEARCH_TOO_LONG)) : null;
}

/** What is wrong with the search itself, said under its box; null for a list that could not be read. */
export function searchRefusal(error: unknown): string | null {
  const refusal = asApiError(error);
  return refusal.code === SEARCH_TOO_LONG ? refusal.message : null;
}

export type Page<T> = Readonly<{ rows: T[]; total: number }>;

type SuppressionView = { reason: ReasonFilter; q?: string };

function suppressionQuery({ reason, q = "" }: SuppressionView): Record<string, string> {
  const search = q.trim();
  return { ...(reason === "all" ? {} : { reason }), ...(search ? { q: search } : {}) };
}

/** The blocked addresses a reason and a search list, every page of them, as a CSV file. */
export function suppressionsCsv(view: SuppressionView): CsvSource {
  return { path: "/suppressions.csv", query: suppressionQuery(view), name: "engellenen-adresler.csv" };
}

export async function fetchSuppressionPage(
  api: ApiClient,
  { page, ...view }: SuppressionView & { page: number },
  signal?: AbortSignal,
): Promise<Page<Suppression>> {
  const query = { ...suppressionQuery(view), ...pageRange(page, SUPPRESSION_PAGE_SIZE) };
  const answer = await api.getPage<Suppression>("/suppressions", { query, signal });
  return { rows: answer.items, total: answer.total ?? answer.items.length };
}

const SOURCE_LABEL: Readonly<Record<Suppression["source"], string>> = {
  dsn: "Teslim raporu",
  smtp: "Gönderimde ret",
  link: "Çıkış bağlantısı",
};

/** Where a row came from, with the failure's codes (the API keeps no text). */
export function sourceLabel(row: Pick<Suppression, "source" | "reason_code">): string {
  const code = row.reason_code?.trim();
  return code ? `${SOURCE_LABEL[row.source]} · ${code}` : SOURCE_LABEL[row.source];
}

/** A bounced address that account mail still went to (ADR 0073 decision 6); null if none did. */
export function exemptNote(row: Pick<Suppression, "exempt_flagged_at">): string | null {
  return row.exempt_flagged_at ? `Hesap postası gitti · ${formatDateTime(row.exempt_flagged_at)}` : null;
}

const DAY_TIME = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const YEAR_DAY_TIME = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** "20 Kas 11:00", with the year when it is not this year's; "—" without a valid time. */
export function shortTime(value: string | null | undefined, now: Date = new Date()): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return (date.getFullYear() === now.getFullYear() ? DAY_TIME : YEAR_DAY_TIME).format(date);
}

/** What the list no longer shows of a row: where it came from with its codes, and the first time. */
export function rowDetail(row: Pick<Suppression, "source" | "reason_code" | "first_seen">): string {
  return `${sourceLabel(row)} · ilk ${shortTime(row.first_seen)}`;
}

export async function removeSuppression(api: ApiClient, id: string): Promise<void> {
  await api.delete(`/suppressions/${encodeURIComponent(id)}`);
}

/** A refused removal in words; `reload` when the list no longer holds the row as it was. */
export function removeRefusal(error: unknown): { text: string; reload: boolean } {
  const refusal = asApiError(error);
  if (refusal.status === 403) return { text: "Engeli kaldırma yetkin yok.", reload: false };
  if (refusal.status === 404) return { text: "Bu adres artık engelli değil.", reload: true };
  if (refusal.code === "suppression.use_reactivate") return { text: refusal.message, reload: true };
  return { text: refusal.message, reload: false };
}

/** A row's one action: Kaldır on a bounce, Geri al on an unsubscribe; null when the viewer may do neither. */
export function rowAction(row: Pick<Suppression, "reason">, can: Can): "remove" | "reactivate" | null {
  if (row.reason === "bounce") return can["suppression.remove"] ? "remove" : null;
  return can["suppression.reactivate"] ? "reactivate" : null;
}

/**
 * The parts of the section the viewer sees: the bounce rate and the repeated
 * soft bounces, the reversals, and the action column for one who may change
 * the list. One who reads the sends (DK) reads all of it and changes nothing.
 */
export function sectionParts(can: Can): { bounceRate: boolean; softBounces: boolean; reactivations: boolean; actions: boolean } {
  return {
    bounceRate: can["suppression.read_bounces"],
    softBounces: can["suppression.read_bounces"],
    reactivations: can["suppression.read_reactivations"],
    actions: can["suppression.remove"] || can["suppression.reactivate"],
  };
}

export const REMOVE_WARNING = "Bu adrese yeniden posta gider. Adres hâlâ yoksa ilk geri dönüşte yeniden engellenir.";

/** One sender mailbox's last read by the NDR reader (SKYNOTIFY_BOUNCE_READER). */
export type BounceReaderState = Readonly<{
  mailbox: string;
  mode: "dry-run" | "on";
  last_polled_at: string | null;
  last_error: string | null;
}>;

/** The e-mails sent in the last `days` and what reports said of them (`GET /suppressions/bounces`). */
export type BounceSummary = Readonly<{
  days: number;
  sent: number;
  hard: number;
  soft: number;
  delay: number;
  hard_rate: number;
  reader: readonly BounceReaderState[];
}>;

export const BOUNCE_DAYS = 30;

export function fetchBounceSummary(api: ApiClient, days: number = BOUNCE_DAYS, signal?: AbortSignal): Promise<BounceSummary> {
  return api.get<BounceSummary>("/suppressions/bounces", { query: { days }, signal });
}

/** A sender mailbox whose reports could not be read, with the error; null when the last read went well. */
export function readerProblem(state: BounceReaderState): string | null {
  if (!state.last_error) return null;
  const read = state.last_polled_at ? `, son okuma ${formatDateTime(state.last_polled_at)}` : "";
  return `${state.mailbox} teslim raporları okunamadı${read}: ${state.last_error}`;
}

export async function fetchReactivationPage(api: ApiClient, page: number, signal?: AbortSignal): Promise<Page<Reactivation>> {
  const answer = await api.getPage<Reactivation>("/suppressions/reactivations", { query: pageRange(page, SUPPRESSION_PAGE_SIZE), signal });
  return { rows: answer.items, total: answer.total ?? answer.items.length };
}

/**
 * An address whose mail came back softly 3 or more times in the last 30 days
 * (a full mailbox, a policy, a time-out; `GET /suppressions/soft-bounces`).
 * It is not blocked: mail still goes to it.
 */
export type SoftBounce = Readonly<{
  address: string;
  /** The mails refused softly in the window; a mail counts once. */
  count: number;
  last_bounced_at: string;
  /** The last refusal's codes, never its text: 5.2.2, 5.7.1, 5.4.1 AS(…). */
  last_code: string;
}>;

/** The rule the API applies, fixed (skynotify-backend SoftBounceWindowDays, SoftBounceThreshold). */
export const SOFT_BOUNCE_RULE = "Son 30 günde 3 ya da daha çok postası yumuşak retle (dolu kutu, alıcı sunucusunun kuralı, zaman aşımı) dönen adresler. Engellenmezler, posta gitmeye devam eder.";

/** The API pages these by at most 100. */
export const SOFT_BOUNCE_PAGE_SIZE = 50;

export async function fetchSoftBouncePage(
  api: ApiClient,
  { page, q = "" }: { page: number; q?: string },
  signal?: AbortSignal,
): Promise<Page<SoftBounce>> {
  const search = q.trim();
  const query = { ...(search ? { q: search } : {}), ...pageRange(page, SOFT_BOUNCE_PAGE_SIZE) };
  const answer = await api.getPage<SoftBounce>("/suppressions/soft-bounces", { query, signal });
  return { rows: answer.items, total: answer.total ?? answer.items.length };
}

/** Why the last soft bounce came back, in words, from its code: "Posta kutusu dolu · 5.2.2"; the code alone when it says nothing known. */
export function softBounceReason(row: Pick<SoftBounce, "last_code">): string {
  const code = row.last_code.trim();
  const match = ENHANCED_CODE.exec(code);
  const known = match ? (BOUNCE_REASON[`${match[1]}.${match[2]}`] ?? (match[1] === "7" ? "Alıcının sunucusu reddetti" : null)) : null;
  if (!code) return "—";
  return known ? `${known} · ${code}` : code;
}

export const REACTIVATE_WARNING = "Yalnız kişi isterse ya da bir hata olduysa geri al. Kişi kendi çıkışını postadaki bağlantıdan da geri alabilir.";
export const REASON_MIN = 10;
export const REASON_MAX = 500;

export const REASON_LENGTH = `Gerekçe ${REASON_MIN}–${REASON_MAX} karakter olmalı.`;

/** A line break, a tab or another control character: the backend takes printable characters and the plain space only (unicode.IsPrint). */
const LINE_BREAK = /[\n\r\t\v\f\u0085\u2028\u2029]/u;
const INVISIBLE = /[\p{C}\p{Z}]/u;

/** Why the reason may not go yet, as the backend counts it (characters, one line, no address); null when it may. */
export function reasonProblem(text: string): string | null {
  const reason = text.trim();
  const length = [...reason].length;
  if (length < REASON_MIN || length > REASON_MAX) return REASON_LENGTH;
  if (LINE_BREAK.test(reason)) return "Gerekçe tek satır olmalı.";
  if ([...reason].some((char) => char !== " " && INVISIBLE.test(char))) return "Gerekçede görünmeyen bir karakter var.";
  if (reason.includes("@")) return "Gerekçeye adres yazma.";
  return null;
}

export async function reactivate(api: ApiClient, id: string, reason: string): Promise<void> {
  await api.post(`/suppressions/${encodeURIComponent(id)}/reactivate`, { reason: reason.trim() });
}

const REASON_REFUSALS: ReadonlySet<string> = new Set(["suppression.reason_required", "suppression.reason_has_address"]);

/**
 * A refused reversal in words; `reload` when the list no longer holds the row
 * as it was, `atReason` when the reason is what is wrong.
 */
export function reactivateRefusal(error: unknown): { text: string; reload: boolean; atReason: boolean } {
  const refusal = asApiError(error);
  if (refusal.status === 403) return { text: "Geri alma yetkin yok.", reload: false, atReason: false };
  if (refusal.status === 404) {
    return { text: "Kayıt artık listede yok: kişi geri almış ya da hesap silinmiş olabilir.", reload: true, atReason: false };
  }
  if (refusal.code === "suppression.use_delete") return { text: refusal.message, reload: true, atReason: false };
  return { text: refusal.message, reload: false, atReason: REASON_REFUSALS.has(refusal.code) };
}

/** Who reversed it: the person on their link's page, or an operator by their Keycloak subject. */
export function reactivatedBy(reactivation: Pick<Reactivation, "actor" | "actor_sub">): string {
  if (reactivation.actor === "recipient") return "Kişinin kendisi";
  if (isErasedSubject(reactivation.actor_sub)) return ERASED_PERSON;
  return reactivation.actor_sub ? `Panel (${reactivation.actor_sub})` : "Panel";
}
