/**
 * Where a send goes (skynotify-backend docs/inbox.md): by e-mail, to the
 * in-app inbox of its people, or both. A send and a request for approval say
 * it in `channels`, what the inbox items say in `inbox`, and how many were
 * written, and why others got none, in counts. A backend before the channels
 * says none of these: the screens then read as before.
 */
import type { ApiError } from "./api/errors";
import { CHANNEL_LABEL, type NotificationChannel } from "./notification-types";
import { formatCount } from "./sends";

/** A send has no push: only a service's notification goes to a phone. */
export type SendChannel = Exclude<NotificationChannel, "push">;
export type SendChannels = readonly SendChannel[];

/** What an inbox item says: plain text, with an in-app path or a club address to open. */
export type InboxMessage = Readonly<{ title: string; summary: string; link: string | null }>;

/**
 * The inbox items written, and who got none, by why. Whether an item was read
 * is not told. A Team's leader reads of a few people only how many got none:
 * the reasons are null and everyone is in `reason_withheld`.
 */
export type InboxCounts = Readonly<{
  written: number;
  skipped: Readonly<Partial<Record<InboxSkip, number | null> & { reason_withheld: number }>>;
}>;

export type InboxSkip = "no_account" | "preference" | "no_consent" | "disabled" | "already_received";

const ORDER: SendChannels = ["email", "inbox"];

/** The channels as the screens list them, e-mail first; none for a backend that does not say. */
export const orderedChannels = (channels: SendChannels | null | undefined): SendChannels => ORDER.filter((channel) => channels?.includes(channel));

/** "E-posta", "Uygulama içi kutu", "E-posta ve uygulama içi kutu"; null when the backend does not say. */
export function channelsText(channels: SendChannels | null | undefined): string | null {
  const [first, ...rest] = orderedChannels(channels).map((channel) => CHANNEL_LABEL[channel]);
  if (!first) return null;
  return [first, ...rest.map((label) => label.toLocaleLowerCase("tr-TR"))].join(" ve ");
}

export const goesToInbox = (item: Readonly<{ channels?: SendChannels | null }>) => item.channels?.includes("inbox") === true;

/** Whether it sends mail: one of a backend before the channels does. */
export const goesByMail = (item: Readonly<{ channels?: SendChannels | null }>) => !item.channels || item.channels.includes("email");

const SKIP_LABEL: Readonly<Record<InboxSkip, string>> = {
  no_account: "hesabı yok",
  preference: "bu bildirimi kapatmış",
  no_consent: "duyuru izni yok",
  disabled: "hesabı kapalı",
  already_received: "daha önce almış",
};

/** Why some got no inbox item, each reason with how many: "3 kişi: hesabı yok". Empty when everyone got one. */
export function inboxSkips({ skipped }: Pick<InboxCounts, "skipped">): string[] {
  return (Object.keys(SKIP_LABEL) as InboxSkip[]).filter((why) => skipped[why]).map((why) => `${formatCount(skipped[why] ?? 0)} kişi: ${SKIP_LABEL[why]}`);
}

/** How many got none. */
export const inboxSkippedTotal = ({ skipped }: Pick<InboxCounts, "skipped">) => Object.values(skipped).reduce<number>((sum, count) => sum + (count ?? 0), 0);

/** The most an inbox item says, in characters. */
export const INBOX_LIMITS = { title: 200, summary: 1000 } as const;

const INBOX_PART: ReadonlyMap<unknown, string> = new Map([
  ["title", "Kutu başlığı"],
  ["summary", "Kutu özeti"],
  ["link", "Kutu bağlantısı"],
]);

/** What the API found wrong with the inbox text (`params.part`, `params.reason`). */
export function inboxProblem(error: ApiError): string {
  const { part, reason } = error.params ?? {};
  const name = INBOX_PART.get(part) ?? "Kutu metni";
  switch (reason) {
    case "empty":
      return `${name} boş olamaz.`;
    case "too_long":
      return part === "title" || part === "summary" ? `${name} en çok ${INBOX_LIMITS[part]} karakter olur.` : `${name} çok uzun.`;
    case "variable":
      return `${name} değişken ({{…}}) içeremez.`;
    case "contact":
      return `${name} e-posta adresi ya da telefon numarası içeremez.`;
    case "web_address":
      return `${name} yalnız yildizskylab.com adresi içerebilir.`;
    case "link_not_allowed":
      return `${name} uygulama içi bir yol (/events/…) ya da https ile başlayan bir yildizskylab.com adresi olmalı.`;
    default:
      return `${name} kabul edilmedi.`;
  }
}
