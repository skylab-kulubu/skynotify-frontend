/**
 * What approving a request would do, as its page and the confirmation say it
 * to the approver: which channels, at most how many people on each, and when
 * it goes. A backend before the channels (or before the schedule) says none
 * of it, and nothing is said here either: the screens read as before.
 */
import type { ApiClient } from "../api/client";
import { CHANNEL_LABEL, type NotificationChannel } from "../notification-types";
import { INBOX_LIMITS, goesByMail, goesToInbox, orderedChannels, type InboxMessage, type SendChannels } from "../send-channels";
import { formInboxNotes } from "../send-form/delivery";
import { scheduleReason, scheduleWords } from "../send-schedule";
import { formatCount } from "../sends";
import { approvedSchedule, isWaiting, type ApprovalItem, type ApprovalSchedule, type MailApproval } from "./approvals";

type Goes = Pick<ApprovalItem, "channels" | "inbox">;

/** The inbox text was erased with an account it named: nothing goes until it is written again. */
export const inboxTextMissing = (item: Goes) => goesToInbox(item) && item.inbox == null;

export type ChannelReach = Readonly<{ channel: NotificationChannel; label: string; reach: string | null; notes: readonly string[] }>;

/**
 * Each channel, with "en çok N kişi" while the request can still go: the
 * numbers are before preferences and suppressed addresses, and the inbox of a
 * form's respondents says who gets an item. Once it went, its result has the
 * real ones. Null for a backend before the channels.
 */
export function channelReach(approval: Pick<MailApproval, "channels" | "channel_counts" | "state" | "schedule"> & Partial<Pick<MailApproval, "audience" | "purpose">>): ChannelReach[] | null {
  const channels = orderedChannels(approval.channels);
  if (channels.length === 0) return null;
  const counts = approval.channel_counts;
  const ahead = isWaiting(approval.state) || approvedSchedule(approval) === "scheduled";
  return channels.map((channel) => {
    const count = counts?.[channel];
    return {
      channel,
      label: CHANNEL_LABEL[channel],
      reach: !ahead || !counts ? null : typeof count === "number" ? `en çok ${formatCount(count)} kişi` : "kişi sayısı bilinmiyor",
      notes: ahead && channel === "inbox" && approval.audience?.kind === "form" ? formInboxNotes(approval) : [],
    };
  });
}

/** "E-posta: en çok 118 kişi", the channel alone once it went. */
export const reachText = ({ label, reach }: ChannelReach) => (reach ? `${label}: ${reach}` : label);

/** Whether the time asked for passed before anyone approved: approving takes another time, or sending at once. */
export function timePassed({ state, schedule }: Pick<ApprovalItem, "state" | "schedule">, now: Date = new Date()): boolean {
  if (!schedule || !isWaiting(state)) return false;
  return schedule.state === "fire_failed" || Date.parse(schedule.scheduled_at) <= now.getTime();
}

/** When it goes, in the page's facts. Null for a backend that cannot schedule a request. */
export function goesWhen(item: Pick<ApprovalItem, "state" | "schedule">, now: Date = new Date()): string | null {
  const { schedule } = item;
  if (schedule === undefined) return null;
  if (schedule === null) return isWaiting(item.state) ? "Onaylanınca hemen" : null;
  const at = scheduleWords(schedule.scheduled_at);
  if (timePassed(item, now)) return `${at}, geçti`;
  return schedule.state === "fired" && schedule.fired_at ? scheduleWords(schedule.fired_at) : at;
}

/**
 * Where an approved request with a time of its own stands: what its page's
 * decision panel says. Null for any other. One whose template was published
 * again since waits in vain: SkyNotify gives it up at its time.
 */
export function approvedScheduleWords(
  item: Pick<ApprovalItem, "state" | "schedule"> & Readonly<{ template: Pick<ApprovalItem["template"], "name" | "republished"> }>,
  { mine, now = new Date() }: Readonly<{ mine: boolean; now?: Date }>,
): Readonly<{ title: string; text: string; tone: "plain" | "warning" | "danger" }> | null {
  const schedule: ApprovalSchedule | null | undefined = item.schedule;
  const stands = approvedSchedule(item);
  if (!schedule || !stands) return null;
  if (stands === "cancelled") return { title: "Gönderim iptal edildi", text: "Gönderim yapılmadı.", tone: "plain" };
  if (stands === "fire_failed") return { title: "Gönderim başlatılamadı", text: `${scheduleReason(schedule.error)} Gönderim yapılmadı ve kendiliğinden yapılmaz.`, tone: "danger" };
  if (item.template.republished) {
    return {
      title: "Bu gönderim yapılmayacak",
      text: `“${item.template.name}” şablonunun onaydan sonra yeni sürümü yayımlandı; gidiş saati gelince gönderilmez. ${
        mine ? "Gönderimi iptal et ve yeni sürümle yeniden sun." : "Gönderim iptal edilirse isteyen yeni sürümle yeniden sunabilir."
      }`,
      tone: "warning",
    };
  }
  if (schedule.next_attempt_at && schedule.error) {
    return {
      title: "Zamanında gönderilemedi, yeniden denenecek",
      text: `${scheduleReason(schedule.error)} Sıradaki deneme: ${scheduleWords(schedule.next_attempt_at)}.`,
      tone: "warning",
    };
  }
  return Date.parse(schedule.scheduled_at) <= now.getTime()
    ? { title: "Onaylandı, gönderiliyor", text: "Gidiş saati geldi.", tone: "plain" }
    : { title: "Onaylandı, gidiş saatini bekliyor", text: "Henüz gönderilmedi.", tone: "plain" };
}

// ---------------------------------------------------------------------------
// The approver's edit of where it goes and what the inbox says

/** The edit as the form holds it; the texts as typed. */
export type DeliveryInput = Readonly<{ email: boolean; inbox: boolean; title: string; summary: string; link: string }>;

/** What a request sends besides its mail's fields. */
export type Delivery = Readonly<{ channels: SendChannels; inbox: InboxMessage | null }>;

/** The form as the request has it; null when the backend has no channels, and there is nothing to edit. */
export function deliveryInput(item: Goes): DeliveryInput | null {
  if (!item.channels) return null;
  return {
    email: goesByMail(item),
    inbox: goesToInbox(item),
    title: item.inbox?.title ?? "",
    summary: item.inbox?.summary ?? "",
    link: item.inbox?.link ?? "",
  };
}

/** Whether the request can go to the inbox at all: its people need accounts, so a club group, Teams or a form's respondents. */
export const inboxPossible = (item: Pick<ApprovalItem, "audience" | "team_ids">) =>
  (item.team_ids ?? []).length > 0 || item.audience.kind === "form" || (item.audience.kind === "mailing_list" && item.audience.source === "keycloak");

/**
 * Whether the edit offers the channels: a request that goes to the inbox
 * already, or one that could while SkyNotify takes the inbox
 * (`inbox_available`). Any other is mail, as before.
 */
export async function channelsOffered(api: ApiClient, item: Pick<ApprovalItem, "channels" | "audience" | "team_ids">, signal?: AbortSignal): Promise<boolean> {
  if (!item.channels) return false;
  if (goesToInbox(item)) return true;
  if (!inboxPossible(item)) return false;
  const mode = await api.get<{ inbox_available?: boolean }>("/mail_tasks/tracking-mode", { signal }).catch(() => null);
  return mode?.inbox_available === true;
}

export type DeliveryProblems = Readonly<Partial<Record<"channels" | "title" | "summary", string>>>;

export type DeliveryEdit =
  | Readonly<{ ok: true; delivery: Delivery; changed: boolean; body: Readonly<{ channels?: SendChannels; inbox?: InboxMessage }> }>
  | Readonly<{ ok: false; problems: DeliveryProblems }>;

const characters = (text: string) => [...text].length;

/** Where a send goes and what its inbox items say, as typed: checked, or what is wrong with it. */
export function checkedDelivery(input: DeliveryInput): Readonly<{ ok: true; delivery: Delivery }> | Readonly<{ ok: false; problems: DeliveryProblems }> {
  const channels: SendChannels = [...(input.email ? (["email"] as const) : []), ...(input.inbox ? (["inbox"] as const) : [])];
  if (channels.length === 0) return { ok: false, problems: { channels: "En az bir kanal seç." } };
  const inbox: InboxMessage | null = input.inbox ? { title: input.title.trim(), summary: input.summary.trim(), link: input.link.trim() || null } : null;
  const problems: { title?: string; summary?: string } = {};
  if (inbox && !inbox.title) problems.title = "Kutu başlığını yaz.";
  if (inbox && characters(inbox.title) > INBOX_LIMITS.title) problems.title = `En çok ${INBOX_LIMITS.title} karakter.`;
  if (inbox && characters(inbox.summary) > INBOX_LIMITS.summary) problems.summary = `En çok ${formatCount(INBOX_LIMITS.summary)} karakter.`;
  return Object.keys(problems).length > 0 ? { ok: false, problems } : { ok: true, delivery: { channels, inbox } };
}

/**
 * The edit checked, and what the API takes of it: the channels whole when they
 * changed, the inbox text whole when it did. What the text may not hold (an
 * address, a number, a page outside the club) is the server's to say
 * (send-channels.ts inboxProblem).
 */
export function editedDelivery(item: Goes, input: DeliveryInput): DeliveryEdit {
  const checked = checkedDelivery(input);
  if (!checked.ok) return checked;
  const { channels, inbox } = checked.delivery;
  const moved = orderedChannels(item.channels).join() !== channels.join();
  const before = goesToInbox(item) ? (item.inbox ?? null) : null;
  const rewritten = inbox !== null && deliveryChanges({ channels, inbox: before }, { channels, inbox }).length > 0;
  return {
    ok: true,
    delivery: { channels, inbox },
    changed: moved || rewritten,
    body: { ...(moved ? { channels } : {}), ...(rewritten ? { inbox } : {}) },
  };
}

/** One row of an edit beside what it changed; null for none. */
export type DeliveryChange = Readonly<{ key: "channels" | "title" | "summary" | "link"; label: string; before: string | null; after: string | null }>;

const INBOX_PART: ReadonlyArray<Readonly<{ key: "title" | "summary" | "link"; label: string }>> = [
  { key: "title", label: "Kutu başlığı" },
  { key: "summary", label: "Kutu özeti" },
  { key: "link", label: "Kutu bağlantısı" },
];

const channelNames = (channels: SendChannels) => orderedChannels(channels).map((channel) => CHANNEL_LABEL[channel]).join(", ") || null;

/** What differs between two deliveries, part by part. */
export function deliveryChanges(before: Delivery, after: Delivery): DeliveryChange[] {
  const parts: DeliveryChange[] = [
    { key: "channels", label: "Kanallar", before: channelNames(before.channels), after: channelNames(after.channels) },
    ...INBOX_PART.map(({ key, label }) => ({ key, label, before: before.inbox?.[key] || null, after: after.inbox?.[key] || null })),
  ];
  return parts.filter((part) => part.before !== part.after);
}
