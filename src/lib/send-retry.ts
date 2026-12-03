/**
 * Retrying a send's failures (hub ticket skymail-motor-ve-kutu 11;
 * skynotify-backend motor 04 and 05, docs/delivery-failures.md): why each
 * failed recipient did not get the mail, and "Başarısızları yeniden dene",
 * `POST /mail_tasks/{id}/retry-failed`.
 *
 * Only a temporary failure (`transient`) goes back. A mail that may already
 * have gone out (`uncertain`) goes back only when asked for apart, and only
 * by who oversees every send (skynotify:mails:approve, MK5): a second copy is
 * possible. The rest never goes back.
 *
 * Who may retry: the send's sender with skynotify:mails:write, and whoever
 * oversees every send (mails:approve; in transition announcements:send too),
 * as the backend checks.
 */
import { ROLE, hasAccess, hasRole } from "./access";
import type { ApiClient } from "./api/client";
import { asApiError } from "./api/errors";
import { ANNOUNCEMENTS_SEND_ROLE } from "./news-send";
import { formatCount, type RecipientRow, type Send } from "./sends";

export const FAILURE_CLASSES = ["transient", "permanent", "suppressed", "preference", "reserved", "render", "cancelled", "uncertain"] as const;

/** Why a failed recipient did not get the mail; null on a row that did not fail. */
export type FailureClass = (typeof FAILURE_CLASSES)[number];

/** A send's failed recipients by class (`GET /mail_tasks/{id}` `failures`): every class is there. */
export type FailureCounts = Readonly<Record<FailureClass, number>>;

/** Why a failed row stayed where it was after a retry: its class, or why a temporary failure could not go back. */
export type RetryLeftReason = Exclude<FailureClass, "transient"> | "content_gone" | "attachment_gone" | "exhausted";

export type RetryLeft = Readonly<Partial<Record<RetryLeftReason, number>>>;

/** `POST /mail_tasks/{id}/retry-failed`'s answer. */
export type RetryResult = Readonly<{ requeued: number; left: RetryLeft; round: number; paused: boolean }>;

export type RetryViewer = Readonly<{ roles: readonly string[]; sub: string | null | undefined }>;

/** A failed recipient's reason, in a few words. */
export const FAILURE_CLASS_LABEL: Readonly<Record<FailureClass, string>> = {
  transient: "Geçici hata",
  permanent: "Kalıcı ret",
  suppressed: "Engellenen adres",
  preference: "Almak istemiyor",
  reserved: "Örnek adres",
  render: "Oluşturulamadı",
  cancelled: "İptal",
  uncertain: "Gitmiş olabilir",
};

/** What stays, after a count: "3 kalıcı ret". */
const LEFT_TEXT: Readonly<Record<RetryLeftReason, string>> = {
  permanent: "kalıcı ret",
  suppressed: "engellenen adres",
  preference: "almak istemiyor",
  reserved: "örnek adres",
  render: "oluşturulamadı",
  cancelled: "iptal",
  uncertain: "gitmiş olabilir",
  content_gone: "içeriği silinmiş",
  attachment_gone: "eki silinmiş",
  exhausted: "deneme hakkı bitti",
};

const LEFT_ORDER: readonly RetryLeftReason[] = [
  "permanent",
  "suppressed",
  "preference",
  "reserved",
  "render",
  "cancelled",
  "uncertain",
  "content_gone",
  "attachment_gone",
  "exhausted",
];

/** Whether the viewer may retry this send's failures at all, whatever it holds. */
export function mayRetry(send: Pick<Send, "sent_by">, viewer: RetryViewer): boolean {
  if (hasRole(viewer.roles, ROLE.mailsApprove)) return true;
  if (hasAccess(viewer.roles) && viewer.roles.includes(ANNOUNCEMENTS_SEND_ROLE)) return true;
  return hasRole(viewer.roles, ROLE.mailsWrite) && !!viewer.sub && send.sent_by === viewer.sub;
}

/** The send's uncertain rows (it may have gone out); 0 from a backend before motor 04. */
export function uncertainCount(send: Pick<Send, "uncertain" | "failures">): number {
  return send.uncertain ?? send.failures?.uncertain ?? 0;
}

/**
 * The uncertain rows a retry with them would put back now
 * (`retryable_uncertain`, skynotify-backend #166; 0 when it would be
 * refused). A backend before it does not say: every uncertain row is offered,
 * as before.
 */
export function retryableUncertain(send: Pick<Send, "uncertain" | "failures" | "retryable_uncertain">): number {
  return send.retryable_uncertain ?? uncertainCount(send);
}

/** Whether the dialog offers the uncertain rows: only to who oversees every send, and only when some would go back. */
export function offersUncertain(send: Pick<Send, "uncertain" | "failures" | "retryable_uncertain">, roles: readonly string[]): boolean {
  return hasRole(roles, ROLE.mailsApprove) && retryableUncertain(send) > 0;
}

type ButtonSend = Pick<Send, "sent_by" | "retryable" | "retryable_uncertain" | "uncertain" | "failures">;

/**
 * The button, or null when it is not shown. "Başarısızları yeniden dene (N)",
 * N the rows a retry would put back now, uncertain ones not counted, to who
 * may retry while N > 0. To who oversees every send, a send with only
 * uncertain rows left to retry shows "Gitmiş olabilecekleri yeniden dene (M)"
 * — only when the backend says how many would go back (`retryable_uncertain`):
 * from one before it, the uncertain rows go only with others, as before.
 */
export function retryButton(send: ButtonSend, viewer: RetryViewer): { label: string; onlyUncertain: boolean } | null {
  if (!mayRetry(send, viewer)) return null;
  const count = send.retryable ?? 0;
  if (count > 0) return { label: `Başarısızları yeniden dene (${formatCount(count)})`, onlyUncertain: false };
  const uncertain = send.retryable_uncertain ?? 0;
  if (uncertain > 0 && hasRole(viewer.roles, ROLE.mailsApprove)) {
    return { label: `Gitmiş olabilecekleri yeniden dene (${formatCount(uncertain)})`, onlyUncertain: true };
  }
  return null;
}

/** "3 kalıcı ret · 1 engellenen adres"; empty when nothing stays. */
export function leftText(left: RetryLeft): string {
  return LEFT_ORDER.filter((reason) => (left[reason] ?? 0) > 0)
    .map((reason) => `${formatCount(left[reason] ?? 0)} ${LEFT_TEXT[reason]}`)
    .join(" · ");
}

/**
 * What the dialog says before the retry: how many go back, and what stays,
 * from the send's failures. A temporary failure the retry cannot put back
 * (tried by hand three times, its content or attachment gone) reads as
 * "deneme hakkı bitti", as the answer's `exhausted` does: which of these it
 * is, only the answer tells.
 */
export function retryPlan(send: Pick<Send, "retryable" | "retryable_uncertain" | "failures" | "uncertain">, withUncertain: boolean): { count: number; stays: string } {
  const failures = send.failures;
  const retryable = send.retryable ?? 0;
  const uncertainBack = withUncertain ? retryableUncertain(send) : 0;
  const count = retryable + uncertainBack;
  const parts: string[] = [];
  if (failures) {
    for (const reason of LEFT_ORDER) {
      if (reason === "uncertain" || !(FAILURE_CLASSES as readonly string[]).includes(reason)) continue;
      const value = failures[reason as FailureClass] ?? 0;
      if (value > 0) parts.push(`${formatCount(value)} ${LEFT_TEXT[reason]}`);
    }
  }
  const uncertainStays = Math.max(0, uncertainCount(send) - uncertainBack);
  if (uncertainStays > 0) parts.push(`${formatCount(uncertainStays)} ${LEFT_TEXT.uncertain}`);
  const spent = Math.max(0, (failures?.transient ?? 0) - retryable);
  if (spent > 0) parts.push(`${formatCount(spent)} ${LEFT_TEXT.exhausted}`);
  return { count, stays: parts.join(" · ") };
}

/** The notice after a retry. */
export function retryResultText(result: RetryResult): string {
  const parts = [`${formatCount(result.requeued)} alıcı yeniden sıraya alındı.`];
  const stays = leftText(result.left);
  if (stays) parts.push(`Denenmeyen: ${stays}.`);
  if (result.paused) parts.push("Gönderim duraklatılmış; sürdürünce gider.");
  return parts.join(" ");
}

export function retryFailed(api: ApiClient, id: string, includeUncertain: boolean): Promise<RetryResult> {
  return api.post<RetryResult>(`/mail_tasks/${encodeURIComponent(id)}/retry-failed`, { include_uncertain: includeUncertain });
}

/** What a refused retry says: the retry's own words where the pause and cancel's would mislead. */
export function retryErrorText(error: unknown): string {
  const failure = asApiError(error);
  switch (failure.code) {
    case "mail_task.nothing_to_retry": {
      const stays = leftText((failure.params?.left ?? {}) as RetryLeft);
      return stays ? `${failure.message} Denenmeyen: ${stays}.` : failure.message;
    }
    case "mail_task.cancelled":
      return "Gönderim iptal edildi; yeniden denenemez.";
    case "mail_task.not_bulk":
      return "Tekil posta yeniden denenemez.";
    default:
      return failure.message;
  }
}

export type RowBadge = Readonly<{ key: string; label: string; tone: "danger" | "warning" | "neutral" }>;

const CLASS_TONE: Readonly<Record<FailureClass, RowBadge["tone"]>> = {
  transient: "warning",
  permanent: "danger",
  suppressed: "neutral",
  preference: "neutral",
  reserved: "neutral",
  render: "danger",
  cancelled: "neutral",
  uncertain: "warning",
};

function asFailureClass(value: string | null | undefined): FailureClass | null {
  return FAILURE_CLASSES.find((name) => name === value) ?? null;
}

/** A recipient row's reason and how often it was retried by hand, as badges; none for a row with neither. */
export function rowRetryBadges(row: Pick<RecipientRow, "failure_class" | "manual_retries">): RowBadge[] {
  const badges: RowBadge[] = [];
  const failure = asFailureClass(row.failure_class);
  if (failure) badges.push({ key: "class", label: FAILURE_CLASS_LABEL[failure], tone: CLASS_TONE[failure] });
  if ((row.manual_retries ?? 0) > 0) badges.push({ key: "retries", label: `Yeniden denendi (${formatCount(row.manual_retries ?? 0)})`, tone: "neutral" });
  return badges;
}

/** A failed row's reason for its panel; null for a row without one. */
export function failureClassLabel(value: string | null | undefined): string | null {
  const failure = asFailureClass(value);
  return failure ? FAILURE_CLASS_LABEL[failure] : null;
}
