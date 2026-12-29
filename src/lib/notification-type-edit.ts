/**
 * One Notification type on its own page (skynotify-backend
 * `docs/notifications.md`, `docs/inbox.md`): the channels it goes by and its
 * inbox text, which an operator may change, their revisions, and the text
 * rendered by the server with the type's sample variables. What the server
 * refuses is said here in Turkish, by field.
 *
 * A server from before types could be changed answers without a `revision`:
 * the type is then shown and not changed.
 */
import type { ApiClient } from "@/lib/api/client";
import { apiErrorMessage, asApiError } from "@/lib/api/errors";
import { actionInside, blankLiterals, findActions, referencedVariables } from "@/lib/mail-render/go-template";
import {
  CHANNEL_LABEL,
  FIXED_PHONE_BODY,
  PUSH_TYPES,
  isRecord,
  mayGoToPhone,
  notificationTypeSummary,
  type NotificationChannel,
  type NotificationTypeSummary,
} from "@/lib/notification-types";
import type { ComparisonFact } from "@/lib/template-history/history";
import type { MailTemplate, VersionAuthor } from "@/lib/templates";
import type { VariableLabel } from "@/lib/variable-labels";

export type InboxText = Readonly<{ title: string; summary: string; link: string }>;
export type InboxField = keyof InboxText;

export const INBOX_FIELDS: readonly InboxField[] = ["title", "summary", "link"];
export const INBOX_FIELD_LABEL: Readonly<Record<InboxField, string>> = { title: "Başlık", summary: "Özet", link: "Bağlantı" };

const NO_TEXT: InboxText = { title: "", summary: "", link: "" };

/** The longest a text may be, in characters: as it is written, and as the person reads it (skynotify-backend requests.InboxVariant, inbox.go). */
export const INBOX_LIMITS: Readonly<Record<InboxField, { source: number; rendered: number }>> = {
  title: { source: 1000, rendered: 200 },
  summary: { source: 4000, rendered: 1000 },
  link: { source: 2048, rendered: 2048 },
};

export type NotificationTypeDetail = NotificationTypeSummary &
  Readonly<{
    /** The channels as the server has them, one this console does not know among them. */
    defaultChannels: readonly string[];
    inbox: InboxText | null;
    /** Where a change starts from; null where the type cannot be changed. */
    revision: number | null;
    /** While the type is as an operator left it: when, and who. */
    changedAt: string | null;
    changedBy: string | null;
  }>;

const textOr = (value: unknown, fallback: string | null) => (typeof value === "string" ? value : fallback);

function inboxTextOf(value: unknown): InboxText | null {
  if (!isRecord(value) || typeof value.title !== "string") return null;
  return { title: value.title, summary: textOr(value.summary, "") ?? "", link: textOr(value.link, "") ?? "" };
}

const revisionOf = (value: unknown) => (typeof value === "number" && Number.isInteger(value) ? value : null);

export function parseNotificationType(body: unknown): NotificationTypeDetail | null {
  const summary = notificationTypeSummary(body);
  if (!summary || !isRecord(body)) return null;
  return {
    ...summary,
    defaultChannels: (body.default_channels as unknown[]).filter((channel) => typeof channel === "string"),
    inbox: inboxTextOf(body.inbox),
    revision: revisionOf(body.revision),
    changedAt: textOr(body.operator_changed_at, null),
    changedBy: textOr(body.operator_changed_by_name, null),
  };
}

const typePath = (key: string) => `/notification_types/${encodeURIComponent(key)}`;

function readType(body: unknown): NotificationTypeDetail {
  const type = parseNotificationType(body);
  if (!type) throw new Error("Bildirim türü okunamadı.");
  return type;
}

/**
 * The type of the key. Where its own address is not answered but the list has
 * it (a panel that does not pass the address on yet), it is read from the
 * list, to be shown only.
 */
export async function fetchNotificationType(api: ApiClient, key: string, signal?: AbortSignal): Promise<NotificationTypeDetail> {
  try {
    return readType(await api.get<unknown>(typePath(key), { signal }));
  } catch (error) {
    if (asApiError(error).status !== 404) throw error;
    const rows = await api.get<unknown>("/notification_types", { signal });
    const listed = Array.isArray(rows) ? rows.find((row) => isRecord(row) && row.key === key) : undefined;
    if (!listed) throw error;
    return { ...readType(listed), revision: null };
  }
}

/** The template that is the type's e-mail text, by the same key; null when none is in use. */
export async function fetchEmailTemplate(api: ApiClient, key: string, signal?: AbortSignal): Promise<MailTemplate | null> {
  try {
    return await api.get<MailTemplate>(`/templates/by-key/${encodeURIComponent(key)}`, { signal });
  } catch (error) {
    if (asApiError(error).status === 404) return null;
    throw error;
  }
}

/** What the operator has in hand: the channels, and the text as typed (all empty: none). */
export type TypeDraft = Readonly<{ channels: readonly string[]; inbox: InboxText }>;

export function draftOf(type: NotificationTypeDetail): TypeDraft {
  return { channels: type.defaultChannels, inbox: type.inbox ?? NO_TEXT };
}

const sameText = (a: InboxText, b: InboxText) => INBOX_FIELDS.every((field) => a[field] === b[field]);
const sameChannels = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((channel) => b.includes(channel));

export type TypeChange = Readonly<{ default_channels?: readonly string[]; inbox?: InboxText }>;

/** What a save sends: only what changed; null when nothing did. */
export function changeOf(type: NotificationTypeDetail, draft: TypeDraft): TypeChange | null {
  const stored = draftOf(type);
  const change: TypeChange = {
    ...(sameChannels(stored.channels, draft.channels) ? {} : { default_channels: draft.channels }),
    ...(sameText(stored.inbox, draft.inbox) ? {} : { inbox: draft.inbox }),
  };
  return Object.keys(change).length > 0 ? change : null;
}

const CHANNEL_ORDER: readonly NotificationChannel[] = ["email", "inbox", "push"];

/** Whether push may be opened for the type, or already is. */
const mayPush = (type: NotificationTypeDetail) => PUSH_TYPES.has(type.key) || type.defaultChannels.includes("push");

/** What the push switch says of the phone's text. */
export const pushHint = (type: NotificationTypeDetail) =>
  FIXED_PHONE_BODY.has(type.key)
    ? "Telefona kutu başlığı gider, özet gitmez; kişi kapatabilir."
    : "Telefona giden metin kutu metnidir; kişi kapatabilir.";

/** The channels a type's page has a switch for. */
export function channelsOf(type: NotificationTypeDetail): NotificationChannel[] {
  return CHANNEL_ORDER.filter((channel) => channel !== "push" || mayPush(type));
}

/** The channels with one opened or closed: e-mail, the inbox, push, then any other as it was. */
export function withChannel(channels: readonly string[], channel: NotificationChannel, on: boolean): string[] {
  const next = channels.filter((other) => other !== channel);
  if (on) next.push(channel);
  const place = (name: string) => {
    const at = (CHANNEL_ORDER as readonly string[]).indexOf(name);
    return at === -1 ? CHANNEL_ORDER.length : at;
  };
  return next.sort((a, b) => place(a) - place(b));
}

/**
 * Why a channel's switch does not move, as the server would refuse it; null
 * when it does. `emailTemplate`: null when no template in use has the type's
 * key, undefined when that could not be read.
 */
export function channelLock(
  type: NotificationTypeDetail,
  draft: TypeDraft,
  channel: NotificationChannel,
  emailTemplate: unknown,
): string | null {
  const on = draft.channels.includes(channel);
  if (channel === "email" && on && type.required && type.defaultChannels.includes("email")) return "Zorunlu türde e-posta kapatılamaz.";
  if (channel === "email" && !on && emailTemplate === null && !type.defaultChannels.includes("email")) return "Bu türün posta şablonu yok.";
  if (channel === "inbox" && on && draft.channels.includes("push")) return "Anlık bildirim açıkken kapatılamaz.";
  if (channel === "push" && !on && !draft.channels.includes("inbox")) return "Önce uygulama içi kutuyu aç.";
  if (on && draft.channels.length === 1) return "En az bir kanal açık kalır.";
  return null;
}

/** How many characters the server counts: code points, as Go's utf8.RuneCountInString does. */
export function characterCount(text: string): number {
  return [...text].length;
}

export type FieldProblems = Readonly<Partial<Record<InboxField, string>>>;

/**
 * The first field a text reads that may not stand on a lock screen
 * (mayGoToPhone), an item's ({{$item.URL}}) among them; null when there
 * is none. Leave a possible typo in an edited field to the server. A stored
 * field can outlive its sample or template, so check every name in it.
 */
function privateField(type: NotificationTypeDetail, labels: readonly VariableLabel[] | null | undefined, field: InboxField, text: string, edited: boolean): string | null {
  const names = findActions(text).flatMap(({ start, end }) => {
    const code = blankLiterals(actionInside(text.slice(start, end)) ?? "");
    return [...code.matchAll(/\.([\p{L}_][\p{L}\p{N}_]*)/gu)].map(([, name]) => name);
  });
  const mistyped = (name: string) =>
    edited && type.sample !== null && !(name in type.sample) && !labels?.some((label) => label.name === name) && referencedVariables(text).includes(name);
  return names.find((name) => !mayGoToPhone(type.key, field, name) && !mistyped(name)) ?? null;
}

/**
 * What can be said of the text before the server is asked: an empty title, a
 * text longer than it takes, and, where the type may go by push, a field that
 * may not stand on a lock screen. A stored text with such a field does not
 * hold back closing push.
 */
export function textProblems(type: NotificationTypeDetail, draft: TypeDraft, labels?: readonly VariableLabel[] | null): FieldProblems {
  const problems: Partial<Record<InboxField, string>> = {};
  const needed = draft.channels.includes("inbox") || type.inbox !== null || !sameText(draft.inbox, NO_TEXT);
  if (needed && draft.inbox.title.trim() === "") problems.title = "Başlık boş olamaz.";
  for (const field of INBOX_FIELDS) {
    const { source } = INBOX_LIMITS[field];
    if (characterCount(draft.inbox[field]) > source) problems[field] = `En çok ${source} karakter yazılabilir.`;
  }
  const push = draft.channels.includes("push");
  const stored = draftOf(type).inbox;
  if (mayPush(type) && (push || !sameText(draft.inbox, stored))) {
    for (const field of INBOX_FIELDS) {
      const name = privateField(type, labels, field, draft.inbox[field], draft.inbox[field] !== stored[field]);
      if (name) problems[field] ??= push
        ? `“${name}” kullanılamaz; bu metin telefonda da görünür.`
        : `“${name}” kullanılamaz. Anlık bildirim açılırsa bu metin telefonda da görünür.`;
    }
  }
  return problems;
}

function problemText(field: InboxField, code: unknown, name: unknown): string {
  const named = typeof name === "string" && name !== "" ? name : null;
  switch (code) {
    case "syntax":
      return "Değişkenlerin yazımı bozuk.";
    case "unknown_variable":
      return named ? `Bu türde “${named}” değişkeni yok.` : "Bu türde böyle bir değişken yok.";
    case "not_allowed":
      return named ? `Kutu metninde “${named}” kullanılamaz.` : "Kutu metninde kullanılamayan bir işlem var.";
    case "empty":
      return "Örnek değerlerle boş kalıyor.";
    case "too_long":
      return `Örnek değerlerle ${INBOX_LIMITS[field].rendered} karakteri aşıyor.`;
    case "link_not_allowed":
      return "Tek / ile başlayan bir uygulama yolu ya da https:// ile yazılmış bir yildizskylab.com adresi olmalı.";
    default:
      return "Örnek değerlerle oluşturulamıyor.";
  }
}

const isField = (value: unknown): value is InboxField => INBOX_FIELDS.includes(value as InboxField);

export type TypeProblem = Readonly<{
  message: string;
  /** What is wrong with each field of the inbox text; empty when it is not about the text. */
  fields: FieldProblems;
  /** Someone else wrote the type first: only reading it again helps. */
  conflict: boolean;
}>;

/** Why the server refused a change, a restore or a preview. */
export function typeProblem(error: unknown): TypeProblem {
  const { code, params } = asApiError(error);
  const fields: Partial<Record<InboxField, string>> = {};
  if (code === "notification_type.unknown_variable" && isField(params?.field)) {
    fields[params.field] = problemText(params.field, "unknown_variable", params.name);
  }
  if (code === "notification_type.inbox_variant_invalid" && Array.isArray(params?.errors)) {
    // The first of a field is said; the next comes up once that one is mended.
    for (const raw of params.errors) if (isRecord(raw) && isField(raw.field)) fields[raw.field] ??= problemText(raw.field, raw.code, raw.name);
  }
  return { message: apiErrorMessage(error), fields, conflict: code === "notification_type.revision_conflict" };
}

/** A type as a change left it, and whether the names its text uses could not be checked (no sample variables). */
export type ChangedType = Readonly<{ type: NotificationTypeDetail; unchecked: boolean }>;

function changedType(body: unknown): ChangedType {
  return { type: readType(body), unchecked: isRecord(body) && Array.isArray(body.warnings) && body.warnings.includes("no_sample") };
}

export async function changeNotificationType(api: ApiClient, key: string, revision: number, change: TypeChange): Promise<ChangedType> {
  return changedType(await api.patch<unknown>(typePath(key), { revision, ...change }));
}

/** Writes the channels and the text of `from` as the type's next revision; `revision` is the one it is at. */
export async function restoreTypeRevision(api: ApiClient, key: string, from: number, revision: number): Promise<ChangedType> {
  return changedType(await api.post<unknown>(`${typePath(key)}/revisions/${from}/restore`, { revision }));
}

/**
 * What the preview is filled with: the type's own sample variables (left to
 * the server), or, for a type that has none, each name the text uses as
 * «Name».
 */
export function previewVariables(type: Pick<NotificationTypeDetail, "sample">, text: InboxText): Record<string, string> | undefined {
  if (type.sample) return undefined;
  const names = INBOX_FIELDS.flatMap((field) => {
    try {
      return referencedVariables(text[field]);
    } catch {
      // The server says what is wrong with it.
      return [];
    }
  });
  return Object.fromEntries(names.map((name) => [name, `«${name}»`]));
}

export async function previewInboxText(
  api: ApiClient,
  type: Pick<NotificationTypeDetail, "key" | "sample">,
  text: InboxText,
  signal?: AbortSignal,
): Promise<InboxText> {
  const variables = previewVariables(type, text);
  const rendered = inboxTextOf(await api.post<unknown>(`${typePath(type.key)}/inbox/preview`, { inbox: text, ...(variables ? { variables } : {}) }, { signal }));
  if (!rendered) throw new Error("Önizleme okunamadı.");
  return rendered;
}

/**
 * The sample variables a text can print as they are: a list or an object is
 * not a word to put in a sentence. Where the type may go by push, only what
 * one of its fields may send to the phone.
 */
export function insertableVariables(type: NotificationTypeDetail): string[] {
  return Object.entries(type.sample ?? {})
    .filter(([, value]) => typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    .filter(([name]) => !mayPush(type) || INBOX_FIELDS.some((field) => mayGoToPhone(type.key, field, name)))
    .map(([name]) => name)
    .sort();
}

export const REVISION_PAGE_SIZE = 10;

export type TypeSnapshot = Readonly<{
  category: string | null;
  required: boolean;
  lane: string;
  channels: readonly string[];
  inbox: InboxText | null;
}>;

export type TypeRevision = Readonly<{
  revision: number;
  author: VersionAuthor;
  createdAt: string;
  current: boolean;
  snapshot: TypeSnapshot;
}>;

function typeRevision(value: unknown): TypeRevision | null {
  if (!isRecord(value) || !isRecord(value.snapshot) || !isRecord(value.author)) return null;
  const revision = revisionOf(value.revision);
  if (revision === null || typeof value.created_at !== "string") return null;
  const { snapshot, author } = value;
  return {
    revision,
    author: { kind: author.kind === "seed" ? "template_seed" : "operator", sub: textOr(author.sub, null), name: textOr(author.name, null) },
    createdAt: value.created_at,
    current: value.current === true,
    snapshot: {
      category: textOr(snapshot.category, null),
      required: snapshot.required === true,
      lane: textOr(snapshot.lane, "") ?? "",
      channels: Array.isArray(snapshot.default_channels) ? snapshot.default_channels.filter((channel) => typeof channel === "string") : [],
      inbox: inboxTextOf(snapshot.inbox),
    },
  };
}

/** One page of the type's revisions, newest first. */
export async function fetchTypeRevisions(api: ApiClient, key: string, page: number, signal?: AbortSignal) {
  const _start = (page - 1) * REVISION_PAGE_SIZE;
  const answer = await api.getPage<unknown>(`${typePath(key)}/revisions`, { query: { _start, _end: _start + REVISION_PAGE_SIZE }, signal });
  const revisions = answer.items.map(typeRevision);
  if (revisions.some((revision) => revision === null)) throw new Error("Sürümler okunamadı.");
  return { revisions: revisions as TypeRevision[], total: answer.total };
}

const LANE_LABEL: Readonly<Record<string, string>> = { system: "Öncelikli", bulk: "Toplu" };

/** The queue lane in words: `system` never waits behind a bulk send. */
export const laneLabel = (lane: string) => LANE_LABEL[lane] ?? lane;

const channelNames = (channels: readonly string[]) => channels.map((channel) => CHANNEL_LABEL[channel as NotificationChannel] ?? channel).join(", ") || "Kanal yok";

/** Two revisions in words: the channels and the text always; what only the repo's seed writes where it differs. */
export function revisionFacts(older: TypeSnapshot, newer: TypeSnapshot): ComparisonFact[] {
  const fact = (label: string, kind: "text" | "mode", a: string | null, b: string | null): ComparisonFact => ({ label, kind, older: a, newer: b, same: a === b });
  const text = (snapshot: TypeSnapshot, field: InboxField) => snapshot.inbox?.[field] || null;
  const seeds = [
    fact("Zorunlu", "mode", older.required ? "Evet" : "Hayır", newer.required ? "Evet" : "Hayır"),
    fact("Kategori", "mode", older.category, newer.category),
    fact("Kuyruk", "mode", laneLabel(older.lane), laneLabel(newer.lane)),
  ];
  return [
    fact("Kanallar", "mode", channelNames(older.channels), channelNames(newer.channels)),
    ...INBOX_FIELDS.map((field) => fact(INBOX_FIELD_LABEL[field], "text", text(older, field), text(newer, field))),
    ...seeds.filter(({ same }) => !same),
  ];
}
