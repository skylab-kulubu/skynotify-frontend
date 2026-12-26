/**
 * A send's history (skynotify-backend B3, `GET /mail_tasks/{id}/events`):
 * what happened to it, oldest first, who did it and the numbers each step
 * tells. The send's page shows it on its Geçmiş tab. Whoever reads sends
 * (skynotify:mails:read) reads every send's history.
 */
import type { ApiClient } from "./api/client";
import { ApiError } from "./api/errors";
import { formatClubTime } from "./format";
import { eventLabel as approvalEventLabel, type ApprovalEventKind } from "./mail-approvals/approvals";
import { ERASED_PERSON, isErasedSubject } from "./people";
import { scheduleReason } from "./send-schedule";
import { formatCount } from "./sends";

export type SendEventKind =
  | `approval_${ApprovalEventKind}`
  | "created"
  | "queued"
  | "paused"
  | "resumed"
  | "retried"
  | "cancelled"
  | "finished"
  | "bounced"
  | "retry_requested"
  | "scheduled"
  | "rescheduled"
  | "schedule_failed"
  | "fired";

/** Who did it: a person, a service account's token, or Notify itself. */
export type SendEventActor = Readonly<{
  kind: "person" | "service" | "system";
  sub?: string | null;
  /** "Silinmiş kullanıcı" for an erased account; null when Keycloak did not answer in time. */
  name?: string | null;
  deleted?: boolean;
}>;

/** The numbers an event tells; only the ones that apply are there. */
export type SendEventCounts = Readonly<
  Partial<Record<"recipients" | "sent" | "failed" | "skipped" | "cancelled" | "retries" | "bounced" | "requeued", number>>
>;

export type SendEvent = Readonly<{
  kind: SendEventKind;
  at: string;
  /** retried: the last retry of the hour. */
  until?: string | null;
  /** Null for what Notify did by itself (queued, retried, finished, bounced, fired, schedule_failed, a pause by the failure rate). */
  actor?: SendEventActor | null;
  /** retry_requested: `with_uncertain` when the mails that may have gone out were retried too. schedule_failed: why (send-schedule.ts scheduleReason). */
  reason?: string | null;
  /** scheduled, rescheduled: the time it was given. */
  scheduled_at?: string | null;
  /** An approval event's note, or a rejection's reason. */
  note?: string | null;
  approval_id?: string | null;
  counts?: SendEventCounts | null;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchSendEvents(api: ApiClient, id: string, signal?: AbortSignal): Promise<SendEvent[]> {
  if (!UUID.test(id)) throw new ApiError(404, "server.not_found");
  const events = await api.get<SendEvent[] | null>(`/mail_tasks/${id}/events`, { signal });
  return events ?? [];
}

/** Who did it: their name, Silinmiş kullanıcı once erased, Notify for Notify. */
export function actorName(actor: SendEventActor | null | undefined): string {
  if (!actor || actor.kind === "system") return "Notify";
  if (actor.deleted || isErasedSubject(actor.sub)) return ERASED_PERSON;
  return actor.name?.trim() || "Adı bilinmiyor";
}

/** What a person (or a service) did, after their name. */
const DONE_BY: Partial<Record<SendEventKind, string>> = {
  created: "oluşturdu",
  paused: "duraklattı",
  resumed: "sürdürdü",
  cancelled: "kalanları iptal etti",
  retry_requested: "başarısızları yeniden denedi",
  scheduled: "zamanladı",
  rescheduled: "değiştirdi",
};

/** What happened by itself. */
const HAPPENED: Partial<Record<SendEventKind, string>> = {
  created: "Oluşturuldu",
  queued: "Sıraya alındı",
  paused: "Duraklatıldı",
  resumed: "Sürdürüldü",
  retried: "Yeniden denendi",
  cancelled: "Kalanlar iptal edildi",
  finished: "Bitti",
  bounced: "Geri döndü",
  retry_requested: "Başarısızlar yeniden denendi",
  scheduled: "Zamanlandı",
  rescheduled: "Değiştirildi",
  schedule_failed: "Başlatılamadı",
  fired: "Zamanı geldi, sıraya alındı",
};

/**
 * The event's line: who (null when Notify did it by itself) and what. An
 * approval event reads as the request's history does on its own page;
 * `waited`: the approval was for a time of its own (waitedAfterApproval).
 */
export function eventLine(event: SendEvent, { waited = false }: { waited?: boolean } = {}): { who: string | null; what: string } {
  if (event.kind.startsWith("approval_")) {
    const kind = event.kind.slice("approval_".length) as ApprovalEventKind;
    const label = approvalEventLabel({ kind }, { waits: waited });
    return event.actor && kind !== "dropped" ? { who: actorName(event.actor), what: label.toLocaleLowerCase("tr-TR") } : { who: null, what: label };
  }
  if (event.kind === "paused" && event.reason === "failure_rate") {
    return { who: null, what: "Hatalar çoğaldı, kendiliğinden duraklatıldı" };
  }
  if (event.kind === "retry_requested" && event.reason === "with_uncertain") {
    const what = "gitmiş olabilecekler dahil başarısızları yeniden denedi";
    return event.actor ? { who: actorName(event.actor), what } : { who: null, what: "Gitmiş olabilecekler dahil başarısızlar yeniden denendi" };
  }
  const byWhom = DONE_BY[event.kind];
  if (event.actor && byWhom) return { who: actorName(event.actor), what: byWhom };
  return { who: null, what: HAPPENED[event.kind] ?? event.kind };
}

/** Whether the send's approval did not send it: it went out, was given up or cancelled at a step of its own. */
export function waitedAfterApproval(events: readonly Pick<SendEvent, "kind">[]): boolean {
  return events.some(({ kind }) => kind === "approval_sent" || kind === "approval_schedule_failed" || kind === "approval_cancelled");
}

/** The numbers an event tells, as short parts: "12 alıcı", "10 gönderildi · 2 gönderilmedi". */
export function eventCounts(event: Pick<SendEvent, "kind" | "counts">): string[] {
  const counts = event.counts ?? {};
  const parts: string[] = [];
  const add = (value: number | undefined, text: string) => {
    if (value) parts.push(`${formatCount(value)} ${text}`);
  };
  switch (event.kind) {
    case "queued":
      add(counts.recipients, "alıcı");
      break;
    case "retried":
      add(counts.retries, "deneme");
      break;
    case "cancelled":
      add(counts.cancelled, "alıcıya gitmedi");
      break;
    case "bounced":
      add(counts.bounced, "alıcı: adres yok");
      break;
    case "retry_requested":
      add(counts.requeued, "alıcı yeniden sıraya alındı");
      break;
    case "fired":
      add(counts.recipients, "alıcı");
      break;
    case "finished":
      add(counts.sent, "gönderildi");
      add(counts.failed, "ulaşmadı");
      add(counts.skipped, "gönderilmedi");
      add(counts.cancelled, "iptal");
      add(counts.retries, "alıcı yeniden denendi");
      break;
    default:
      break;
  }
  return parts;
}

/** What a schedule's event adds: the time it was given, or why it could not go. */
export function eventScheduleNote(event: Pick<SendEvent, "kind" | "reason" | "scheduled_at">): string | null {
  if (event.kind === "schedule_failed") return scheduleReason(event.reason);
  if ((event.kind === "scheduled" || event.kind === "rescheduled") && event.scheduled_at) return `Gidiş: ${formatClubTime(event.scheduled_at)}`;
  return null;
}

/** When: a retry hour's first and last, otherwise the moment. */
export function eventTime(event: Pick<SendEvent, "at" | "until">): string {
  const at = formatClubTime(event.at);
  if (!event.until || event.until === event.at) return at;
  const until = formatClubTime(event.until);
  // The same day: only the second time's clock.
  const sameDay = at.slice(0, at.lastIndexOf(" ")) === until.slice(0, until.lastIndexOf(" "));
  return `${at} – ${sameDay ? until.slice(until.lastIndexOf(" ") + 1) : until}`;
}

export type EventTone = "neutral" | "success" | "warning" | "danger";

/** A colour for the marks that matter: a pause, a cancel, a failure, the end. */
export function eventTone(event: Pick<SendEvent, "kind" | "counts">): EventTone {
  switch (event.kind) {
    case "paused":
    case "approval_returned":
    case "approval_dropped":
      return "warning";
    case "cancelled":
    case "bounced":
    case "schedule_failed":
    case "approval_rejected":
    case "approval_declined":
    case "approval_expired":
    case "approval_schedule_failed":
    case "approval_cancelled":
      return "danger";
    case "finished":
      return event.counts?.failed ? "warning" : "success";
    default:
      return "neutral";
  }
}
