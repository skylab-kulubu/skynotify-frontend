/**
 * Kişi geçmişi (skymail-yeni-tasarim 13): every mail SkyNotify queued to one
 * address, newest first, from `GET /recipients/history?email=` (skynotify-backend
 * #151, `skynotify:mails:read`). Each read is recorded by the API before it
 * answers, so the screen asks only when the operator searches, never as they
 * type.
 */
import type { ApiClient } from "./api/client";
import { ApiError } from "./api/errors";
import { pageRange } from "./list-view";
import { formatCount, formatSendTime, type RecipientStatus } from "./sends";

export const HISTORY_PATH = "/people";
export const HISTORY_PAGE_SIZE = 25;
/** The API's limit on the address, in bytes. */
export const MAX_ADDRESS_BYTES = 320;

export type HistoryTracking = Readonly<{
  tracked: boolean;
  skip_reason?: string | null;
  first_open_at?: string | null;
  first_likely_human_open_at?: string | null;
  opens?: number;
  clicks?: number;
  last_clicked_at?: string | null;
}>;

export type HistorySend = Readonly<{
  created_at?: string | null;
  sent_by?: string | null;
  kind?: "bulk" | "single" | "system" | null;
  purpose?: "islem" | "duyuru" | null;
  category?: string | null;
  template_id?: string | null;
  template_name?: string | null;
  template_key?: string | null;
  mail_list_id?: string | null;
  mail_list_name?: string | null;
}>;

/** One mail to the address: a queue row with its send and its opens and clicks. */
export type HistoryItem = Readonly<{
  id: string;
  task_id: string;
  recipient_email: string;
  recipient_full_name?: string | null;
  recipient_sub?: string | null;
  status: string;
  error?: string | null;
  attempts?: number;
  skipped?: boolean;
  undelivered?: boolean;
  suppressed_but_sent?: boolean;
  queued_at?: string | null;
  sent_at?: string | null;
  subject?: string | null;
  content?: "available" | "deleted" | null;
  tracking?: HistoryTracking | null;
  send?: HistorySend | null;
}>;

export type HistoryPage = Readonly<{ items: HistoryItem[]; total: number }>;

// Loose on purpose: the API decides what an address is; this only keeps an obvious typo from being recorded as a read.
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The address as it is sent: trimmed. */
export function normalizeAddress(raw: string): string {
  return raw.trim();
}

/** What is wrong with a typed address before it is asked about; null when it can be searched. */
export function addressProblem(raw: string): string | null {
  const address = normalizeAddress(raw);
  if (!address) return "Bir e-posta adresi yaz.";
  if (new TextEncoder().encode(address).length > MAX_ADDRESS_BYTES || !ADDRESS.test(address)) return "Geçerli bir e-posta adresi yaz.";
  return null;
}

/** One page of the mail to `email`, newest first. */
export async function fetchHistoryPage(api: ApiClient, email: string, page: number, signal?: AbortSignal): Promise<HistoryPage> {
  const answer = await api.getPage<HistoryItem>("/recipients/history", {
    query: { email: normalizeAddress(email), ...pageRange(page, HISTORY_PAGE_SIZE) },
    signal,
  });
  return { items: answer.items, total: answer.total ?? answer.items.length };
}

/** What a failed search shows: the address under the box for a 400, a card for the rest. */
export function historyFailure(error: unknown): { kind: "address" | "forbidden" | "other"; text: string } {
  if (error instanceof ApiError && error.status === 400) return { kind: "address", text: "Geçerli bir e-posta adresi yaz." };
  if (error instanceof ApiError && error.status === 403) return { kind: "forbidden", text: "Kişi geçmişini görme yetkin yok." };
  return { kind: "other", text: error instanceof Error ? error.message : String(error) };
}

const STATUSES: readonly RecipientStatus[] = ["pending", "processing", "sent", "failed"];

/** The row's status as the send's page shows it: one sent to an address that does not exist did not reach them. */
export function historyStatus(item: Pick<HistoryItem, "status" | "undelivered">): RecipientStatus {
  if (item.undelivered) return "failed";
  return STATUSES.find((status) => status === item.status) ?? "pending";
}

const KIND_LABEL: Readonly<Record<NonNullable<HistorySend["kind"]>, string>> = {
  bulk: "Toplu",
  single: "Tek kişi",
  system: "Sistem",
};

const PURPOSE_LABEL: Readonly<Record<NonNullable<HistorySend["purpose"]>, string>> = {
  islem: "işlem",
  duyuru: "duyuru",
};

/** "Toplu · duyuru", "Sistem · işlem": what kind of send it was part of. */
export function sendKindLabel(send: HistorySend | null | undefined): string {
  const parts: string[] = [];
  if (send?.kind && KIND_LABEL[send.kind]) parts.push(KIND_LABEL[send.kind]);
  if (send?.purpose && PURPOSE_LABEL[send.purpose]) parts.push(PURPOSE_LABEL[send.purpose]);
  return parts.join(" · ");
}

/** The send the mail was part of, by its template; its list after it. */
export function sendName(send: HistorySend | null | undefined): string {
  return send?.template_name?.trim() || "Şablon yok";
}

/** The mail's subject; an erased one reads as such. */
export function subjectText(item: Pick<HistoryItem, "subject">): string {
  return item.subject?.trim() || "Konu yok";
}

/** When the relay took it, else when it was queued. */
export function mailTime(item: Pick<HistoryItem, "sent_at" | "queued_at">): string {
  return formatSendTime(item.sent_at ?? item.queued_at ?? null);
}

/** The opening cell: the first likely real one, else that only a mail client's prefetch was seen, else a dash. */
export function openedText(tracking: HistoryTracking | null | undefined): string {
  if (!tracking?.tracked) return "—";
  if (tracking.first_likely_human_open_at) return formatSendTime(tracking.first_likely_human_open_at);
  return tracking.first_open_at ? "Otomatik" : "Görülmedi";
}

/** The click cell: how many, or a dash for none or an untracked mail. */
export function clickedText(tracking: HistoryTracking | null | undefined): string {
  return tracking?.tracked && tracking.clicks ? formatCount(tracking.clicks) : "—";
}

const SKIP_REASON: ReadonlyArray<readonly [RegExp, string]> = [
  [/^suppressed:/, "Engellenen adres"],
  [/^preference: opted_out/, "Duyuruları almak istemiyor"],
  [/^preference: inactive/, "Hesap etkin değil"],
  [/^preference: unavailable/, "İletişim tercihi okunamadı"],
  [/^preference:/, "İletişim tercihi"],
  [/^reserved_domain:/, "Ayrılmış alan adı"],
  [/^cancelled/, "Gönderim iptal edildi"],
  [/^unsubscribe_missing/, "Çıkış bağlantısı yok"],
];

/**
 * Why a mail did not go, in a few words (a suppressed address with the
 * bounce's codes); null when its error is the relay's own reply.
 */
export function failureReason(error: string | null | undefined): string | null {
  const text = error?.trim();
  if (!text) return null;
  const reason = SKIP_REASON.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  const codes = /^suppressed:\s*(.+)$/.exec(text)?.[1]?.trim();
  return reason && codes ? `${reason} · ${codes}` : reason;
}

const TRACKING_SKIP: Readonly<Record<string, string>> = {
  not_allowed: "İzin yok",
  not_requested: "Takip istenmedi",
  not_delivered: "Posta gitmedi",
  tracking_closed: "Takip sonradan kapandı",
};

/**
 * Every fact of one mail, in the order its panel lists them: the send, the
 * times, the delivery, the openings and clicks. Only what the row has.
 */
export function historyFacts(item: HistoryItem): Array<readonly [string, string]> {
  const facts: Array<readonly [string, string]> = [];
  const send = item.send ?? null;
  const kind = sendKindLabel(send);
  facts.push(["Gönderim", kind ? `${sendName(send)} · ${kind}` : sendName(send)]);
  if (send?.mail_list_name?.trim()) facts.push(["Liste", send.mail_list_name.trim()]);
  if (send?.template_key?.trim()) facts.push(["Şablon kimliği", send.template_key.trim()]);
  if (send?.category?.trim()) facts.push(["Kategori", send.category.trim()]);
  if (item.queued_at) facts.push(["Sıraya alındı", formatSendTime(item.queued_at)]);
  if (item.sent_at) facts.push(["Gönderildi", formatSendTime(item.sent_at)]);
  if ((item.attempts ?? 0) > 1) facts.push(["Deneme", formatCount(item.attempts ?? 0)]);
  const reason = failureReason(item.error);
  if (item.skipped || reason) facts.push(["Neden", reason ?? "Gönderilmedi"]);
  if (item.undelivered) facts.push(["Not", "Gönderildi, ama adres yok diye geri döndü."]);
  if (item.suppressed_but_sent) facts.push(["Not", "Hesap postası: engellenen adrese yine de gitti."]);
  const tracking = item.tracking;
  if (tracking?.tracked) {
    facts.push(["Açılma", tracking.first_likely_human_open_at ? formatSendTime(tracking.first_likely_human_open_at) : tracking.first_open_at ? "Yalnız otomatik açılma" : "Açılma görülmedi"]);
    if (tracking.opens) facts.push(["Açılma sayısı", formatCount(tracking.opens)]);
    if (tracking.clicks) {
      const last = tracking.last_clicked_at ? ` · son: ${formatSendTime(tracking.last_clicked_at)}` : "";
      facts.push(["Tıklama", `${formatCount(tracking.clicks)}${last}`]);
    }
  } else if (tracking) {
    facts.push(["Takip", tracking.skip_reason ? (TRACKING_SKIP[tracking.skip_reason] ?? "Takip edilmedi") : "Takip edilmedi"]);
  }
  if (item.content === "deleted") facts.push(["İçerik", "Silindi"]);
  return facts;
}

/** Who the address belongs to as the newest mail named them; the address itself when none did. */
export function personName(items: readonly HistoryItem[], email: string): string {
  return items.find((item) => item.recipient_full_name?.trim())?.recipient_full_name?.trim() || normalizeAddress(email);
}

export const LAST_SEARCH_KEY = "notify.kisi-gecmisi";

type SearchStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The tab's storage, or null where it is blocked or there is no window. */
function tabStore(): SearchStore | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * The last address searched in this tab, so the back button from a send
 * returns to it. Kept for the tab only (sessionStorage), never in the address
 * bar, where it would reach the history and the server's logs; and kept with
 * the person who searched (their subject), so someone else signing in on the
 * same tab never reads it, nor is recorded as reading it.
 */
export function rememberSearch(sub: string | null | undefined, email: string | null, store: SearchStore | null = tabStore()): void {
  try {
    if (email && sub) store?.setItem(LAST_SEARCH_KEY, JSON.stringify({ sub, email }));
    else store?.removeItem(LAST_SEARCH_KEY);
  } catch {
    // Storage blocked: the search is simply not remembered.
  }
}

/** The address `sub` last searched in this tab; null for anyone else's, or a value that is not an address. */
export function recalledSearch(sub: string | null | undefined, store: SearchStore | null = tabStore()): string | null {
  if (!sub) return null;
  try {
    const saved: unknown = JSON.parse(store?.getItem(LAST_SEARCH_KEY) ?? "null");
    if (typeof saved !== "object" || saved === null) return null;
    const { sub: owner, email } = saved as { sub?: unknown; email?: unknown };
    return owner === sub && typeof email === "string" && addressProblem(email) === null ? email : null;
  } catch {
    return null;
  }
}

/** Forgets the tab's last search: at sign-out, before the session ends. */
export function forgetSearch(store: SearchStore | null = tabStore()): void {
  rememberSearch(null, null, store);
}

/**
 * The back button's way back from a send, without timing anything: before the
 * operator leaves for a send, the history entry they leave becomes
 * `/people?geri=1` (a flag, never the address). Going back lands on it and the
 * page asks about the remembered search once, then drops the flag. The menu,
 * a link or a reload of `/people` has no flag: an empty box, nothing asked.
 */
export const RETURN_PARAM = "geri";
export const RETURN_HREF = `${HISTORY_PATH}?${RETURN_PARAM}=1`;

/**
 * A link from elsewhere (an Engellenen adresler row, a send's recipient) to
 * the person's history: the address is kept for `sub` as their last search,
 * and the page opens with the same flag the back button uses, so it is asked
 * about once and the address never reaches the address bar. Null when there
 * is no one to keep it for or no address to ask about.
 */
export function openHistory(sub: string | null | undefined, email: string | null | undefined, store: SearchStore | null = tabStore()): string | null {
  if (!sub || !email || addressProblem(email) !== null) return null;
  rememberSearch(sub, normalizeAddress(email), store);
  return RETURN_HREF;
}

/** Whether this visit is the back button's return from a send, or a link's from elsewhere. */
export function isReturn(params: Pick<URLSearchParams, "get">): boolean {
  return params.get(RETURN_PARAM) === "1";
}
