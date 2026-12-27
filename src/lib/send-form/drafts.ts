/**
 * Drafts of a send, kept on the server for their owner alone
 * (skynotify-backend docs/gonderim-taslagi.md): the send form as it was left,
 * opened again in any tab or on any device. Nothing of a draft goes out
 * before it is sent.
 *
 * A draft holds what a send to a list or to people carries. A Forms source
 * expires and Teams go only for approval: neither is kept with it.
 */
import type { ApiClient } from "../api/client";
import { asApiError } from "../api/errors";
import type { DeliveryInput } from "../mail-approvals/plan";
import { inputFromVariables } from "../mail-approvals/edit";
import type { ComposePrefill } from "../mail-approvals/edit";
import { APPROVAL_PEOPLE_LIMIT, type ApprovalRecipient } from "../mail-approvals/approvals";
import { freeBodyFromSource } from "../mail-render/free-body";
import { readFreeBody } from "../mail-render/free-body-read";
import { visualSource } from "../mail-render/visual-document";
import type { ListRow } from "../mailing-lists";
import type { MailTemplate } from "../templates";
import type { SendAccess } from "./access";
import { peopleProblems, sentRowIndexes, type PersonRow } from "./audience";
import { MAIL_ALONE, deliveryFields, type DeliveryFields } from "./delivery";
import { fieldValues, variableFields, type FieldInput } from "./fields";
import { purposeChoiceOf, type PurposeChoice, type PurposeFields, type StoredPurpose } from "./purpose";
import { FREE_BODY_VARIABLE, FREE_TEMPLATE_KEY, type CreatedSend, type ListSendRequest, type SingleSendRequest } from "./send";

const PATH = "/mail_task_drafts";

/** The drafts' page, and the send form with one open. */
export const DRAFTS_PATH = "/mail-tasks/drafts";
export const draftHref = (id: string) => `/mail-tasks/create?draft=${encodeURIComponent(id)}`;

/** What a draft holds, as a write sends it whole. */
export type DraftContent = Readonly<{
  template_id: string | null;
  /** A list or a Keycloak group; or `recipients`, never both. */
  mail_list_id: string | null;
  recipients: readonly ApprovalRecipient[];
  body_variables: Readonly<Record<string, string>>;
  tracking: boolean;
  purpose: string | null;
  category: string | null;
  transactional_statement: boolean | null;
  commercial_content_absent: boolean | null;
  own_event_statement: boolean | null;
  scheduled_at: string | null;
  /** Where it goes, `email` or `inbox`; null is e-mail alone. */
  channels: readonly string[] | null;
  /** What its inbox items say. */
  inbox: InboxText | null;
}>;

type InboxText = Readonly<{ title: string; summary: string; link: string }>;

/** A draft as the list has it. */
export type DraftRow = Readonly<{
  id: string;
  template_id: string | null;
  template_name: string | null;
  /** Its Subject variable's text; null for none, absent from a backend before it. */
  subject?: string | null;
  mail_list_id: string | null;
  /** Null for a Keycloak group. */
  mail_list_name: string | null;
  recipient_count: number;
  revision: number;
  updated_at: string;
}>;

/** A draft whole. */
export type StoredDraft = DraftRow &
  StoredPurpose &
  Readonly<{
    recipients: readonly ApprovalRecipient[];
    body_variables: Readonly<Record<string, unknown>> | null;
    tracking: boolean;
    scheduled_at: string | null;
    /** Absent from a backend whose drafts have no channels; as is `inbox`. */
    channels?: readonly string[] | null;
    inbox?: InboxText | null;
  }>;

const at = (id: string) => `${PATH}/${encodeURIComponent(id)}`;

/** The viewer's drafts, last written first; null from a server that keeps none. */
export async function fetchDrafts(api: ApiClient, signal?: AbortSignal): Promise<DraftRow[] | null> {
  try {
    return (await api.get<DraftRow[] | null>(PATH, { signal })) ?? [];
  } catch (error) {
    if (keepsNoDrafts(asApiError(error).status)) return null;
    throw error;
  }
}

/** What a server without the drafts' routes answers: 404, or 405 where the address is another route's. */
export const keepsNoDrafts = (status: number) => status === 404 || status === 405;

export const fetchDraft = (api: ApiClient, id: string, signal?: AbortSignal) => api.get<StoredDraft>(at(id), { signal });

/** Writes a draft whole over `revision`, the one read, or 0 for a new one. */
export const saveDraft = (api: ApiClient, id: string, content: DraftContent, revision: number) => api.put<StoredDraft>(at(id), { revision, ...content });

export async function deleteDraft(api: ApiClient, id: string): Promise<void> {
  try {
    await api.delete(at(id));
  } catch (error) {
    // Deleted already, here or in another tab.
    if (asApiError(error).status !== 404) throw error;
  }
}

/** Sends a draft as it is at `revision`, once whatever becomes of the answer: the same `key` gets the first answer again. One send for a list; one a person, in the draft's order. */
export async function sendDraft(api: ApiClient, id: string, revision: number, key: string): Promise<CreatedSend[]> {
  const { tasks } = await api.post<{ tasks: CreatedSend[] }>(`${at(id)}/send`, { revision }, { headers: { "Idempotency-Key": key } });
  return tasks;
}

// ---------------------------------------------------------------------------
// The form as a draft

const NO_PURPOSE = { purpose: null, category: null, transactional_statement: null, commercial_content_absent: null, own_event_statement: null };

/** The channels as a draft keeps them: null for mail alone. */
const keptDelivery = ({ channels, inbox }: Partial<DeliveryFields>): Pick<DraftContent, "channels" | "inbox"> => (channels && inbox ? { channels, inbox } : { channels: null, inbox: null });

const hasText = ({ title, summary, link }: InboxText) => title !== "" || summary !== "" || link !== "";

/** Where the form goes, and its inbox text though the inbox is not picked, or not open to its audience: it is there when it is picked again. */
function typedDelivery(delivery: DeliveryInput): Pick<DraftContent, "channels" | "inbox"> {
  const typed = deliveryFields({ ...delivery, inbox: true }).inbox;
  return delivery.inbox || !typed || !hasText(typed) ? keptDelivery(deliveryFields(delivery)) : { channels: null, inbox: typed };
}

/** What the form holds that a draft keeps. */
export type DraftForm = Readonly<{
  template: MailTemplate | null;
  fields: FieldInput;
  audience: "list" | "people" | "team" | "form";
  listId: string | null;
  people: readonly PersonRow[];
  tracking: boolean;
  /** The purpose the send would carry, and the statements as they are ticked; null while the backend takes none. */
  purpose: PurposeFields | null;
  statements: Pick<PurposeChoice, "transactional" | "commercialAbsent">;
  /** The time picked, passed or not: one that passed is asked for again, never taken for "at once". */
  scheduledAt: string | null;
  /** Where it goes, as the send would (delivery.ts deliveryFor); its inbox text is kept whether or not it goes there. */
  delivery: DeliveryInput;
  /** The server's inbox is off: it takes no draft that names one. */
  inboxOff?: boolean;
}>;

export type FormDraft = Readonly<{
  content: DraftContent;
  /** What the form holds and the draft does not, in words. */
  left: readonly string[];
  /** Why the form cannot be kept as it is; null when it can. */
  problem: string | null;
}>;

/** The form's values by name, whether or not they may be sent; the markup field no draft can hold yet. */
function draftVariables(template: MailTemplate | null, input: FieldInput): { variables: Record<string, string>; problem: string | null } {
  const fields = template ? variableFields(template) : [];
  const markup = template ? fields.filter((field) => field.kind === "rich").map(({ name, label }) => ({ name, label })) : Object.keys(input.rich).map((name) => ({ name, label: "Metin" }));
  for (const { name, label } of markup) {
    const body = input.rich[name] === undefined ? null : freeBodyFromSource(input.rich[name]);
    // Kept as empty it would take the text saved before.
    if (body && !body.ok) return { variables: {}, problem: `${label}: ${body.problems.join("; ")}` };
  }
  if (template) return { variables: fieldValues(fields, input), problem: null };
  const typed = Object.entries(input.values).filter(([, value]) => value.trim() !== "");
  const written = markup.map(({ name }) => {
    const body = freeBodyFromSource(input.rich[name]);
    return [name, body.ok ? body.html : ""] as const;
  });
  return { variables: Object.fromEntries([...typed, ...written]), problem: null };
}

const INBOX_HELD = "Uygulama içi kutu kapalı. Kutu metnin silinmesin diye taslak eski hâliyle duruyor.";

export function formDraft(form: DraftForm): FormDraft {
  const { variables, problem } = draftVariables(form.template, form.fields);
  const left: string[] = [];
  let recipients: ApprovalRecipient[] = [];
  if (form.audience === "people") {
    const rows = sentRowIndexes(form.people);
    const check = peopleProblems(form.people);
    const valid = check.people.filter((_, index) => !check.rows[rows[index]].email);
    recipients = valid.slice(0, APPROVAL_PEOPLE_LIMIT).map(({ name, email }) => ({ email, full_name: name }));
    if (valid.length < rows.length) left.push(`Adresi eksik ya da hatalı ${rows.length - valid.length} kişi kaydedilmedi.`);
    if (valid.length > APPROVAL_PEOPLE_LIMIT) left.push(`Yalnız ilk ${APPROVAL_PEOPLE_LIMIT} kişi kaydedildi.`);
  } else if (form.audience === "team") {
    left.push("Ekip seçimi kaydedilmez.");
  }
  const { purpose, statements } = form;
  const delivery = typedDelivery(form.delivery);
  // Written without its inbox text the draft would lose it.
  const inboxHeld = form.inboxOff === true && delivery.inbox !== null;
  return {
    content: {
      template_id: form.template?.id ?? null,
      mail_list_id: form.audience === "list" ? form.listId : null,
      recipients,
      body_variables: variables,
      tracking: form.tracking,
      ...NO_PURPOSE,
      ...(purpose
        ? {
            purpose: purpose.purpose,
            category: purpose.category ?? null,
            // As ticked: purposeFields says what a send that may go would carry.
            ...(purpose.purpose === "islem" ? { transactional_statement: statements.transactional } : { commercial_content_absent: statements.commercialAbsent }),
            own_event_statement: purpose.own_event_statement ?? null,
          }
        : {}),
      scheduled_at: form.scheduledAt,
      ...(inboxHeld ? keptDelivery({}) : delivery),
    },
    left,
    problem: problem ?? (inboxHeld ? INBOX_HELD : null),
  };
}

/** Where a draft goes, as the form holds it, and its inbox text though it does not go there. */
function draftDelivery({ channels, inbox }: Pick<StoredDraft, "channels" | "inbox">): DeliveryInput {
  const text = { title: inbox?.title ?? "", summary: inbox?.summary ?? "", link: inbox?.link ?? "" };
  return channels?.includes("inbox") ? { email: channels.includes("email"), inbox: true, ...text } : { ...MAIL_ALONE, ...text };
}

/** What the server holds of a draft, as a write would send it. */
export const storedContent = (draft: StoredDraft): DraftContent => ({
  template_id: draft.template_id,
  mail_list_id: draft.mail_list_id,
  recipients: draft.recipients,
  body_variables: (draft.body_variables ?? {}) as Record<string, string>,
  tracking: draft.tracking,
  purpose: draft.purpose ?? null,
  category: draft.category ?? null,
  transactional_statement: draft.transactional_statement ?? null,
  commercial_content_absent: draft.commercial_content_absent ?? null,
  own_event_statement: draft.own_event_statement ?? null,
  scheduled_at: draft.scheduled_at,
  ...typedDelivery(draftDelivery(draft)),
});

/** Whether a draft holds something its author typed: a template or a list picked alone is not worth one. */
export const worthKeeping = (content: DraftContent) =>
  content.recipients.length > 0 || Object.values(content.inbox ?? {}).some((value) => value !== "") || Object.values(content.body_variables).some((value) => value !== "");

/** The send as confirmed, to be written before it is sent; null for more people than a draft holds. */
export function sendContent(requests: readonly [ListSendRequest] | readonly SingleSendRequest[], scheduledAt: string | null): DraftContent | null {
  const [first] = requests;
  if (!first || requests.length > APPROVAL_PEOPLE_LIMIT) return null;
  const list = "mail_list_id" in first ? first.mail_list_id : null;
  return {
    template_id: first.template_id,
    mail_list_id: list,
    recipients: list === null ? (requests as readonly SingleSendRequest[]).map((to) => ({ email: to.recipient_email, full_name: to.recipient_full_name })) : [],
    body_variables: first.body_variables,
    tracking: first.tracking === true,
    purpose: first.purpose ?? null,
    category: first.category ?? null,
    transactional_statement: first.transactional_statement ?? null,
    commercial_content_absent: first.commercial_content_absent ?? null,
    own_event_statement: first.own_event_statement ?? null,
    scheduled_at: scheduledAt,
    ...keptDelivery("mail_list_id" in first ? first : {}),
  };
}

// ---------------------------------------------------------------------------
// A draft in the form, and in the list

/** The form's fields as written values fill them, and what is not as it was written; without a template, the values by name, for the one picked next. */
export function filledFields(template: MailTemplate | null, variables: Readonly<Record<string, unknown>>): FieldInput & Readonly<{ notes: string[] }> {
  if (template) {
    const fields = variableFields(template);
    const { input, inexact } = inputFromVariables(fields, variables);
    return { ...input, notes: inexact.map((name) => `${fields.find((field) => field.name === name)?.label ?? name} görsel düzenleyiciye birebir aktarılamadı: göndermeden önce bak.`) };
  }
  const values: Record<string, string> = {};
  const rich: Record<string, string> = {};
  for (const [name, value] of Object.entries(variables)) {
    const text = typeof value === "string" ? value : "";
    if (name === FREE_BODY_VARIABLE) rich[name] = visualSource(readFreeBody(text).document);
    else values[name] = text;
  }
  return { values, rich, notes: [] };
}

/** The send form as a draft fills it, and what could not be filled as it was. */
export function draftPrefill(draft: StoredDraft, { templates, lists, access }: { templates: readonly MailTemplate[]; lists: readonly ListRow[]; access: SendAccess }): ComposePrefill {
  const notes: string[] = [];
  const template = templates.find((candidate) => candidate.id === draft.template_id) ?? null;
  if (draft.template_id && !template) notes.push(`Taslağın şablonu${draft.template_name ? ` (“${draft.template_name}”)` : ""} arşivlenmiş ya da silinmiş. Bir şablon seç.`);

  let listId: string | null = null;
  if (draft.mail_list_id) {
    listId = access.list ? (lists.find((list) => list.id === draft.mail_list_id)?.id ?? null) : null;
    if (listId === null) notes.push(access.list ? "Taslağın listesi artık yok ya da arşivlenmiş. Bir liste seç." : "Taslağın listesini artık göremiyorsun. Kişi ekle.");
  }

  const delivery = draftDelivery(draft);

  const filled = filledFields(template, draft.body_variables ?? {});
  notes.push(...filled.notes);

  return {
    // A free announcement and a template are chosen apart; with neither yet, a template is what is missing.
    what: template?.key === FREE_TEMPLATE_KEY ? "free" : "template",
    templateId: template?.id ?? null,
    // None chosen yet: the form starts on the viewer's own.
    audience: draft.mail_list_id && access.list ? "list" : draft.recipients.length > 0 ? "people" : null,
    listId,
    people: draft.recipients.map(({ email, full_name }) => ({ name: full_name, email })),
    values: filled.values,
    rich: filled.rich,
    notes,
    tracking: draft.tracking,
    purpose: purposeChoiceOf(draft),
    ...(delivery.inbox || hasText(delivery) ? { delivery } : {}),
    ...(draft.scheduled_at ? { scheduledAt: draft.scheduled_at } : {}),
  };
}

/** What a draft is called in the list: its subject, else its template. */
export const draftName = (row: Pick<DraftRow, "subject" | "template_name">): string => row.subject || row.template_name || "Şablon seçilmedi";

/** Who a draft goes to, in the list. */
export function draftAudience(row: Pick<DraftRow, "mail_list_id" | "mail_list_name" | "recipient_count">): string {
  if (row.mail_list_id) return row.mail_list_name ?? "Kulüp grubu";
  return row.recipient_count > 0 ? `${row.recipient_count} kişi` : "Seçilmedi";
}
