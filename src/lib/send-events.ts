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
  | "retry_requested";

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
  /** Null for what Notify did by itself (queued, retried, finished, bounced, a pause by the failure rate). */
  actor?: SendEventActor | null;
  /** retry_requested: `with_uncertain` when the mails that may have gone out were retried too. */
  reason?: "operator" | "failure_rate" | "with_uncertain" | null;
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
};

/**
 * The event's line: who (null when Notify did it by itself) and what. An
 * approval event reads as the request's history does on its own page.
 */
export function eventLine(event: SendEvent): { who: string | null; what: string } {
  if (event.kind.startsWith("approval_")) {
    const kind = event.kind.slice("approval_".length) as ApprovalEventKind;
    const label = approvalEventLabel({ kind });
    return event.actor ? { who: actorName(event.actor), what: label.toLocaleLowerCase("tr-TR") } : { who: null, what: label };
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

/** The numbers an event tells, as short parts: "12 alıcı", "10 gönderildi · 2 atlandı". */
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
    case "finished":
      add(counts.sent, "gönderildi");
      add(counts.failed, "başarısız");
      add(counts.skipped, "atlandı");
      add(counts.cancelled, "iptal");
      add(counts.retries, "alıcı yeniden denendi");
      break;
    default:
      break;
  }
  return parts;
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
      return "warning";
    case "cancelled":
    case "bounced":
    case "approval_rejected":
    case "approval_declined":
    case "approval_expired":
      return "danger";
    case "finished":
      return event.counts?.failed ? "warning" : "success";
    default:
      return "neutral";
  }
}
