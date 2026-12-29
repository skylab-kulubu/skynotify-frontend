/**
 * Notification types (skynotify-backend `docs/notifications.md`, ADR 0070):
 * what core may send a person by `POST /v1/notifications`, each with the
 * Mail template of the same key as its e-mail text. The console shows a
 * template's type beside it (iletişim-servisi 10, dilim 2): its category,
 * whether it is required and its default channels. The Template seed writes
 * the types; an operator changes a type's channels and inbox text on its own
 * page (notification-type-edit.ts).
 */
import type { ApiClient } from "@/lib/api/client";
import { fillSampleValues } from "@/lib/mail-render/preview";
import type { MailTemplate } from "@/lib/templates";
import type { VariableLabel } from "@/lib/variable-labels";

export type NotificationChannel = "email" | "inbox" | "push";

export type NotificationTypeSummary = Readonly<{
  key: string;
  category: string | null;
  required: boolean;
  channels: readonly NotificationChannel[];
  lane: "system" | "bulk";
  archived: boolean;
  /** The inbox text's title as it is written, its variables unfilled; null for a type without one. */
  inboxTitle: string | null;
  /** One notification's variables, made up: the names a text may use. Null when the type has none on record. */
  sample: Readonly<Record<string, unknown>> | null;
}>;

/** The types' addresses, beside the templates: who may read those may read these. */
export const notificationTypeHref = {
  index: "/templates/types",
  show: (key: string) => `/templates/types/${encodeURIComponent(key)}`,
} as const;

export const CHANNEL_LABEL: Readonly<Record<NotificationChannel, string>> = {
  email: "E-posta",
  inbox: "Uygulama içi kutu",
  push: "Anlık bildirim",
};

/**
 * The types push may be opened for: the app has a notification channel and
 * core a preference for them (skynotify-backend internal/push, Sends), and
 * their inbox text may be read on a lock screen. core.event-cancelled is left
 * out: its inbox summary is the reason the organizer wrote.
 */
export const PUSH_TYPES: ReadonlySet<string> = new Set([
  "event.ticket-created",
  "event.ticket-cancelled",
  "event.waitlist-promoted",
  "event.updated",
  "event.changed",
  "core.event-reinstated",
  "event.door-staff-added",
  "core.event-co-organizer-added",
  "core.event-co-organizer-removed",
  "event.reminder",
  "core.feedback-request",
  "core.feedback-reminder",
  // core lets these go by push only while its phone preferences are on.
  "core.certificate",
  "core.award-certificate",
  "core.certificate-revoked",
  "competition.entry-added",
  "competition.entry-removed",
  "club.team-membership",
  "club.role-membership",
  "club.group-membership",
  "club.app-role",
  "club.management-term",
  "account.security-alert",
  "team.task.assigned",
  "team.task.returned",
  "team.task.reviewed",
  "team.task.due-soon",
  "team.task.changed",
]);

/**
 * The types whose summary the phone does not show: it holds a task's title,
 * which somebody typed, and SkyNotify sends a fixed sentence in its place
 * (skynotify-backend internal/push, FixedBody).
 */
export const FIXED_PHONE_BODY: ReadonlySet<string> = new Set([...PUSH_TYPES].filter((key) => key.startsWith("team.task.")));

/**
 * What the inbox text of a type that may go by push reads: it stands on a lock
 * screen too. No Ticket code or link, no reason, note or person's name. Title
 * is an item's, of the feedback forms (`Items`), whose link is personal.
 * Keep this list in sync by hand with skynotify-backend's lockScreenFields.
 * When either list changes, update the other too.
 */
export const LOCK_SCREEN_FIELDS: ReadonlySet<string> = new Set([
  "EventId",
  "EventName",
  "EventDate",
  "EventStart",
  "StartsAt",
  "EndsAt",
  "Venue",
  "NewStartsAt",
  "NewEndsAt",
  "NewVenue",
  "ChangeSummary",
  "ChangedFields",
  "CancelledBy",
  "TeamName",
  "OwnerTeam",
  "Items",
  "Title",
]);

/** A type's own fields besides them; by hand with skynotify-backend's lockScreenTypeFields. */
const LOCK_SCREEN_TYPE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  "club.team-membership": ["Action", "Role"],
  "club.role-membership": ["GroupName", "Action"],
  "club.group-membership": ["GroupName", "Action"],
  "club.app-role": ["AppName", "RoleName", "Action"],
  "club.management-term": ["Notice", "Self", "Count", "GroupName"],
  "account.security-alert": ["EventTitle"],
  "core.award-certificate": ["AwardName", "CompetitionName"],
  "core.certificate-revoked": ["AwardName"],
};

/** What a type's link alone may read: the phone opens it and does not show it (lockScreenLinkFields). */
const LOCK_SCREEN_LINK_FIELDS: Readonly<Record<string, readonly string[]>> = {
  "club.management-term": ["GroupId"],
  "core.certificate": ["Serial"],
  "core.award-certificate": ["Serial"],
  "core.certificate-revoked": ["Serial"],
  ...Object.fromEntries([...FIXED_PHONE_BODY].map((key) => [key, ["TeamId", "TeamTaskId"]])),
};

/** Whether the type's title, summary or link may read the field when it goes by push. */
export function mayGoToPhone(key: string, part: "title" | "summary" | "link", name: string): boolean {
  if (part === "summary" && FIXED_PHONE_BODY.has(key)) return true;
  return (
    LOCK_SCREEN_FIELDS.has(name) ||
    (LOCK_SCREEN_TYPE_FIELDS[key]?.includes(name) ?? false) ||
    (part === "link" && (LOCK_SCREEN_LINK_FIELDS[key]?.includes(name) ?? false))
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One type as SkyNotify gives it, in the list and by its key alike; null when it is not that shape. */
export function notificationTypeSummary(value: unknown): NotificationTypeSummary | null {
  if (!isRecord(value) || typeof value.key !== "string" || typeof value.required !== "boolean") return null;
  if (value.category !== null && typeof value.category !== "string") return null;
  if (value.lane !== "system" && value.lane !== "bulk") return null;
  if (!Array.isArray(value.default_channels)) return null;
  // A channel this console does not know yet (sms) is left out, not a failure.
  const channels = value.default_channels.filter(
    (channel): channel is NotificationChannel => typeof channel === "string" && Object.hasOwn(CHANNEL_LABEL, channel),
  );
  return {
    key: value.key,
    category: value.category,
    required: value.required,
    channels,
    lane: value.lane,
    archived: value.archived_at !== null && value.archived_at !== undefined,
    inboxTitle: isRecord(value.inbox) && typeof value.inbox.title === "string" ? value.inbox.title : null,
    sample: isRecord(value.sample_variables) ? value.sample_variables : null,
  };
}

/** `GET /v1/notification_types`'s array, by key; null when it is not that shape. */
export function parseNotificationTypes(body: unknown): ReadonlyMap<string, NotificationTypeSummary> | null {
  if (!Array.isArray(body)) return null;
  const types = new Map<string, NotificationTypeSummary>();
  for (const raw of body) {
    const type = notificationTypeSummary(raw);
    if (!type) return null;
    types.set(type.key, type);
  }
  return types;
}

export async function fetchNotificationTypes(api: ApiClient, signal?: AbortSignal) {
  const types = parseNotificationTypes(await api.get<unknown>("/notification_types", { signal }));
  if (!types) throw new Error("Bildirim türleri okunamadı.");
  return types;
}

/** The channels in words, in the order the type lists them: "E-posta, Uygulama içi kutu". */
export function channelsLabel(type: NotificationTypeSummary): string {
  return type.channels.map((channel) => CHANNEL_LABEL[channel]).join(", ") || "Kanal yok";
}

/** What the type is to the person who gets it: required, or the category they choose by. */
export function notificationTypeKind(type: NotificationTypeSummary): string {
  return type.required ? "Zorunlu" : type.category ? `Kategori: ${type.category}` : "İsteğe bağlı";
}

/** One line for the template list: "Zorunlu · E-posta, Uygulama içi kutu", or the category for an optional type. */
export function notificationTypeLine(type: NotificationTypeSummary): string {
  return `${notificationTypeKind(type)} · ${channelsLabel(type)}${type.archived ? " · arşivli" : ""}`;
}

/** What naming a type takes of the template of its key: the name, and the variables' labels. */
type NamingTemplate = Pick<MailTemplate, "name" | "variable_labels">;

/**
 * The inbox title as a person reads it, filled as the previews are: a
 * variable's sample value, or «its label» without one. Null when there is
 * nothing to read.
 */
function readableInboxTitle(type: NotificationTypeSummary, labels?: readonly VariableLabel[] | null): string | null {
  return fillSampleValues(type.inboxTitle ?? "", type.sample ?? {}, { as: "text", labels }).trim() || null;
}

/**
 * The types of the inbox items a send made by hand writes (skynotify-backend
 * inbox_channel.go), by what they are called. Their items carry the send's own
 * text, never the type's, whose title is only a variable: it names nothing.
 */
const HAND_SEND_TYPES: ReadonlyMap<string, string> = new Map([
  ["operator.send", "Elle gönderim"],
  ["news.sent", "Haber gönderimi"],
]);

/** Whether the type's items take their text from the send: the type's own is used nowhere. */
export function textFromSend(key: string): boolean {
  return HAND_SEND_TYPES.has(key);
}

/** What a type is called, in the list and on its page: its template's name; without a template a hand send's name, or its inbox title; without any its key. */
export function notificationTypeName(type: NotificationTypeSummary, template: NamingTemplate | null | undefined): string {
  return template?.name ?? HAND_SEND_TYPES.get(type.key) ?? readableInboxTitle(type) ?? type.key;
}

/** A type as the list shows it. */
export type NotificationTypeRow = NotificationTypeSummary &
  Readonly<{
    name: string;
    /** The inbox title to read under the name; null when there is none, or when it is the name. */
    title: string | null;
  }>;

/** The types with their names, each from the template of its key. */
export function notificationTypeRows(
  types: Iterable<NotificationTypeSummary>,
  templates: readonly (NamingTemplate & Pick<MailTemplate, "key">)[],
): NotificationTypeRow[] {
  const byKey = new Map(templates.map((template) => [template.key, template]));
  return [...types].map((type) => {
    const template = byKey.get(type.key);
    return { ...type, name: notificationTypeName(type, template), title: template ? readableInboxTitle(type, template.variable_labels) : null };
  });
}

/** The types whose name, key or inbox title holds what was typed, by name. */
export function searchNotificationTypes(types: readonly NotificationTypeRow[], q: string): NotificationTypeRow[] {
  const typed = q.trim().toLocaleLowerCase("tr-TR");
  const holds = (text: string | null) => text !== null && text.toLocaleLowerCase("tr-TR").includes(typed);
  return types
    .filter((type) => holds(type.name) || holds(type.key) || holds(type.title))
    .sort((a, b) => a.name.localeCompare(b.name, "tr-TR") || (a.key < b.key ? -1 : 1));
}
