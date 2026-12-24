/**
 * "Zamanla": a send written now that goes out later (skynotify-backend,
 * docs/zamanlanmis-gonderim.md). Its recipients are read at its time; the
 * published version and the values go as they are now.
 *
 * It goes to endpoints of its own, `POST /mail_tasks/scheduled/list` and
 * `/mail_tasks/scheduled/single`, and this file knows no other: a server from
 * before scheduling answers them 404 with nothing sent. What was asked for
 * later is never sent now, whatever the answer. The time itself is
 * send-schedule.ts's.
 */
import type { Can } from "../access";
import type { ApiClient } from "../api/client";
import { asApiError, type ApiError } from "../api/errors";
import { inboxProblem } from "../send-channels";
import { scheduleRefusal, timeRefusal, unanswered } from "../send-schedule";
import type { MailTemplate } from "../templates";
import { PURPOSE_REFUSALS } from "./purpose";
import { invalidAddress, type Checking, type CreatedSend, type ListSendRequest, type PersonOutcome, type SendFailure, type SingleSendRequest } from "./send";

/** The System template that tells a sender their scheduled send did not go out. */
export const SCHEDULE_FAILED_KEY = "mail.schedule-failed";

/**
 * Whether the form offers Zamanla: a list or people the viewer sends to at
 * once, for a holder of `skynotify:mails:write` (`send.to_list`), who alone may
 * change and cancel what they scheduled. Only once SkyNotify can schedule
 * (`serverSchedules`: its summary has the scheduled sends; null for one who may
 * not read the summary, whom an older server answers 404) and the template of
 * the mail that says a send did not go out is there, seeded.
 */
export function scheduleOffered({
  can,
  direct,
  audience,
  legacyForms = false,
  serverSchedules,
  templates,
}: {
  can: Can;
  direct: boolean;
  audience: "list" | "people" | "form" | "team";
  legacyForms?: boolean;
  serverSchedules: boolean | null;
  templates: readonly Pick<MailTemplate, "key">[];
}): boolean {
  if (!direct || !can["send.to_list"] || legacyForms) return false;
  if (audience !== "list" && audience !== "people") return false;
  return serverSchedules !== false && templates.some((template) => template.key === SCHEDULE_FAILED_KEY);
}

// ---------------------------------------------------------------------------
// The requests

/** Schedules a send to a list or a club group. */
export async function scheduleToList(api: ApiClient, request: ListSendRequest, at: string): Promise<CreatedSend> {
  const { id, tracking } = await api.post<CreatedSend>("/mail_tasks/scheduled/list", { ...request, scheduled_at: at });
  return { id, tracking };
}

/**
 * Schedules a mail to each person in turn, going on past a failure as
 * sendToPeople does. A refusal of the first that is not of their address is
 * everyone's (the time, the template, a server that cannot schedule): it is
 * given back with nobody scheduled.
 */
export async function scheduleToPeople(
  api: ApiClient,
  requests: readonly SingleSendRequest[],
  at: string,
  { canSeeSends, onEach }: Checking & { onEach?: (done: number) => void },
): Promise<{ outcomes: PersonOutcome[]; refused: ApiError | null }> {
  const outcomes: PersonOutcome[] = [];
  for (const request of requests) {
    const person = { name: request.recipient_full_name, email: request.recipient_email };
    try {
      const { id, tracking } = await api.post<CreatedSend>("/mail_tasks/scheduled/single", { ...request, scheduled_at: at });
      outcomes.push({ ...person, status: "sent", sendId: id, at, ...(tracking === undefined ? {} : { tracking }) });
    } catch (error) {
      const refusal = asApiError(error);
      const failure = scheduleFailure(refusal, "person", { canSeeSends });
      if (outcomes.length === 0 && failure.kind !== "uncertain" && !invalidAddress(refusal)) return { outcomes, refused: refusal };
      outcomes.push({ ...person, status: failure.kind, reason: failure.reason, ...(failure.code ? { code: failure.code } : {}) });
    }
    onEach?.(outcomes.length);
  }
  return { outcomes, refused: null };
}

// ---------------------------------------------------------------------------
// What the API refuses

/**
 * A schedule that failed, in plain words, and whether asking again is safe: as
 * sendFailure's, but nothing goes now either way. A 404 is a server that
 * cannot schedule, unless the template or the list is gone (send.ts
 * missingPart asks). `to` a person: the others may have been scheduled.
 */
export function scheduleFailure(error: unknown, to: "list" | "person", { canSeeSends }: Checking): SendFailure {
  const refusal = asApiError(error);
  const { status, code } = refusal;
  if (code === "mail_task.preference_unavailable" || timeRefusal(refusal)) return { kind: "notSent", reason: scheduleRefusal(refusal), code };
  const cause = unanswered(refusal);
  if (cause) {
    const open = to === "list" ? "Gönderim zamanlanmış olabilir." : "Bu kişiye gönderim zamanlanmış olabilir.";
    const check = canSeeSends
      ? "Yeniden zamanlamadan önce Gönderimler listesine bak: orada görünüyorsa zamanlanmıştır."
      : "Gönderimleri görme yetkin yok: yeniden zamanlamadan önce bu yetkisi olan birine sor.";
    return { kind: "uncertain", reason: `${cause} ${open} ${check}` };
  }
  const nothing = to === "list" ? "hiçbir şey gönderilmedi ve zamanlanmadı" : "bu kişiye bir şey gönderilmedi ve zamanlanmadı";
  if (status === 401) return { kind: "notSent", reason: `Oturumun sona erdi; ${nothing}. Yeniden giriş yapınca tekrar deneyebilirsin.` };
  if (status === 429) return { kind: "notSent", reason: `Kısa sürede çok fazla istek gönderildi; ${nothing}. Biraz bekleyip tekrar dene.` };
  if (status === 404 || code === "schedule.wrong_endpoint") return { kind: "final", reason: `Zamanlama şu an kullanılamıyor; ${nothing}.` };
  if (status === 403) return { kind: "final", reason: `Zamanlama yetkin yok; ${nothing}.` };
  if (invalidAddress(refusal)) return { kind: "final", reason: "Notify bu adresi geçerli bir e-posta adresi saymadı." };
  if (PURPOSE_REFUSALS.has(code)) return { kind: "final", reason: refusal.message, code };
  if (code === "send.inbox_invalid") return { kind: "final", reason: inboxProblem(refusal), code };
  return { kind: "final", reason: `Notify zamanlamayı reddetti: ${scheduleRefusal(refusal)}` };
}
