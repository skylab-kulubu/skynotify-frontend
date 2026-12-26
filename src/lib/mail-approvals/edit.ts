/**
 * The bodies the approval screens send (ticket 20), from the send form's
 * variable fields (ticket 16, send-form/fields.ts).
 *
 *  - A submission, and a resubmission, is the send form's request (ticket
 *    19, 21): `{template_id, mail_list_id, body_variables}` to a list,
 *    `{template_id, recipients: [{email, full_name}], body_variables}` to
 *    1..100 people, one person too (the API has no fields for one).
 *    Approvers decide it once; each person gets a send of their own.
 *  - An approver edits only the variables (ticket 18); an edit is the
 *    request's variables whole — a variable left out would read as removed —
 *    with each field they changed in its new value. A field they did not
 *    change goes back exactly as it came: a text untrimmed, a free
 *    announcement's body byte for byte, even one the Visual editor could not
 *    read back exactly (free-body-read.ts).
 *  - What an edit changed, variable by variable, is shown before it is sent
 *    or returned, and to the submitter a returned edit waits on.
 */
import { freeBodyFromSource } from "../mail-render/free-body";
import { readFreeBody } from "../mail-render/free-body-read";
import { visualSource, type VisualInline } from "../mail-render/visual-document";
import type { ListRow } from "../mailing-lists";
import type { SendAccess } from "../send-form/access";
import type { PersonRow } from "../send-form/audience";
import {
  MAILER_PROVIDED,
  fieldProblems,
  namedField,
  variableFields,
  type FieldInput,
  type FieldSource,
  type VariableField,
} from "../send-form/fields";
import type { DeliveryFields } from "../send-form/delivery";
import { purposeChoiceOf, type PurposeChoice, type PurposeFields } from "../send-form/purpose";
import { FREE_BODY_VARIABLE, FREE_TEMPLATE_KEY, type SendPlan, type TeamApprovalRequest } from "../send-form/send";
import type { TeamAudience } from "../send-form/teams";
import { audienceLabel } from "../sends";
import type { ApiClient } from "../api/client";
import { audienceFormSource, type FormSource } from "../form-mail-source";
import { isErasedAddress } from "../people";
import { goesToInbox, type InboxMessage, type SendChannels } from "../send-channels";
import { scheduleWords } from "../send-schedule";
import { fetchTemplate, fetchVersion, type MailTemplate } from "../templates";
import {
  APPROVAL_PEOPLE_LIMIT,
  type ApprovalChange,
  type ApprovalEvent,
  type ApprovalPerson,
  type ApprovalRecipient,
  type ApprovalTemplate,
  type MailApproval,
} from "./approvals";
import type { DecisionEdit } from "./decisions";
import { deliveryInput, editedDelivery, inboxTextMissing, type Delivery, type DeliveryInput, type DeliveryProblems } from "./plan";

type Variables = Readonly<Record<string, unknown>>;

/** A value as a field holds it: text as it is, another value as its JSON, none as empty. */
function asText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

const requestNames = (variables: Variables | null) => Object.keys(variables ?? {}).filter((name) => !MAILER_PROVIDED.includes(name));

/**
 * The fields of a request: the send form's, from the template version it is
 * pinned to, and one more for any value it carries that the version does not
 * use; or, when the version cannot be read (no `templates:read`, or it is
 * gone), one per value, by name — free.basic's body still in the Visual
 * editor.
 */
export function approvalFields(source: FieldSource | null, variables: Variables | null, templateKey: string | null): VariableField[] {
  const names = requestNames(variables);
  if (source) {
    const fields = variableFields(source);
    return [
      ...fields,
      ...names.filter((name) => !fields.some((field) => field.name === name)).map((name) => namedField(name, undefined, source.variable_labels)),
    ];
  }
  return names.map((name) => namedField(name, templateKey === FREE_TEMPLATE_KEY && name === FREE_BODY_VARIABLE ? "rich" : undefined));
}

/** The version a request is pinned to, as a page has it: read, being read, or why it is not. */
export type PinnedSource =
  | Readonly<{ status: "ready"; source: FieldSource }>
  /** The viewer lacks templates:read. */
  | Readonly<{ status: "noRole" }>
  /** It was asked for and could not be read. */
  | Readonly<{ status: "unreadable" }>
  | Readonly<{ status: "loading" }>;

/** Why the mail is not shown before and after an edit; null when it is. */
export function pinnedSourceNote(pinned: PinnedSource): string | null {
  switch (pinned.status) {
    case "ready":
      return null;
    case "loading":
      return "E-postanın iki hâli hazırlanıyor…";
    case "noRole":
      return "E-postanın iki hâli burada yan yana gösterilemiyor; değişen alanlar yukarıda.";
    case "unreadable":
      return "Şablonun bu isteğin bağlı olduğu sürümü okunamadı; e-postanın iki hâli yan yana gösterilemiyor. Değişen alanlar yukarıda.";
  }
}

/**
 * The version a request is pinned to, as the fields are built from it: its
 * subject and body, with the template's Required variables — none known when
 * the template cannot be read (archived since). Null when the version cannot
 * be read either: the fields are then the request's values by name.
 */
export async function fetchPinnedSource(
  api: ApiClient,
  template: Pick<ApprovalTemplate, "id" | "version_id">,
  signal?: AbortSignal,
): Promise<FieldSource | null> {
  const [row, version] = await Promise.allSettled([fetchTemplate(api, template.id, signal), fetchVersion(api, template.id, template.version_id, signal)]);
  if (version.status !== "fulfilled") return null;
  const required = row.status === "fulfilled" ? row.value : null;
  return {
    subject: version.value.subject,
    html_content: version.value.html_content,
    contract_required_variables: required?.contract_required_variables ?? [],
    operator_required_variables: required?.operator_required_variables ?? [],
    variable_labels: required?.variable_labels ?? [],
  };
}

/**
 * The form filled with a request's values: each text as it is, a markup
 * field as the Visual source read from its HTML; and the markup fields the
 * editor could not read back exactly.
 */
export function inputFromVariables(fields: readonly VariableField[], variables: Variables | null): { input: FieldInput; inexact: string[] } {
  const values: Record<string, string> = {};
  const rich: Record<string, string> = {};
  const inexact: string[] = [];
  for (const field of fields) {
    const text = asText(variables?.[field.name]);
    if (field.kind !== "rich") {
      values[field.name] = text;
      continue;
    }
    const read = readFreeBody(text);
    rich[field.name] = visualSource(read.document);
    if (!read.exact) inexact.push(field.name);
  }
  return { input: { values, rich }, inexact };
}

export type EditResult =
  | { ok: true; variables: Record<string, unknown>; changed: string[] }
  | { ok: false; problems: Record<string, string> };

/**
 * The request's variables after an edit: `original` whole, each field changed
 * from `initial` (the form as inputFromVariables filled it) to `current` in
 * its new value — a text trimmed, a markup field as its render. A field is
 * changed only when it would send something else: a text taken back to what
 * it was, or a body the editor wrote again that renders the same, is not.
 * A changed field is checked as the send form checks it.
 */
export function editedVariables(fields: readonly VariableField[], original: Variables | null, initial: FieldInput, current: FieldInput): EditResult {
  const variables: Record<string, unknown> = { ...original };
  const changed: string[] = [];
  const touched: VariableField[] = [];
  for (const field of fields) {
    if (field.kind === "rich") {
      const now = current.rich[field.name];
      if (now === undefined || now === initial.rich[field.name]) continue;
      const before = initial.rich[field.name] === undefined ? null : freeBodyFromSource(initial.rich[field.name]);
      const after = freeBodyFromSource(now);
      if (after.ok && before?.ok && before.html === after.html) continue;
      touched.push(field);
      if (after.ok) {
        variables[field.name] = after.html;
        changed.push(field.name);
      }
      continue;
    }
    const now = current.values[field.name] ?? "";
    const was = initial.values[field.name] ?? "";
    if (now === was || now.trim() === was.trim()) continue;
    touched.push(field);
    variables[field.name] = now.trim();
    changed.push(field.name);
  }
  const problems = fieldProblems(touched, current);
  return Object.keys(problems).length > 0 ? { ok: false, problems } : { ok: true, variables, changed };
}

/** An approver's edit of a request, its fields and where it goes: what is wrong with it, or what it sends. */
export type ApproverEdit =
  | Readonly<{ ok: false; problems: Readonly<Record<string, string>> | null; delivery: DeliveryProblems | null }>
  | Readonly<{
      ok: true;
      variables: Readonly<Record<string, unknown>>;
      /** The fields changed. */
      changed: readonly string[];
      /** Where it goes after the edit; null when that is not edited. */
      delivery: Delivery | null;
      /** Only the parts that changed. */
      body: DecisionEdit;
    }>;

/**
 * The edit whole: the variables as editedVariables reads them, and the
 * channels and the inbox text where the form has them (`delivery`). A request
 * that goes to the inbox alone sends no mail: its fields are left as they are.
 */
export function approverEdit(
  request: Pick<MailApproval, "body_variables" | "channels" | "inbox">,
  fields: readonly VariableField[],
  { initial, current, delivery: input }: Readonly<{ initial: FieldInput; current: FieldInput; delivery: DeliveryInput | null }>,
): ApproverEdit {
  const variables: EditResult =
    input && !input.email ? { ok: true, variables: { ...request.body_variables }, changed: [] } : editedVariables(fields, request.body_variables, initial, current);
  const delivery = input ? editedDelivery(request, input) : null;
  if (!variables.ok || (delivery && !delivery.ok)) {
    return { ok: false, problems: variables.ok ? null : variables.problems, delivery: delivery && !delivery.ok ? delivery.problems : null };
  }
  return {
    ok: true,
    variables: variables.variables,
    changed: variables.changed,
    delivery: delivery?.ok ? delivery.delivery : null,
    body: { ...(variables.changed.length > 0 ? { body_variables: variables.variables } : {}), ...(delivery?.ok ? delivery.body : {}) },
  };
}

/**
 * A value as the page shows it, or null for none: a text as it is, a free
 * announcement's body as its words — a line a block, a list's items marked —
 * never as markup (the preview shows it as mail).
 */
export function valueText(value: unknown, kind: VariableField["kind"]): string | null {
  if (value === undefined || value === null) return null;
  const text = asText(value);
  if (kind !== "rich") return text;
  const line = (content: readonly VisualInline[]) =>
    content.map((node) => (node.type === "text" ? node.text : node.type === "hardBreak" ? "\n" : "")).join("");
  return readFreeBody(text)
    .document.blocks.map((block) =>
      block.type === "list"
        ? block.items.map((item) => `• ${line(item)}`).join("\n")
        : "content" in block
          ? line(block.content)
          : "",
    )
    .join("\n");
}

export type VariableChange = Readonly<{ name: string; before: unknown; after: unknown }>;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Each variable whose value differs, before and after (null for none), in `order` and then as they come. */
export function variableChanges(before: Variables | null, after: Variables | null, order: readonly string[]): VariableChange[] {
  const names = [...new Set([...order, ...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  return names
    .filter((name) => (before && name in before) || (after && name in after))
    .filter((name) => !same(before?.[name], after?.[name]))
    .map((name) => ({ name, before: before?.[name] ?? null, after: after?.[name] ?? null }));
}

/** The channels a change names; mail alone when it names none. */
export function channelsIn(value: unknown): SendChannels {
  const named = Array.isArray(value) ? value.filter((channel) => channel === "email" || channel === "inbox") : [];
  return named.length > 0 ? named : ["email"];
}

/** The inbox text a change names; null for none. */
export function inboxIn(value: unknown): InboxMessage | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { title, summary, link } = value as Record<string, unknown>;
  return { title: asText(title), summary: asText(summary), link: asText(link) || null };
}

/** The request before an approver's last edit, what the edit changed, who made it and what they said. */
export type BeforeEdit = Readonly<{
  before: Record<string, unknown>;
  changes: VariableChange[];
  /** Where it went and what the inbox said before; null for a backend before the channels. */
  delivery: Delivery | null;
  editor: ApprovalPerson | null;
  note: string | null;
}>;

/**
 * Whether an event is someone's edit of what the request says. The backend
 * also writes `edited`, by nobody and with no changes, when an erased account
 * emptied the request; and one that set only the time changed no content. An
 * edit whose changes were erased since still counts: an older one is not the last.
 */
const editsContent = ({ kind, actor, changes }: ApprovalEvent) =>
  kind === "edited" && (changes && changes.length > 0 ? changes.some(({ field }) => field !== "schedule") : actor !== null);

/**
 * What a returned edit waits on the submitter for: the request before the
 * last edit of its history — its changes taken back, the channels'
 * and the inbox text's too — beside the request now. Null when nothing was edited.
 */
export function valuesBeforeEdit(approval: Pick<MailApproval, "body_variables" | "history" | "channels" | "inbox">): BeforeEdit | null {
  const history = [...(approval.history ?? [])].sort((a, b) => a.seq - b.seq);
  const edit = history.findLast(editsContent);
  if (!edit) return null;
  const variableChangesOf = (event: ApprovalEvent) =>
    (event.changes ?? []).filter((change): change is ApprovalChange & { name: string } => change.field === "variable" && change.name !== null);
  const before: Record<string, unknown> = { ...approval.body_variables };
  const changes = variableChangesOf(edit).map((change) => {
    if (change.before === null || change.before === undefined) delete before[change.name];
    else before[change.name] = change.before;
    return { name: change.name, before: change.before ?? null, after: change.after ?? null };
  });
  const decision = history.find((event) => event.seq > edit.seq && (event.kind === "returned" || event.kind === "approved") && event.note);
  const took = (field: ApprovalChange["field"]) => edit.changes?.find((change) => change.field === field);
  const channels = took("channels");
  const inbox = took("inbox");
  const delivery = approval.channels
    ? {
        channels: channels ? channelsIn(channels.before) : approval.channels,
        inbox: inbox ? inboxIn(inbox.before) : (approval.inbox ?? null),
      }
    : null;
  return { before, changes, delivery, editor: edit.actor, note: decision?.note ?? edit.note ?? null };
}

/**
 * What a resubmission starts from: a declined request carries the approver's
 * edit its submitter refused, so they start from their own values, the ones
 * before it; a rejected one as it stands.
 */
export function resubmission<T extends Pick<MailApproval, "state" | "body_variables" | "history" | "channels" | "inbox">>(approval: T): T {
  if (approval.state !== "declined") return approval;
  const own = valuesBeforeEdit(approval);
  return { ...approval, body_variables: own?.before ?? approval.body_variables, ...(own?.delivery ?? {}) };
}

// ---------------------------------------------------------------------------
// A submission from the send form

/** `POST /mail_approvals` and `…/resubmit`: the send form's request, to a list, to people, to a Forms source or to Teams. */
export type ApprovalRequest = (
  | ((
      | ({ template_id: string; mail_list_id: string; body_variables: Record<string, string>; tracking?: boolean } & Partial<DeliveryFields>)
      | ({ template_id: string; form_source_id: string; body_variables: Record<string, string> } & Partial<DeliveryFields>)
      | { template_id: string; recipients: ApprovalRecipient[]; from_form?: true; body_variables: Record<string, string>; tracking?: boolean }
    ) &
      Partial<PurposeFields>)
  | TeamApprovalRequest
) & {
  /** When it goes once approved; left out, it goes as it is approved. */
  scheduled_at?: string;
};

/**
 * Why `count` people cannot go as one request for approval: more than a
 * request takes, pointed to a list (`lists`: the viewer can pick one). Null
 * when they can.
 */
export function approvalCrowd(count: number, { lists }: { lists: boolean }): string | null {
  if (count <= APPROVAL_PEOPLE_LIMIT) return null;
  const crowd = lists
    ? "Daha kalabalık bir gönderim için bir liste seç."
    : `Daha kalabalık bir gönderim bir listeye gider; listeleri göremezsin.`;
  return `Onaya en çok ${APPROVAL_PEOPLE_LIMIT} kişi sunulur; burada ${count} kişi var. ${crowd}`;
}

/**
 * A send plan as one request for approval: its people — each of the form's
 * filled rows, in order — or its list. More people than a request takes
 * are pointed to a list; `lists` says whether the viewer can pick one.
 * `fromForm`: a legacy Forms transfer brought the people. The request keeps
 * it, so that the form filled from it again offers them no duyuru either.
 */
export function approvalRequest(plan: SendPlan, { lists, fromForm = false }: { lists: boolean; fromForm?: boolean }): { ok: true; request: ApprovalRequest } | { ok: false; problem: string } {
  if (plan.kind === "list" || plan.kind === "form" || plan.kind === "team") return { ok: true, request: plan.request };
  const crowd = approvalCrowd(plan.requests.length, { lists });
  if (crowd) return { ok: false, problem: crowd };
  const [first] = plan.requests;
  const { purpose, category, transactional_statement, commercial_content_absent } = first;
  const purposeFields = Object.fromEntries(
    Object.entries({ purpose, category, transactional_statement, commercial_content_absent }).filter(([, value]) => value !== undefined),
  );
  return {
    ok: true,
    request: {
      template_id: first.template_id,
      recipients: plan.requests.map((request) => ({ email: request.recipient_email, full_name: request.recipient_full_name })),
      ...(fromForm ? { from_form: true as const } : {}),
      body_variables: first.body_variables,
      ...(first.tracking ? { tracking: true } : {}),
      ...purposeFields,
    },
  };
}

/** The send form as a request fills it: to resubmit it, or to start a new one from it. */
export type ComposePrefill = Readonly<{
  what: "template" | "free";
  templateId: string | null;
  /** Null in a draft that has none yet: the form's own start. */
  audience: "list" | "people" | "form" | "team" | null;
  formSource?: FormSource | null;
  listId: string | null;
  /** A Team request's Teams the viewer still leads. */
  teamIds?: string[];
  people: PersonRow[];
  values: Record<string, string>;
  rich: Record<string, string>;
  /** What could not be filled as the request had it, in words. */
  notes: string[];
  /** The request asked for open and click tracking: the box starts ticked, where the form offers it. */
  tracking?: boolean;
  /** The request's purpose and category (send-form/purpose.ts); the form's start when it carried none. */
  purpose?: PurposeChoice;
  /** Its channels and inbox text, when it went to the inbox; mail alone when absent. */
  delivery?: DeliveryInput;
  /** The time it asked for, RFC 3339; absent for none. */
  scheduledAt?: string;
}>;

/** Said of a time that passed before the send went: the form starts without one. */
export const askedTimePassed = (at: string) => `İstenen gidiş zamanı (${scheduleWords(at)}) geçti. Sunarken yeni bir zaman seçebilirsin.`;

export function composePrefill(
  approval: Pick<MailApproval, "template" | "audience" | "recipients" | "body_variables" | "tracking"> &
    Partial<
      Pick<
        MailApproval,
        "purpose" | "category" | "transactional_statement" | "commercial_content_absent" | "own_event_statement" | "team_ids" | "channels" | "inbox" | "schedule"
      >
    >,
  {
    templates,
    lists,
    access,
    teams = [],
    teamsUnavailable = false,
    now = new Date(),
  }: {
    templates: readonly MailTemplate[];
    lists: readonly ListRow[];
    access: SendAccess;
    teams?: readonly TeamAudience[];
    /** The Teams could not be read now (core did not answer): not the same as leading none. */
    teamsUnavailable?: boolean;
    now?: Date;
  },
): ComposePrefill {
  const notes: string[] = [];
  const template = templates.find((candidate) => candidate.id === approval.template.id) ?? null;
  if (!template) notes.push(`İsteğin şablonu (“${approval.template.name}”) artık gönderilemiyor: arşivlenmiş ya da silinmiş. Bir şablon seç.`);

  const delivery = goesToInbox(approval) ? (deliveryInput(approval) ?? undefined) : undefined;
  if (inboxTextMissing(approval)) notes.push("Kutu metni silindi: içinde adı geçen bir hesap silinmiş. Yeniden yaz.");
  const scheduledAt = approval.schedule?.scheduled_at;
  if (scheduledAt && Date.parse(scheduledAt) <= now.getTime()) notes.push(askedTimePassed(scheduledAt));

  let audience: ComposePrefill["audience"] = "people";
  let listId: string | null = null;
  let people: PersonRow[] = [];
  let teamIds: string[] | undefined;
  const formSource = audienceFormSource(approval.audience);
  const asked = approval.team_ids ?? [];
  if (asked.length > 0) {
    // A Team request stays one: the Teams the viewer still leads are picked, the others said. With no
    // Team to pick at all the form falls back to its own start (formAudience), and says why.
    audience = "team";
    const led = new Set(teams.map((team) => team.id.toLowerCase()));
    teamIds = teams.filter((team) => asked.some((id) => id.toLowerCase() === team.id.toLowerCase())).map((team) => team.id);
    const lost = asked.filter((id) => !led.has(id.toLowerCase())).length;
    if (teams.length === 0) {
      notes.push(
        teamsUnavailable
          ? "İstek ekiplere gidiyordu, ama ekiplerin şu an okunamadı. Biraz sonra yeniden dene ya da başka bir kitle seç."
          : "İstek ekiplere gidiyordu, ama şu an gönderebileceğin bir ekip yok. Başka bir kitle seç.",
      );
    } else if (lost > 0) {
      notes.push(
        teamIds.length === 0
          ? "İsteğin ekiplerinin artık lideri görünmüyorsun. Bir ekip seç."
          : `İsteğin ${lost} ekibinin artık lideri görünmüyorsun; seçimden çıkarıldı.`,
      );
    }
  } else if (approval.audience.kind === "form") {
    audience = "form";
    if (!formSource) notes.push("Forms kaynağı artık kullanılamıyor. Formun yanıtlarından yeni bir gönderim hazırla.");
  } else if (approval.audience.kind !== "mailing_list") {
    // Silinmiş kullanıcı's place holds an address that never delivers: it is left out, not shown in the form.
    const everyone = approval.recipients;
    people = everyone.filter((person) => !isErasedAddress(person.email)).map((person) => ({ name: person.full_name, email: person.email }));
    if (people.length < everyone.length) {
      notes.push(
        people.length === 0
          ? "İsteğin tek kişisi Silinmiş kullanıcı: hesabı silindiği için forma alınmadı. Bir kişi seç."
          : "İsteğin kişilerinden biri Silinmiş kullanıcı: hesabı silindiği için forma alınmadı.",
      );
    }
  } else {
    const name = audienceLabel(approval.audience).name;
    if (!access.list) {
      notes.push(`İstek “${name}” listesine gidiyordu; bu hesap mail listelerini göremez. Bir kişi seç.`);
    } else {
      audience = "list";
      listId = lists.find((list) => list.id === approval.audience.mail_list_id)?.id ?? null;
      if (listId === null) notes.push(`İsteğin listesi (“${name}”) artık yok ya da arşivlenmiş. Bir liste seç.`);
    }
  }

  let values: Record<string, string>;
  let rich: Record<string, string> = {};
  if (template) {
    const fields = variableFields(template);
    const filled = inputFromVariables(fields, approval.body_variables);
    ({ values, rich } = filled.input);
    for (const name of filled.inexact) {
      const label = fields.find((field) => field.name === name)?.label ?? name;
      notes.push(`${label} görsel düzenleyiciye birebir aktarılamadı: göndermeden önce bak.`);
    }
  } else {
    values = Object.fromEntries(requestNames(approval.body_variables).map((name) => [name, asText(approval.body_variables?.[name])]));
  }

  return {
    what: template?.key === FREE_TEMPLATE_KEY ? "free" : "template",
    templateId: template?.id ?? null,
    audience,
    ...(approval.audience.kind === "form" ? { formSource } : {}),
    listId,
    ...(teamIds ? { teamIds } : {}),
    people,
    values,
    rich,
    notes,
    tracking: approval.tracking === true,
    purpose: purposeChoiceOf(approval),
    ...(delivery ? { delivery } : {}),
    ...(scheduledAt ? { scheduledAt } : {}),
  };
}
