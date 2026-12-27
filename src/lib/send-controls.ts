/**
 * A send's controls: pause, resume and cancel, through skynotify-backend's POST
 * /mail_tasks/:id/{pause,resume,cancel}, and what the send's page and the home
 * screen say about a paused or cancelled send and about the bulk lane's hold.
 *
 * Only a send to many has them: a single mail goes at once. A scheduled send,
 * a single mail too, is cancelled until it goes and changed until 2 minutes
 * before (send-schedule.ts). A direct sender (ADMIN, YK) controls any send
 * (`send.control_any`); who sends to a list controls their own
 * (`send.control_own`), as the backend checks.
 */
import type { Can } from "./access";
import type { ApiClient } from "./api/client";
import { apiErrorMessage, asApiError } from "./api/errors";
import { formatClubTime } from "./format";
import { goesAt, neverWentOut } from "./send-schedule";
import { formatCount, pausedLabel, type Send, type SendSummary } from "./sends";

export type SendControl = "pause" | "resume" | "cancel";

export const CONTROL_LABEL: Readonly<Record<SendControl, string>> = {
  pause: "Duraklat",
  resume: "Sürdür",
  cancel: "İptal et",
};

type Viewer = Readonly<{ can: Can; sub: string | null | undefined }>;

const mayControl = (send: Send, viewer: Viewer) =>
  viewer.can["send.control_any"] || (viewer.can["send.control_own"] && !!viewer.sub && send.sent_by === viewer.sub);

/** Whether the viewer may change a scheduled send that waits: its time and its values. */
export function changesSchedule(send: Send, viewer: Viewer): boolean {
  return send.schedule?.state === "scheduled" && mayControl(send, viewer);
}

/** What the viewer may do to a send now, in the order the page shows them. */
export function sendControls(send: Send, viewer: Viewer): SendControl[] {
  if (neverWentOut(send)) return changesSchedule(send, viewer) ? ["cancel"] : [];
  // A News send's audience reads as a single mail's; its source says it went to many.
  const single = send.audience.kind === "single" && !send.source;
  if (single || send.cancelled_at || !mayControl(send, viewer)) return [];
  const unfinished = send.recipient_counts.pending + send.recipient_counts.processing > 0;
  if (send.paused_at) return unfinished ? ["resume", "cancel"] : ["resume"];
  return unfinished ? ["pause", "cancel"] : [];
}

export function controlSend(api: ApiClient, id: string, control: SendControl): Promise<Send> {
  return api.post<Send>(`/mail_tasks/${encodeURIComponent(id)}/${control}`);
}

export type ControlNotice = Readonly<{ tone: "warning" | "danger" | "info"; title: string; text: string }>;

/** What a paused or cancelled send's page says above its recipients; null for any other. */
export function controlNotice(send: Send): ControlNotice | null {
  if (neverWentOut(send)) return null;
  if (send.cancelled_at) {
    const skipped = send.recipient_counts.cancelled ?? 0;
    return {
      tone: "info",
      title: "İptal edildi",
      text: `${formatClubTime(send.cancelled_at)} tarihinde iptal edildi. ${skipped > 0 ? `Bekleyen ${formatCount(skipped)} alıcıya gönderilmedi.` : "Bekleyen alıcı yoktu."}`,
    };
  }
  if (!send.paused_at) return null;
  if (send.paused_reason === "failure_rate") {
    return {
      tone: "danger",
      title: pausedLabel(send.paused_reason),
      text: "Alıcıların bir kısmına posta gitmedi ve hata oranı eşiği aştı. Başarısız alıcıların hatalarına bak, sonra sürdür ya da iptal et.",
    };
  }
  return {
    tone: "warning",
    title: pausedLabel(send.paused_reason),
    text: `${formatClubTime(send.paused_at)} tarihinde duraklatıldı. Bekleyen alıcılara posta gitmiyor; sürdürünce kaldığı yerden devam eder.`,
  };
}

/** The cancel's question. A scheduled send whose time came may have started since the page read it. */
export function cancelConfirmText(send: Send, now: number = Date.now()): string {
  if (neverWentOut(send)) {
    if ((goesAt(send) ?? Infinity) > now) return "Kimseye posta gitmeyecek. İptal geri alınamaz.";
    return send.audience.kind === "single"
      ? "Gidiş saati geldi: posta gitmiş olabilir, gittiyse iptal edilemez."
      : "Gidiş saati geldi: gönderim başladıysa yalnız kalan alıcılar iptal edilir. İptal geri alınamaz.";
  }
  const waiting = send.recipient_counts.pending;
  return `Bekleyen ${formatCount(waiting)} alıcıya posta gitmeyecek. Şu an gönderilmekte olanlar tamamlanır. İptal geri alınamaz.`;
}

/** Why a control was refused, in a sentence. */
export function controlRefusal(send: Send, error: unknown): string {
  // The server's words are for a mail sent at once; this one was scheduled, and went.
  if (send.schedule && asApiError(error).code === "mail_task.not_bulk") return "Posta gitti; artık iptal edilemez.";
  return apiErrorMessage(error);
}

/** What the home screen says while the relay's throttling holds the bulk lane; null when it does not. */
export function bulkHeldText(summary: SendSummary, now: Date = new Date()): string | null {
  const until = summary.bulk_held_until;
  if (!until || new Date(until).getTime() <= now.getTime()) return null;
  return `Posta sunucusu gönderimi yavaşlattı: listelere ve haberlere giden postalar ${formatClubTime(until)} saatine kadar bekliyor. Giriş kodu gibi tekil postalar gidiyor.`;
}
