/**
 * A scheduled send (skynotify-backend, docs/zamanlanmis-gonderim.md): its
 * time, on the club's clock, what its page says of it, and the change of what
 * has not gone out. Making one is send-form/schedule.ts's.
 *
 * The earliest and the latest time (10 minutes, 30 days) are the server's to
 * hold, on its own clock: its refusal names the time it would take. Only a
 * missing time and one already past are refused here.
 */
import type { ApiClient } from "./api/client";
import { apiErrorMessage, type ApiError } from "./api/errors";
import { CLUB_TIME_ZONE, formatClubTime } from "./format";
import type { Send } from "./sends";
import { variableNaming } from "./variable-labels";

export type SendSchedule = Readonly<{
  scheduled_at: string;
  /** `firing`: its recipients are being queued; `fired`: it went out, as any send from then on. */
  state: "scheduled" | "firing" | "fired" | "fire_failed" | "cancelled";
  fired_at?: string | null;
  attempts?: number;
  /** Why the last attempt failed, or why it was given up (SCHEDULE_REASON). */
  error?: string | null;
  /** When it is tried again, after an attempt that failed. */
  next_attempt_at?: string | null;
  /** The published version it goes with, whatever is published later. */
  template_version_id?: string | null;
  /** Counts its edits; a change sends back the one it was made from. Absent from a backend that does not compare. */
  revision?: number;
}>;

// ---------------------------------------------------------------------------
// The time

/** A day (`YYYY-MM-DD`) and a time (`HH:MM`) on the club's clock (Europe/Istanbul), whatever the browser's; empty until picked. */
export type ScheduleInput = Readonly<{ day: string; time: string }>;

export const NO_TIME: ScheduleInput = { day: "", time: "" };

const CLUB_CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLUB_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const MINUTE = 60_000;

/** The club's clock at an instant. */
function clubClock(instant: number): ScheduleInput {
  const part = Object.fromEntries(CLUB_CLOCK.formatToParts(instant).map(({ type, value }) => [type, value]));
  return { day: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}

const asUtc = ({ day, time }: ScheduleInput) => Date.parse(`${day}T${time}:00Z`);

/** How far the club's clock is ahead of UTC at an instant, in minutes. */
const clubOffset = (instant: number) => Math.round((asUtc(clubClock(instant)) - instant) / MINUTE);

export type ScheduleTime = Readonly<{ ok: true; at: string } | { ok: false; problem: string }>;

/** The time as the API takes it, RFC 3339 with the club's offset (`2026-12-24T10:00:00+03:00`), or what is wrong with it. */
export function scheduleTime(input: ScheduleInput, now: Date = new Date()): ScheduleTime {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(input.day);
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time);
  if (!day || !time) return { ok: false, problem: day ? "Saat seç." : time ? "Gün seç." : "Gün ve saat seç." };
  const clock = asUtc(input);
  if (Number.isNaN(clock)) return { ok: false, problem: "Gün seç." };
  const offset = clubOffset(clock - clubOffset(clock) * MINUTE);
  if (clock - offset * MINUTE <= now.getTime()) return { ok: false, problem: "Bu saat geçti; ileri bir saat seç." };
  const pad = (value: number) => String(value).padStart(2, "0");
  const ahead = Math.abs(offset);
  return { ok: true, at: `${input.day}T${input.time}:00${offset < 0 ? "-" : "+"}${pad(Math.floor(ahead / 60))}:${pad(ahead % 60)}` };
}

/** The day and the time a scheduled send has, to change it from. */
export function scheduleInput(at: string): ScheduleInput {
  const instant = Date.parse(at);
  return Number.isNaN(instant) ? NO_TIME : clubClock(instant);
}

/** The first and the last day the calendar offers: today and 30 days on, on the club's calendar. */
export function scheduleDays(now: Date = new Date()): { first: string; last: string } {
  return { first: clubClock(now.getTime()).day, last: clubClock(now.getTime() + 30 * 24 * 60 * MINUTE).day };
}

/** "24 Ara 2026 10:00 (İstanbul saati)" */
export function scheduleWords(at: string): string {
  return `${formatClubTime(at)} (İstanbul saati)`;
}

/** What may be a slip in the time; it goes if the sender wants. */
export function scheduleWarning({ time }: ScheduleInput): string | null {
  return time >= "03:00" && time < "04:00" ? "03:00–04:00 arası sunucunun bakım saati; gönderim gecikebilir." : null;
}

const TIME_REFUSALS: ReadonlyMap<string, string> = new Map([
  ["schedule.too_soon", "earliest"],
  ["schedule.too_far", "latest"],
]);

/** What the API says of the time itself, with the time it would take; null for any other refusal. */
export function timeRefusal(error: ApiError): string | null {
  const bound = TIME_REFUSALS.get(error.code);
  if (!bound) return null;
  const at = error.params?.[bound];
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return apiErrorMessage(error);
  // A time is picked by the minute, and the one shown must be taken: the earliest is the next whole one.
  return bound === "earliest"
    ? `En erken ${scheduleWords(new Date(Math.ceil(Date.parse(at) / MINUTE) * MINUTE).toISOString())} seçilebilir.`
    : `En geç ${scheduleWords(at)} seçilebilir.`;
}

/** Why it is not known whether the server did what it was asked, in a sentence: no answer, or an error of its own. Null when it is known. */
export function unanswered({ status }: ApiError): string | null {
  if (status !== 0 && status !== 408 && status < 500) return null;
  return status === 0 ? "Sunucudan yanıt gelmedi." : `Sunucu bir hatayla yanıt verdi (HTTP ${status}).`;
}

/** A refused schedule or change in a sentence, with what the API adds to it. */
export function scheduleRefusal(error: ApiError): string {
  const time = timeRefusal(error);
  if (time) return time;
  const missing = error.code === "schedule.variables_missing" ? error.params?.missing : null;
  if (Array.isArray(missing) && missing.length > 0) return `Eksik alan var: ${missing.map((name) => variableNaming(String(name)).label).join(", ")}.`;
  const detail = error.code === "schedule.content_invalid" && typeof error.params?.error === "string" ? error.params.error : "";
  return detail ? `${apiErrorMessage(error)} (${detail})` : apiErrorMessage(error);
}

// ---------------------------------------------------------------------------
// The send's page

type Scheduled = Pick<Send, "schedule">;

/** Whether the send still waits for its time: nobody has it yet, and nothing is queued. */
export function sendWaits({ schedule }: Scheduled): boolean {
  return schedule?.state === "scheduled" || schedule?.state === "firing";
}

/** Whether the send was scheduled and never went out: it waits, it was given up, or it was cancelled before its time. */
export function neverWentOut(send: Scheduled): boolean {
  return sendWaits(send) || send.schedule?.state === "fire_failed" || send.schedule?.state === "cancelled";
}

/** Until when the send can be changed: 2 minutes before its time (the server's own rule), so not while it is tried again after it. */
export function editableUntil({ schedule }: Scheduled): number {
  return Date.parse(schedule?.scheduled_at ?? "") - 2 * MINUTE;
}

/** When a send that waits goes, or is tried again; null for any other. */
export function goesAt(send: Scheduled): number | null {
  const { schedule } = send;
  return schedule && sendWaits(send) ? Date.parse(schedule.next_attempt_at ?? schedule.scheduled_at) : null;
}

/** Why a send that waits can no longer be changed. */
export function lateNote({ schedule }: Scheduled, now: number = Date.now()): string {
  return Date.parse(schedule?.scheduled_at ?? "") <= now ? "Gidiş saati geldi; artık değiştirilemez." : "Gidişine 2 dakikadan az kaldı; artık değiştirilemez.";
}

/** Why the send did not go out, or has not yet, by the API's `schedule.error`. */
const SCHEDULE_REASON: ReadonlyMap<string, string> = new Map([
  ["approval_missing", "Gidiş saati onaydan önce geldi."],
  ["leadership_lost", "İsteyen artık seçilen ekiplerin lideri değil."],
  ["leadership_unavailable", "İsteyenin ekip liderliği doğrulanamadı."],
  ["template_republished", "Onaydan sonra şablonun yeni sürümü yayımlandı."],
  ["not_enabled", "Bu tür gönderim şu an kapalı."],
  ["record_archived", "Haber yayından kaldırılmış."],
  ["record_unavailable", "Haber okunamadı."],
  ["membership_year_over", "Seçilen üyelik yılı artık geçerli değil. Haberi yeniden gönder ve kitleyi yeniden seç."],
  ["sender_not_allowed", "Zamanlayanın bu kitleye gönderim yetkisi artık yok."],
  ["audience_unavailable", "Alıcı listesi arşivlenmiş ya da grup silinmiş."],
  ["audience_empty", "Listede ya da grupta posta gönderilebilecek kimse yok (hesap kapalı, e-posta yok ya da doğrulanmamış)."],
  ["template_unavailable", "Şablon arşivlenmiş."],
  ["content_invalid", "Posta bu içerikle oluşturulamadı."],
  ["content_gone", "Gönderimin içeriği silinmiş."],
  ["category_unknown", "Seçilen kategorinin ekibi artık yok."],
  ["account_erased", "Gönderimde adı geçen bir hesap silindi."],
  ["restored", "Notify yedekten geri yüklendi; bekleyen gönderimler durduruldu."],
  ["too_late", "Zamanının üzerinden 2 saatten çok geçti."],
  ["keycloak_unavailable", "Kimlik sunucusu yanıt vermedi."],
  ["preference_unavailable", "Alıcıların iletişim tercihleri okunamadı."],
  ["internal_error", "Notify'da bir hata oldu."],
]);

export function scheduleReason(code: string | null | undefined): string {
  return SCHEDULE_REASON.get(code ?? "") ?? "Nedeni bilinmiyor.";
}

export type ScheduleNotice = Readonly<{ tone: "info" | "warning" | "danger"; title: string; text: string }>;

/** What a scheduled send's page says above its recipients; null once it went out. */
export function scheduleNotice(send: Pick<Send, "schedule" | "cancelled_at" | "audience">): ScheduleNotice | null {
  const { schedule } = send;
  if (!schedule) return null;
  const at = scheduleWords(schedule.scheduled_at);
  switch (schedule.state) {
    case "scheduled":
      if (schedule.next_attempt_at && schedule.error) {
        return {
          tone: "warning",
          title: "Zamanında gönderilemedi, yeniden denenecek",
          text: `${scheduleReason(schedule.error)} Sıradaki deneme: ${scheduleWords(schedule.next_attempt_at)}.`,
        };
      }
      return {
        tone: "info",
        title: `Gidiş: ${at}`,
        text: send.audience.kind === "single" ? "Henüz kimseye posta gitmedi." : "Henüz kimseye posta gitmedi. Alıcılar gidiş saatinde okunur.",
      };
    case "firing":
      return { tone: "info", title: "Sıraya alınıyor", text: "Zamanı geldi; alıcılar sıraya yazılıyor." };
    case "fire_failed":
      return { tone: "danger", title: "Başlatılamadı", text: `${scheduleReason(schedule.error)} Kimseye posta gitmedi ve kendiliğinden gitmez.` };
    case "cancelled":
      return { tone: "info", title: "İptal edildi", text: `${formatClubTime(send.cancelled_at)} tarihinde, gitmeden iptal edildi. Kimseye posta gitmedi.` };
    case "fired":
      return null;
  }
}

/**
 * `revision`: the one the change was made from; the API refuses it (SCHEDULE_CHANGED) when the send was changed since.
 * `refresh_source`: a News send takes its record as the site has it now.
 */
export type ScheduleChange = Readonly<{ scheduled_at?: string; body_variables?: Record<string, unknown>; refresh_source?: boolean; revision?: number }>;

export const SCHEDULE_CHANGED = "schedule.changed";
/** Core approved what the News send mails: only its time changes. */
export const SCHEDULE_APPROVED = "schedule.approved";

/** Changes a send that waits: its time, its variables (whole), or both. */
export function changeSchedule(api: ApiClient, id: string, change: ScheduleChange): Promise<Send> {
  return api.patch<Send>(`/mail_tasks/${encodeURIComponent(id)}/schedule`, change);
}
