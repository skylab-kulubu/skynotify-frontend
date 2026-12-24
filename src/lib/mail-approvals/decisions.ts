/**
 * A decision on a request (ticket 20), whole in one record: what the
 * confirmation calls it and says will happen, the text it asks for, the
 * API action it posts to (ticket 19), and what the page says once it went
 * through. An approver approves (as it stands, or with an edit), returns an
 * edit or rejects; the submitter accepts or declines a returned edit. A
 * request with a time of its own is approved for that time, for another, or
 * to go at once (`GoesAt`).
 */
import type { InboxMessage, SendChannels } from "../send-channels";
import { scheduleWords } from "../send-schedule";
import type { MailApproval } from "./approvals";

export type Decision = "approve" | "approveEdited" | "return" | "reject" | "accept" | "decline";

export type DecisionWords = Readonly<{
  /** The confirmation's title, and its button. */
  title: string;
  /** The button while the decision is on its way. */
  pending: string;
  /** What the confirmation says will happen. */
  explains: string;
  /** What the page says once it went through. */
  done: string;
  /** The API's action: `POST /mail_approvals/:id/<path>`. */
  path: "approve" | "return" | "reject" | "accept" | "decline";
  /** The text the confirmation asks for — a rejection's reason is required — or none. */
  text: Readonly<{ required: boolean; label: string; placeholder?: string }> | null;
  /** The approver's edit goes with it, shown beside what was submitted. */
  withEdit: boolean;
  /** It refuses rather than sends: its button is the red one. */
  refusal: boolean;
}>;

const RETURNS = "Hiçbir şey gönderilmez. İstek düzenlemenle isteyene döner; kabul ederse gönderilir.";
const NOTE = { required: false, label: "İsteyene not (isteğe bağlı)" } as const;

export const DECISIONS: Readonly<Record<Decision, DecisionWords>> = {
  approve: {
    title: "Onayla ve gönder",
    pending: "Gönderiliyor…",
    explains: "Olduğu gibi hemen gönderilir; geri alınamaz. İsteyene e-postayla bildirilir.",
    done: "Onaylandı: gönderime alındı.",
    path: "approve",
    text: NOTE,
    withEdit: false,
    refusal: false,
  },
  approveEdited: {
    title: "Düzenlemeyle gönder",
    pending: "Gönderiliyor…",
    explains:
      "Düzenlenmiş hâli hemen gönderilir; geri alınamaz. Değişiklik kayda geçer ve isteyene bildirilir.",
    done: "Düzenlemeyle onaylandı: gönderime alındı.",
    path: "approve",
    text: NOTE,
    withEdit: true,
    refusal: false,
  },
  return: {
    title: "İsteyene geri gönder",
    pending: "Geri gönderiliyor…",
    explains: `${RETURNS} Karar için 7 günü olur.`,
    done: "İsteyene geri gönderildi: kabul ederse gönderilir.",
    path: "return",
    text: NOTE,
    withEdit: true,
    refusal: false,
  },
  reject: {
    title: "Reddet",
    pending: "Reddediliyor…",
    explains: "Hiçbir şey gönderilmez. İsteyen gerekçeni görür, düzeltip yeniden sunabilir.",
    done: "Reddedildi: isteyen gerekçeni görecek.",
    path: "reject",
    text: { required: true, label: "Ret gerekçesi", placeholder: "İsteyen bunu görecek." },
    withEdit: false,
    refusal: true,
  },
  accept: {
    title: "Kabul et ve gönder",
    pending: "Gönderiliyor…",
    explains: "Onaycının düzenlemesiyle hemen gönderilir; geri alınamaz.",
    done: "Düzenlemeyi kabul ettin: gönderime alındı.",
    path: "accept",
    text: null,
    withEdit: false,
    refusal: false,
  },
  decline: {
    title: "Düzenlemeyi kabul etme",
    pending: "Kaydediliyor…",
    explains: "Hiçbir şey gönderilmez. Sonra kendi değerlerinle yeniden sunabilirsin.",
    done: "Düzenlemeyi kabul etmedin: kendi değerlerinle yeniden sunabilirsin.",
    path: "decline",
    text: { required: false, label: "Neden (isteğe bağlı)" },
    withEdit: false,
    refusal: true,
  },
};

/** When an approval sends: at once, at the time the submitter asked for, or at another. */
export type GoesAt = Readonly<{ kind: "now" | "requested" } | { kind: "other"; at: string }>;

/** The words of a decision whose send waits for its time: approving is not sending. */
const LATER: Partial<Record<Decision, Pick<DecisionWords, "title" | "pending" | "explains" | "done">>> = {
  approve: {
    title: "Onayla",
    pending: "Onaylanıyor…",
    explains: "Gidiş saatinde gönderilir; o saate kadar iptal edilebilir. İsteyene e-postayla bildirilir.",
    done: "Onaylandı.",
  },
  approveEdited: {
    title: "Düzenlemeyle onayla",
    pending: "Onaylanıyor…",
    explains: "Düzenlenmiş hâli gidiş saatinde gönderilir; o saate kadar iptal edilebilir. Değişiklik kayda geçer ve isteyene bildirilir.",
    done: "Düzenlemeyle onaylandı.",
  },
  accept: {
    title: "Kabul et",
    pending: "Kaydediliyor…",
    explains: "Onaycının düzenlemesiyle, gidiş saatinde gönderilir; o saate kadar iptal edilebilir.",
    done: "Düzenlemeyi kabul ettin.",
  },
};

/** A decision's words; `later` when its send waits for its time. */
export function decisionWords(decision: Decision, { later }: { later: boolean }): DecisionWords {
  return later ? { ...DECISIONS[decision], ...LATER[decision] } : DECISIONS[decision];
}

/** How long a returned edit waits for its submitter. */
const ANSWER_DAYS = 7;

/**
 * What returning an edit does to a request with a time of its own: the
 * submitter accepts it before that time when it comes first, and not at all
 * once it passed.
 */
export function returnExplains(schedule: MailApproval["schedule"], now: Date = new Date()): string {
  const at = schedule ? Date.parse(schedule.scheduled_at) : Infinity;
  if (at <= now.getTime()) return "Hiçbir şey gönderilmez. İstenen gidiş zamanı geçtiği için isteyen düzenlemeni kabul edemez; yeniden sunması gerekir.";
  return schedule && at < now.getTime() + ANSWER_DAYS * 24 * 3600_000
    ? `${RETURNS} Karar için gidiş saatine kadar süresi olur: ${scheduleWords(schedule.scheduled_at)}.`
    : DECISIONS.return.explains;
}

/** What the page says once the decision went through: with the time, when the answer says the send waits for it. */
export function decisionDone(decision: Decision, answer: Pick<MailApproval, "schedule"> | null | undefined): string {
  const schedule = answer?.schedule;
  if (schedule?.state !== "scheduled" || !LATER[decision]) return DECISIONS[decision].done;
  return `${decisionWords(decision, { later: true }).done} Gidiş: ${scheduleWords(schedule.scheduled_at)}.`;
}

/** What an approver's edit changed, as the API takes it: only the parts that did. */
export type DecisionEdit = Readonly<{ body_variables?: Readonly<Record<string, unknown>>; channels?: SendChannels; inbox?: InboxMessage }>;

/**
 * What a decision posts: a rejection's reason; the approver's edit with a
 * note when there is one; else a note, or nothing — an approval without an
 * edit sends the request as it stands. `goes` is an approval's choice of
 * time: the one asked for is left out, as the API then keeps it. `revision`
 * is the one the approver read, when the backend gives it: a request that
 * changed since is not decided, so "the time asked for" is the one they saw.
 */
export function decisionBody(
  decision: Decision,
  text: string,
  edit: DecisionEdit | null,
  { goes = null, revision }: Readonly<{ goes?: GoesAt | null; revision?: number }> = {},
): unknown {
  const { path } = DECISIONS[decision];
  const seen = revision !== undefined && (path === "approve" || path === "return" || path === "reject") ? { revision } : {};
  if (decision === "reject") return { reason: text, ...seen };
  const time = goes?.kind === "now" ? { send_now: true } : goes?.kind === "other" ? { scheduled_at: goes.at } : {};
  const body = {
    ...(DECISIONS[decision].withEdit ? edit : {}),
    ...(path === "approve" ? time : {}),
    ...(text ? { note: text } : {}),
    ...seen,
  };
  return Object.keys(body).length > 0 ? body : undefined;
}
