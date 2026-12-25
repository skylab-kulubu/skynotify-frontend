/**
 * A News send as its page shows it (skynotify-backend
 * docs/gonderim-kaynaklari.md): the record it was made of and its version,
 * who it went to, the record's other sends, and "Eksik kalanlara gönder",
 * `POST /news_sends/{id}/resend-missing`.
 *
 * The extra send carries the first one's content, whatever the record says
 * now, to who never got the record. The backend picks them when asked: no
 * number is known before. A temporary failure the send can still retry is
 * not among them. Only a direct sender (`news.send`: ADMIN and YK) makes one,
 * of a send with nothing left to go out and its content still kept.
 */
import type { Can } from "./access";
import type { ApiClient, ApiPage } from "./api/client";
import { asApiError } from "./api/errors";
import type { NewsSendResult } from "./news-send";
import { neverWentOut } from "./send-schedule";
import { audienceLabel, formatCount, sendVariables, type AudienceLabel, type Send } from "./sends";

/** `handlers.SendSource`: the News record a send was made of. */
export type NewsSource = Readonly<{
  kind: "news";
  /** `news:<slug>`: the send list's `source` filter. */
  ref: string;
  slug: string;
  /** The record's version the mail was made of. */
  version: number;
  /** The record's version now: only on a send's own page, and only while the record is published. */
  current_version?: number | null;
  /** What the CMS says of the record now: only on a send's own page. `unavailable`: it did not answer. */
  current_state?: "published" | "not_published" | "unavailable" | null;
  /** The record has another version now; a scheduled send still goes as it was scheduled. Only on a send's own page. */
  changed?: boolean;
  audience_type: "members" | "teams";
  /** The teams' Keycloak group paths; empty for members. */
  teams: readonly string[];
  /** On an extra send, the send it completes. */
  resend_of?: string | null;
}>;

/** The most names a News send's audience is given by; the rest are counted. */
const TEAMS_NAMED = 3;

function newsAudienceName({ audience_type, teams }: NewsSource): string {
  if (audience_type !== "teams") return "Tüm üyeler";
  const names = teams.map((path) => path.split("/").filter(Boolean).at(-1) ?? path);
  const more = names.length - TEAMS_NAMED;
  return more > 0 ? `${names.slice(0, TEAMS_NAMED).join(", ")} +${formatCount(more)} ekip` : names.join(", ") || "Ekipler";
}

/**
 * Who a send went to. The API gives a News send's audience as a single
 * mail's, its first recipient: its source names who it was for.
 */
export function sendAudienceLabel(send: Pick<Send, "audience" | "source">): AudienceLabel {
  if (!send.source) return audienceLabel(send.audience);
  return { kind: "list", name: newsAudienceName(send.source), detail: null, listId: null };
}

/** The record's title as the mail had it; null once the send's content is gone. */
export function newsTitle(send: Pick<Send, "body_variables">): string | null {
  const title = sendVariables(send)?.Title;
  return typeof title === "string" && title.trim() ? title.trim() : null;
}

/** "v3 gönderildi · kayıt şimdi v4"; only what was sent while the record has not changed, or the CMS did not answer. */
export function newsVersionText({ version, current_version: current, current_state: state }: NewsSource): string {
  const sent = `v${version} gönderildi`;
  if (state === "not_published") return `${sent} · kayıt yayında değil`;
  return typeof current === "number" && current !== version ? `${sent} · kayıt şimdi v${current}` : sent;
}

/** The record's sends and extra sends, newest first: as many as one page of the API holds. */
export function fetchNewsSends(api: ApiClient, ref: string, signal?: AbortSignal): Promise<ApiPage<Send>> {
  return api.getPage<Send>("/mail_tasks", { query: { source: ref, _start: 0, _end: 100 }, signal });
}

// ---------------------------------------------------------------------------
// Eksik kalanlara gönder

/** Whether the send's page offers "Eksik kalanlara gönder" to the viewer. */
export function offersResend(send: Pick<Send, "source" | "content_access" | "schedule" | "recipient_counts">, can: Can): boolean {
  if (!can["news.send"] || !send.source || neverWentOut(send)) return false;
  return send.content_access === "available" && send.recipient_counts.pending + send.recipient_counts.processing === 0;
}

/** What the dialog says before it: who gets the mail, and what may surprise. */
export function resendPlan(send: Pick<Send, "source" | "retryable">): string[] {
  const lines = ["Haberi hiç almamış olanlara gider."];
  const { source } = send;
  if (source?.current_state === "not_published") lines.push(`Kayıt artık yayında değil. Giden sürüm: v${source.version}.`);
  else if (source && typeof source.current_version === "number" && source.current_version !== source.version) {
    lines.push(`Kayıt şimdi v${source.current_version}. Giden sürüm: v${source.version}.`);
  }
  const retryable = send.retryable ?? 0;
  if (retryable > 0) lines.push(`Başarısız ${formatCount(retryable)} alıcı dahil değil; onları yeniden dene.`);
  return lines;
}

export function resendMissing(api: ApiClient, id: string): Promise<NewsSendResult> {
  return api.post<NewsSendResult>(`/news_sends/${encodeURIComponent(id)}/resend-missing`);
}

/** The notice on the extra send's page. */
export function resendResultText({ queued, failed }: Pick<NewsSendResult, "queued" | "failed">): string {
  const parts = [queued > 0 ? `Eksik kalan ${formatCount(queued)} alıcı sıraya alındı.` : "Ek gönderim oluşturuldu."];
  if (failed > 0) parts.push(`${formatCount(failed)} alıcıya posta gidemiyor.`);
  return parts.join(" ");
}

/** What a refused resend says, and the send that is in its way, if the API names another one. */
export function resendRefusal(error: unknown): { text: string; openId: string | null } {
  const { code, message, params } = asApiError(error);
  if (code === "news_send.no_recipients") {
    const failed = typeof params?.failed === "number" ? params.failed : 0;
    return { text: failed > 0 ? `Eksik kalan ${formatCount(failed)} alıcının hiçbirine posta gidemiyor.` : "Eksik kalan alıcı yok.", openId: null };
  }
  if (code === "news_send.team_unknown") return { text: "Kitledeki ekiplerden biri artık yok.", openId: null };
  return { text: message, openId: code === "news_send.resend_open" && typeof params?.task_id === "string" ? params.task_id : null };
}
