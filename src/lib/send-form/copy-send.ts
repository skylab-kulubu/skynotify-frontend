/**
 * "Çoğalt" on a send's page: a new send form filled from a send that was
 * made (`/mail-tasks/create?from_send=<id>`). It carries the template, the
 * list and the text; nothing goes out by itself. Who is on the list, who may
 * be sent to and how many they are is the form's to ask again, and so are the
 * purpose and its statements. The people a send went to are not brought: one
 * person's mail and a form's respondents start without recipients. A Leader's
 * Team mail stays Team mail, for who leads that Team; it never turns into a
 * list's mail to the same group.
 */
import type { Can } from "../access";
import type { ComposePrefill } from "../mail-approvals/edit";
import { deliveryInput } from "../mail-approvals/plan";
import type { ListRow } from "../mailing-lists";
import { goesToInbox } from "../send-channels";
import { audienceLabel, SEND_LIST_PATH, sendVariables, templateLabel, type Send } from "../sends";
import type { MailTemplate } from "../templates";
import type { SendAccess } from "./access";
import { filledFields } from "./drafts";
import { MAILER_PROVIDED, namedField, variableFields } from "./fields";
import { FREE_TEMPLATE_KEY } from "./send";
import type { TeamAudience } from "./teams";

export type CopiedSend = Pick<
  Send,
  "kind" | "team_mail" | "template_id" | "template_name" | "audience" | "body_variables" | "content_sensitive" | "source" | "tracking" | "tracking_skip_reason" | "channels" | "inbox"
>;

export const copySendHref = (id: string) => `${SEND_LIST_PATH}/create?${new URLSearchParams({ from_send: id })}`;

/** Why a send cannot start a new one; null when it can. One person's mail is sensitive unless its template says otherwise. */
export function copyRefusal(send: CopiedSend): string | null {
  if (send.source) return "Haber gönderimi haberin kendisinden hazırlanır.";
  if (send.kind === "system") return "Bunu bir hizmet gönderdi.";
  return send.content_sensitive === true || send.tracking_skip_reason ? "İçeriği kişiye özel." : null;
}

/** Whether its page offers "Çoğalt": to who reads the send and may write a new one. */
export const copiesSend = (send: CopiedSend, can: Can) => can["send.read"] && can["approval.submit"] && copyRefusal(send) === null;

/** The fields the template lost and gained since the send. The form sends every field, an empty one too: one the send does not name was not there. */
function fieldNotes(template: MailTemplate, variables: Readonly<Record<string, unknown>>): string[] {
  const fields = variableFields(template);
  const lost = Object.entries(variables)
    .filter(([name, value]) => value !== "" && value !== null && !MAILER_PROVIDED.includes(name) && !fields.some((field) => field.name === name))
    .map(([name]) => namedField(name, undefined, template.variable_labels).label);
  const gained = fields.filter((field) => !(field.name in variables)).map((field) => field.label);
  return [
    ...(lost.length > 0 ? [`Şablonda artık olmayan alan: ${lost.join(", ")}. Yazılanı taşınmadı.`] : []),
    ...(gained.length > 0 ? [`Şablona sonradan eklenen alan: ${gained.join(", ")}. Boş geldi.`] : []),
  ];
}

/** The send form as a send fills it, and what could not be filled as it was. */
export function sendPrefill(
  send: CopiedSend,
  {
    templates,
    lists,
    access,
    teams = [],
    teamsUnavailable = false,
  }: {
    templates: readonly MailTemplate[];
    lists: readonly ListRow[];
    access: SendAccess;
    /** The Teams the viewer leads. */
    teams?: readonly TeamAudience[];
    /** They could not be read now: not the same as leading none. */
    teamsUnavailable?: boolean;
  },
): ComposePrefill {
  const notes: string[] = [];
  const template = templates.find((candidate) => candidate.id === send.template_id) ?? null;
  if (!template) notes.push(`Şablonu (“${templateLabel(send)}”) artık yok ya da arşivlenmiş. Bir şablon seç.`);

  let audience: ComposePrefill["audience"] = access.list ? "list" : "people";
  let listId: string | null = null;
  let teamIds: string[] | undefined;
  const { name } = audienceLabel(send.audience);
  if (send.team_mail) {
    audience = "team";
    teamIds = teams.filter((team) => team.id.toLowerCase() === send.audience.mail_list_id?.toLowerCase()).map((team) => team.id);
    if (teamsUnavailable) notes.push(`“${name}” ekibine giden bir ekip postasıydı, ama ekiplerin şu an okunamadı. Biraz sonra yeniden dene ya da başka bir kitle seç.`);
    else if (teamIds.length === 0) notes.push(`“${name}” ekibine giden bir ekip postasıydı; bu ekibin lideri görünmüyorsun. Başka bir kitle seç.`);
  } else if (send.audience.kind === "mailing_list") {
    listId = access.list ? (lists.find((list) => list.id === send.audience.mail_list_id)?.id ?? null) : null;
    if (!access.list) notes.push(`“${name}” listesine gitmişti; listeleri göremezsin. Kişi ekle.`);
    else if (listId === null) notes.push(`Listesi (“${name}”) artık yok ya da arşivlenmiş. Bir liste seç.`);
  } else if (send.audience.kind === "form") {
    notes.push(`“${name}” formunun yanıtlayanları taşınmadı. Formun yanıtlarından yeni bir gönderim hazırla ya da başka bir kitle seç.`);
  } else {
    audience = "people";
    notes.push("Alıcı taşınmadı. Kişiyi yeniden ekle.");
  }

  const variables = sendVariables(send);
  const filled = filledFields(template, variables ?? {});
  if (!variables) notes.push("Metni silinmiş. Alanları yeniden doldur.");
  else if (template) notes.push(...fieldNotes(template, variables), ...filled.notes);
  const delivery = goesToInbox(send) ? deliveryInput(send) : null;

  return {
    what: template?.key === FREE_TEMPLATE_KEY ? "free" : "template",
    templateId: template?.id ?? null,
    audience,
    listId,
    ...(teamIds ? { teamIds } : {}),
    people: [],
    values: filled.values,
    rich: filled.rich,
    notes,
    tracking: send.tracking === true,
    ...(delivery ? { delivery } : {}),
  };
}
