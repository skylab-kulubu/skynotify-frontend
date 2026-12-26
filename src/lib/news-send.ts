/**
 * "Haberden gönder": a published News record of inscribed mailed to everyone
 * registered, to the members of the membership year or to some teams, through skynotify-backend's /news_sends routes (tickets 06
 * and 07).
 *
 * The panel, the site and SkyNotify's own "Yeni gönderim" open the same form:
 * `/mail-tasks/create?source=news&slug=<slug>`. The backend reads the record,
 * renders the club.news template, asks core who it reaches and queues it; the
 * form only says which record, to whom, how, and shows what would go out.
 * Only a direct sender (`news.send`: ADMIN and YK) sends at once;
 * `news.prepare` may prepare one (preview, test mail, count). Mail onayı for news sends comes
 * with a later backend version.
 */
import type { Can } from "./access";
import type { ApiClient } from "./api/client";
import { asApiError, type ApiError } from "./api/errors";
import { checkedDelivery, type DeliveryInput, type DeliveryProblems } from "./mail-approvals/plan";
import type { ListRow } from "./mailing-lists";
import { inboxProblem, type InboxCounts } from "./send-channels";
import type { NewsAudienceType, NewsYear } from "./news-audience";
import { MAIL_ALONE, deliveryFields, type DeliveryFields } from "./send-form/delivery";
import { scheduleRefusal, unanswered } from "./send-schedule";
import { SEND_LIST_PATH, formatCount } from "./sends";
import { COMMERCIAL_STATEMENT } from "./send-form/purpose";

export const NEWS_SLUG_MAX = 200;
export const NEWS_SUBJECT_MAX = 200;
export const NEWS_PREHEADER_MAX = 300;
export const NEWS_TEAMS_MAX = 32;

export type NewsFormat = "full" | "summary";

export type NewsDraft = Readonly<{
  slug: string;
  /** `type` is null until the sender picks one: a mail to the wrong people cannot be taken back. `year` is the one `year_members` was picked for. */
  audience: Readonly<{ type: NewsAudienceType | null; teams: readonly string[]; year?: NewsYear }>;
  format: NewsFormat;
  /** Empty: the record's title (a duyuru's after "Duyuru: "). */
  subject: string;
  /** Empty: the record's summary. */
  preheader: string;
  /** The sender's statement that the mail's main purpose is not promotion (COMMERCIAL_STATEMENT). */
  statement: boolean;
  tracking: boolean;
  /** By mail, to the in-app inbox, or both. An inbox text left empty is the record's own: its title, summary and address. */
  delivery: DeliveryInput;
}>;

export function emptyNewsDraft(slug: string): NewsDraft {
  return { slug, audience: { type: null, teams: [] }, format: "full", subject: "", preheader: "", statement: false, tracking: false, delivery: MAIL_ALONE };
}

/** `requests.NewsSendAudience`. */
type NewsAudience = Readonly<{ type: NewsAudienceType; teams: string[]; season_id?: string }>;

/** `requests.SendNews`, but for where it goes (delivery.ts deliveryFields): the preview and the test are the mail alone. */
export type NewsSendRequest = Readonly<{
  slug: string;
  audience: NewsAudience;
  format: NewsFormat;
  subject: string;
  preheader: string;
  commercial_content_absent: boolean;
  tracking: boolean;
}>;

/** `handlers.NewsSendAvailability`. */
export type NewsAvailability = Readonly<{
  available: boolean;
  read_more: "home" | "pages";
  /** A News send may go to the inbox, and may be scheduled; absent from a backend that does neither. */
  inbox_available?: boolean;
  schedule_available?: boolean;
}>;

/** `mailer.Rendered`: the mail as the send would queue it, for the caller as its reader. */
export type RenderedNewsMail = Readonly<{
  subject: string;
  /** The subject came out empty; absent from a backend that does not say. */
  subject_empty?: boolean;
  plain_text: string;
  html: string;
}>;

export type NewsSendSource = Readonly<{ ref: string; slug: string; version: number; kind: "haber" | "duyuru" }>;

export type NewsSendCounts = Readonly<{
  members: number;
  followers: number;
  /** This year's members with no account yet, mailed at the address they gave: in total, not in members. Absent from an older backend. */
  without_account?: number;
  total: number;
  already_received: number;
  skipped: Readonly<{
    not_member: number;
    not_visible: number;
    disabled: number;
    no_email: number;
    unverified: number;
    opted_out: number;
    duplicate_email: number;
    no_unsubscribe_url: number;
    /** Members of the year with no account yet whom an older core leaves out; 0 with one that has them mailed. */
    no_account?: number;
  }>;
  /** The year whose members were counted; only with `year_members`. */
  year?: NewsYear | null;
}>;

/** `handlers.NewsSendCount`. */
export type NewsSendCount = Readonly<{
  counts: NewsSendCounts;
  /** The send of this record to this audience, gone or waiting for its time, when there is one: sending again is refused. */
  already_sent_task_id: string | null;
  source: NewsSendSource;
  /** How many inbox items it would write; null or absent when it was not counted. */
  inbox?: number | null;
}>;

/** `handlers.NewsSendResult`. */
export type NewsSendResult = Readonly<{ id: string; source: NewsSendSource; queued: number; failed: number; counts: NewsSendCounts; inbox_counts?: InboxCounts | null }>;

/** The send form opened on a News record: the address the panel and the site link to. */
export function newsSendHref(slug: string): string {
  return `${SEND_LIST_PATH}/create?${new URLSearchParams({ source: "news", slug })}`;
}

/**
 * The record an address asks to mail: null when the address is not a News
 * send's; an empty slug asks for one to be typed in.
 */
export function readNewsSendQuery(params: URLSearchParams): { slug: string } | { problem: string } | null {
  if (params.get("source") !== "news") return null;
  const slug = params.get("slug")?.trim() ?? "";
  if (slug.length > NEWS_SLUG_MAX) return { problem: `Haber adresi (slug) en çok ${NEWS_SLUG_MAX} karakter olabilir.` };
  return { slug };
}

export function newsAccess(can: Can): { prepare: boolean; send: boolean } {
  return { prepare: can["news.prepare"], send: can["news.send"] };
}

/** Null until one is picked whole: `year_members` with its year. */
function audienceOf({ audience: { type, teams, year } }: Pick<NewsDraft, "audience">): NewsAudience | null {
  if (type === "teams") return { type, teams: [...teams] };
  if (type === "year_members") return year ? { type, teams: [], season_id: year.season_id } : null;
  return type && { type, teams: [] };
}

/** Whether the audience is picked: teams need one of them. */
export const audiencePicked = (draft: Pick<NewsDraft, "audience">) => {
  const audience = audienceOf(draft);
  return audience !== null && (audience.type !== "teams" || audience.teams.length > 0);
};

/** Never of a draft with no audience: nobody is written to that the sender did not pick. */
export function newsSendRequest(draft: NewsDraft): NewsSendRequest {
  const audience = audienceOf(draft);
  if (!audience) throw new Error("Kitle seçilmedi.");
  return {
    slug: draft.slug.trim(),
    audience,
    format: draft.format,
    subject: draft.subject.trim(),
    preheader: draft.preheader.trim(),
    commercial_content_absent: draft.statement,
    tracking: draft.tracking,
  };
}

type NewsCountRequest = Pick<NewsSendRequest, "slug" | "audience"> & Partial<Pick<DeliveryFields, "channels">>;

/** Null while no audience is picked: there is nobody to count. */
export function newsCountRequest(draft: NewsDraft): NewsCountRequest | null {
  const audience = audienceOf(draft);
  const { channels } = deliveryFields(draft.delivery);
  return audiencePicked(draft) && audience ? { slug: draft.slug.trim(), audience, ...(channels ? { channels } : {}) } : null;
}

export function fetchNewsAvailability(api: ApiClient, signal?: AbortSignal): Promise<NewsAvailability> {
  return api.get<NewsAvailability>("/news_sends/availability", { signal });
}

export function previewNewsMail(api: ApiClient, draft: NewsDraft, signal?: AbortSignal): Promise<RenderedNewsMail> {
  // The record is shown before the audience is picked: the mail then says why everyone registered gets it.
  const shown = audienceOf(draft) ? draft : { ...draft, audience: { type: "members" as const, teams: [] } };
  return api.post<RenderedNewsMail>("/news_sends/preview", newsSendRequest(shown), { signal });
}

export async function fetchNewsCount(api: ApiClient, draft: NewsDraft, signal?: AbortSignal): Promise<NewsSendCount | null> {
  const request = newsCountRequest(draft);
  return request && api.post<NewsSendCount>("/news_sends/count", request, { signal });
}

/**
 * The membership year whose members the record may go to: the one core counts
 * now. Null when there is none to offer: no year is open, or SkyNotify does
 * not know the audience. Throws when it could not be read, to be asked again.
 */
export async function fetchNewsYear(api: ApiClient, slug: string, signal?: AbortSignal): Promise<NewsYear | null> {
  try {
    const { counts } = await api.post<NewsSendCount>("/news_sends/count", { slug: slug.trim(), audience: { type: "year_members", teams: [] } }, { signal });
    return counts.year?.season_id && counts.year.label ? counts.year : null;
  } catch (error) {
    const { status, code } = asApiError(error);
    const unread = status === 0 || status === 429 || (status >= 500 && code !== "news_send.not_enabled");
    if (signal?.aborted || unread) throw error;
    return null;
  }
}

/** Whether the year picked is over, or not the open one any more: another audience is to be picked. */
export const yearGone = ({ code }: Pick<ApiError, "code">) => code === "news_send.year_changed" || code === "news_send.year_not_set";

export function testNewsMail(api: ApiClient, draft: NewsDraft): Promise<{ id: string }> {
  return api.post<{ id: string }>("/news_sends/test", newsSendRequest(draft));
}

export function sendNews(api: ApiClient, draft: NewsDraft): Promise<NewsSendResult> {
  return api.post<NewsSendResult>("/news_sends", { ...newsSendRequest(draft), ...deliveryFields(draft.delivery) });
}

/**
 * Sends it at `at`, never now. The record goes in the version scheduled: a later one is taken on the send's page
 * (SourceChanged), or by itself once core approves it for the same audience; from then on only the time changes.
 * Only the audience is read again at its time.
 */
export function scheduleNews(api: ApiClient, draft: NewsDraft, at: string): Promise<{ id: string }> {
  return api.post<{ id: string }>("/news_sends/scheduled", { ...newsSendRequest(draft), ...deliveryFields(draft.delivery), scheduled_at: at });
}

/** Whether core approved what a News send mails: then only its time can be changed (409 schedule.approved). */
export async function fetchNewsApproved(api: ApiClient, id: string, signal?: AbortSignal): Promise<boolean> {
  const { approval } = await api.get<{ approval?: unknown }>(`/news_sends/${encodeURIComponent(id)}`, { signal });
  return Boolean(approval);
}

/** Why it did not go, or may have. The server sends a record to an audience once, so asking again is safe. */
export function newsFailure(error: ApiError): string {
  if (error.code === "send.inbox_invalid") return inboxProblem(error);
  // A failure the API names left nothing behind, whatever its status.
  const named = error.code.startsWith("news_send.") || error.code === "mail_task.preference_unavailable";
  const cause = named ? null : unanswered(error);
  return cause ? `${cause} Gönderilmiş ya da zamanlanmış olabilir. Yeniden denersen ikinci kez gitmez.` : scheduleRefusal(error);
}

/** What became of a News send, for its page. */
export function newsSentText({ queued, counts, inbox_counts }: NewsSendResult, { email }: Pick<DeliveryInput, "email">): string {
  const mail = email
    ? `Haber ${formatCount(queued)} alıcıya gönderilmek üzere kuyruğa alındı.${counts.already_received > 0 ? ` Daha önce alan ${formatCount(counts.already_received)} kişi atlandı.` : ""}`
    : null;
  const inbox = inbox_counts ? `${email ? "" : "Haber "}${formatCount(inbox_counts.written)} kişinin kutusuna yazıldı.` : null;
  return [mail, inbox].filter(Boolean).join(" ") || "Haber gönderildi.";
}

/** A team: a Keycloak group under /UYELER, as the mailing list routes list it. */
export const TEAM_ROOT = "/UYELER/";

/**
 * The teams to pick from: the Keycloak groups among the mailing lists whose
 * path is under /UYELER (core refuses any other, news_send.team_unknown).
 * A team's sub-teams and followers come with it (core).
 */
export function teamOptions(lists: readonly ListRow[]): Array<{ value: string; label: string; hint: string }> {
  return lists
    .filter((list) => list.external && list.groupPath?.startsWith(TEAM_ROOT))
    .map((list) => ({ value: list.id, label: list.name, hint: list.groupPath ?? "" }));
}

/** The links a rendered mail carries, each once, in the order they appear: the review lists them. */
export function mailLinks(html: string): string[] {
  const links = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const href = (match[1] ?? match[2] ?? "").replace(/&amp;/g, "&").trim();
    if (href) links.add(href);
  }
  return [...links];
}

export type CountPart = Readonly<{ key: string; label: string; value: number }>;

/**
 * The live count's breakdown: who it reaches (members, followers) and who it
 * leaves out. The ticket's five are always shown; the rest only when not 0.
 */
export function countParts(count: NewsSendCount, audience: NewsAudienceType | null = null): CountPart[] {
  const { counts } = count;
  const always: CountPart[] = [
    { key: "members", label: audience === "members" ? "Kayıtlı kişiler" : (counts.without_account ?? 0) > 0 ? "Hesabı olan üyeler" : "Üyeler", value: counts.members },
    { key: "followers", label: "Takipçiler", value: counts.followers },
    { key: "opted_out", label: "Tercihi kapalı", value: counts.skipped.opted_out },
    { key: "not_visible", label: "Görünürlük dışı", value: counts.skipped.not_visible },
    { key: "already_received", label: "Zaten aldı", value: counts.already_received },
  ];
  const others: CountPart[] = [
    { key: "unverified", label: "Doğrulanmamış", value: counts.skipped.unverified },
    { key: "disabled", label: "Devre dışı", value: counts.skipped.disabled },
    { key: "no_email", label: "Adresi yok", value: counts.skipped.no_email },
    // Of teams: who follows one without being in any.
    { key: "not_member", label: audience === "teams" ? "Ekipte değil" : "Üye değil", value: counts.skipped.not_member },
    { key: "duplicate_email", label: "Aynı adres", value: counts.skipped.duplicate_email },
  ];
  return [...always, ...others.filter((part) => part.value > 0)];
}

/**
 * This year's members who have no account yet, told apart from the rest of the
 * audience; null for none of them. `lead` says it with the count, as the panel
 * does. Once some got the mail already the count is of who is left, which the
 * backend does not split: `lead` is null and `audience` splits the whole.
 */
export function withoutAccountText({ counts }: Pick<NewsSendCount, "counts">): Readonly<{ lead: string | null; audience: string | null }> | null {
  const without = counts.without_account ?? 0;
  if (without === 0) return null;
  const split = `${formatCount(counts.total - without)} hesabı olan, ${formatCount(without)} hesabını açmamış üye`;
  return counts.already_received > 0 ? { lead: null, audience: `Kitle: ${split}` } : { lead: `${formatCount(counts.total)} kişi: ${split}`, audience: null };
}

/**
 * Who paid but is not written to, having no account; null for none. Only an
 * older core leaves them out, and SkyNotify sends `without_account` (0) with
 * that one too, so the field's presence says nothing.
 */
export function noAccountNote({ counts }: Pick<NewsSendCount, "counts">): string | null {
  const missing = counts.skipped.no_account ?? 0;
  return missing > 0 ? `${formatCount(missing)} üye hesabını açmadığı için almayacak.` : null;
}

/**
 * count, when it was counted for draft's record and audience (counted is the
 * draft it was asked for); null while it is an older audience's, so a send
 * never goes on the number of the audience just changed.
 */
export function countFor(draft: NewsDraft, counted: NewsDraft, count: NewsSendCount | null): NewsSendCount | null {
  return JSON.stringify(newsCountRequest(draft)) === JSON.stringify(newsCountRequest(counted)) ? count : null;
}

/** How many it reaches by mail: those who got it already are left out. */
export const mailReach = ({ counts }: Pick<NewsSendCount, "counts">) => Math.max(counts.total - counts.already_received, 0);

/** What is wrong with its channels and the inbox text; null for nothing. An empty text is the record's own. */
export function newsDeliveryProblems(delivery: DeliveryInput): DeliveryProblems | null {
  const checked = checkedDelivery({ ...delivery, title: delivery.title.trim() || "-" });
  return checked.ok ? null : checked.problems;
}

export const PICK_AUDIENCE = "Kitle seç.";

/** What stops "Şimdi gönder", in the order the form reads; empty when nothing does. */
export function sendProblems(draft: NewsDraft, count: NewsSendCount | null, { schedules = false }: { schedules?: boolean } = {}): string[] {
  const problems: string[] = [];
  const { email, inbox } = draft.delivery;
  if (draft.audience.type === "teams") {
    if (draft.audience.teams.length === 0) problems.push("Ekiplere gönderimde en az bir ekip seç.");
    else if (draft.audience.teams.length > NEWS_TEAMS_MAX) problems.push(`Bir gönderimde en çok ${NEWS_TEAMS_MAX} ekip seçilebilir.`);
  } else if (!audiencePicked(draft)) problems.push(PICK_AUDIENCE);
  problems.push(...Object.values(newsDeliveryProblems(draft.delivery) ?? {}));
  if (email && draft.subject.trim().length > NEWS_SUBJECT_MAX) problems.push(`Konu en çok ${NEWS_SUBJECT_MAX} karakter olabilir.`);
  if (email && draft.preheader.trim().length > NEWS_PREHEADER_MAX) problems.push(`Önizleme metni en çok ${NEWS_PREHEADER_MAX} karakter olabilir.`);
  if (!draft.statement) problems.push(`Beyan kutusunu işaretle: “${COMMERCIAL_STATEMENT}”`);
  if (!count) {
    if (audiencePicked(draft)) problems.push("Alıcı sayısı henüz gelmedi.");
  } else if (count.already_sent_task_id) problems.push(`Bu haber bu kitleye zaten gönderildi${schedules ? " ya da zamanlandı" : ""}.`);
  else if (!(email && mailReach(count) > 0) && !(inbox && count.inbox !== 0)) problems.push("Bu kitlede gönderilecek kimse yok.");
  return problems;
}
