/**
 * What an approval action that failed says (ticket 20), for each refusal the
 * API names (ticket 19, `mail_approval.*`): in plain Turkish, with what to do
 * next, and whether the page reads the request again. A refusal meaning the
 * request moved under the viewer — someone else acting on it, a change, an
 * expiry, another state, a template published again — is followed by the
 * request as it is now; so is an answer that never came, since the action
 * may have gone through.
 *
 * A submission to people (ticket 21) is refused with the roles it lacks
 * (403 `params.missing_roles`) or, in a 400, with what is wrong with each
 * person (`recipients[i].email`). The form puts that on the person's row
 * and keeps it there while the row still has the address refused.
 */
// The API names the roles a refused submission lacks (`params.missing_roles`); nobody's own roles are read here.
// eslint-disable-next-line no-restricted-imports
import { ROLE } from "../roles";
import { asApiError, type ApiError } from "../api/errors";
import { EMAIL_MISSING, repeatedAddress, sentRowIndexes, type PeopleCheck, type PersonRow, type RowProblems } from "../send-form/audience";
import { timeRefusal } from "../send-schedule";
import { APPROVAL_PEOPLE_LIMIT, APPROVAL_STATE_LABEL, type ApprovalState } from "./approvals";
import { INBOX_LIMITS } from "./plan";

export type ApprovalActionName =
  | "submit"
  | "resubmit"
  | "approve"
  | "approveEdited"
  | "return"
  | "reject"
  | "accept"
  | "decline"
  | "withdraw"
  | "reschedule"
  | "cancel";

export type ApprovalRefusal = Readonly<{ text: string; reload: boolean }>;

const APPROVER_ACTIONS: readonly ApprovalActionName[] = ["approve", "approveEdited", "return", "reject", "reschedule"];
const SUBMISSIONS: readonly ApprovalActionName[] = ["submit", "resubmit"];

function missingVariables(error: ApiError): string {
  const missing = error.params?.missing;
  if (!Array.isArray(missing)) return "";
  return missing
    .filter((entry): entry is { name: string; reason?: unknown } => typeof entry?.name === "string")
    .map((entry) => (typeof entry.reason === "string" && entry.reason.trim() ? `${entry.name} (${entry.reason.trim()})` : entry.name))
    .join(", ");
}

function stateLabel(error: ApiError): string | null {
  const state = error.params?.state;
  return typeof state === "string" && Object.hasOwn(APPROVAL_STATE_LABEL, state) ? APPROVAL_STATE_LABEL[state as ApprovalState] : null;
}

/** The roles a refused submission lacks, as the API names them. */
function missingRoles(error: ApiError): string[] {
  const roles = error.params?.missing_roles;
  return Array.isArray(roles) ? roles.filter((role): role is string => typeof role === "string" && role !== "") : [];
}

function forbiddenSubmission(error: ApiError): string {
  const roles = missingRoles(error);
  if (roles.length === 0) return error.message;
  if (roles.length === 1 && roles[0] === ROLE.listsRead) {
    return `Bu hesap listeye onaya sunamaz; kişilere onaya sunabilirsin.`;
  }
  if (roles.includes(ROLE.templatesRead)) return "Bu hesap şablonları okuyamadığı için onaya sunamaz. Erişim için kulüp yönetimine başvur.";
  return "Onaya sunma yetkin yok. Erişime ihtiyacın varsa kulüp yönetimine başvur.";
}

type FieldError = Readonly<{ field: string; code: string; params?: Readonly<Record<string, unknown>> }>;

function fieldErrors(error: ApiError): FieldError[] {
  const errors = error.params?.errors;
  if (error.code !== "validation.error" || !Array.isArray(errors)) return [];
  return errors.filter((entry): entry is FieldError => typeof entry?.field === "string" && typeof entry?.code === "string");
}

/** `recipients[3].email` → 3. */
function recipientIndex(field: unknown): number | null {
  const match = typeof field === "string" ? /^recipients\[(\d+)\]\.email$/.exec(field) : null;
  return match ? Number(match[1]) : null;
}

/** What a 400 to a submission says of its audience, in words; null when it is about something else. */
function invalidSubmission(error: ApiError): string | null {
  const errors = fieldErrors(error);
  if (errors.some((entry) => recipientIndex(entry.field) !== null)) return "Bazı adresler kabul edilmedi.";
  const found = (field: string, code: string) => errors.find((entry) => entry.field === field && entry.code === code);
  const tooMany = found("recipients", "max_length");
  if (tooMany) {
    const limit = Number(tooMany.params?.limit) || APPROVAL_PEOPLE_LIMIT;
    return `Onaya en çok ${limit} kişi sunulur; daha kalabalık bir gönderim bir listeye gider.`;
  }
  if (found("recipients", "duplicate")) {
    return "Aynı adres iki kez var (büyük-küçük harf fark etmez). Her adresi bir kez yaz.";
  }
  if (found("mail_list_id", "exactly_one_of") || found("team_ids", "exactly_one_of")) return "Onaya ya bir liste, ya kişiler ya da ekipler sunulur: birini seç.";
  const manyTeams = found("team_ids", "max_length");
  if (manyTeams) return `Bir istekte en çok ${Number(manyTeams.params?.max) || 50} ekip olur.`;
  return null;
}

/** What the API found wrong with an address it was sent; a duplicate names the address it repeats. */
type RefusedAddress = Readonly<{ problem: "missing" }> | Readonly<{ problem: "invalid" }> | Readonly<{ problem: "duplicate"; first: string }>;

/** The Teams a 403 `team_mail.not_leader` names (`params.team_ids`). */
function notLedTeams(error: ApiError): string[] {
  const ids = error.params?.team_ids;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && id !== "") : [];
}

/** A refused submission: in words, and — when it named people — what it found, by the address as sent. */
/** `code`: the API's, when the refusal names no row (the form puts a category's refusal under the category). */
/** `teamIds`: the Teams a Team request named that the submitter does not lead now (403 `team_mail.not_leader`). */
export type SubmissionRefusal = ApprovalRefusal &
  Readonly<{ addresses: ReadonlyMap<string, RefusedAddress> | null; code?: string; teamIds?: readonly string[] }>;

const address = (row: PersonRow) => row.email.trim();

/**
 * A submission refused, made from the form's rows `rows`: `recipients[i]`
 * is the `i`th row that names someone.
 */
export function submissionRefusal(thrown: unknown, action: "submit" | "resubmit", rows: readonly PersonRow[]): SubmissionRefusal {
  const sent = sentRowIndexes(rows).map((index) => rows[index]);
  const addresses = new Map<string, RefusedAddress>();
  const error = asApiError(thrown);
  for (const entry of fieldErrors(error)) {
    const person = sent[recipientIndex(entry.field) ?? -1];
    if (!person) continue;
    const first = sent[recipientIndex(entry.params?.first) ?? -1];
    addresses.set(
      address(person),
      entry.code === "required"
        ? { problem: "missing" }
        : entry.code === "duplicate" && first
          ? { problem: "duplicate", first: address(first) }
          : { problem: "invalid" },
    );
  }
  if (addresses.size === 0) {
    const teamIds = error.code === "team_mail.not_leader" ? notLedTeams(error) : [];
    return {
      ...approvalRefusal(thrown, action),
      addresses: null,
      ...(error.code ? { code: error.code } : {}),
      ...(teamIds.length > 0 ? { teamIds } : {}),
    };
  }
  return { text: "Bazı adresler kabul edilmedi: işaretli kişileri düzelt.", reload: false, addresses };
}

/**
 * A refused submission as the form shows it now, its rows `rows`: its words,
 * and what each row still carries — a row keeps what the API found while it
 * has the address refused. Null once every refused address is gone.
 */
export function refusalNow(refusal: SubmissionRefusal, rows: readonly PersonRow[]): { text: string; rows: RowProblems[] | null } | null {
  const { addresses } = refusal;
  if (!addresses) return { text: refusal.text, rows: null };
  const sent = new Set(sentRowIndexes(rows));
  const marks = rows.map((row, index): RowProblems => {
    const found = sent.has(index) ? addresses.get(address(row)) : undefined;
    if (!found) return {};
    if (found.problem === "missing") return { email: EMAIL_MISSING };
    if (found.problem === "invalid") return { email: "Bu geçerli bir e-posta adresi değil." };
    const first = rows.findIndex((other) => address(other) === found.first);
    return { email: first >= 0 ? repeatedAddress(first) : "Bu adres başka bir kişininkiyle aynı; herkese bir kez gönderilir." };
  });
  return marks.some((mark) => mark.email) ? { text: refusal.text, rows: marks } : null;
}

/** The rows' problems: the form's own where a row has one, what the API found where it has none. */
export function withRefusedRows(
  check: Pick<PeopleCheck, "rows" | "none"> | null,
  refused: readonly RowProblems[] | null,
): Pick<PeopleCheck, "rows" | "none"> | null {
  if (!refused) return check;
  if (!check) return { rows: [...refused], none: false };
  return { ...check, rows: check.rows.map((row, index) => (row.email ? row : (refused[index] ?? row))) };
}

/** An answer that never came, or a server error: the action may have gone through. */
function unanswered(error: ApiError, action: ApprovalActionName): ApprovalRefusal {
  const cause = error.status === 0 ? "Sunucudan yanıt gelmedi." : `Sunucu bir hatayla yanıt verdi (HTTP ${error.status}).`;
  if (SUBMISSIONS.includes(action)) {
    return { text: `${cause} İstek açılmış olabilir; yeniden sunmadan önce Onaylar listesine bak.`, reload: false };
  }
  if (action === "approve") {
    return {
      text: `${cause} Onay alınmış ve gönderim açılmış olabilir; istek yeniden yüklendi, durumuna bak. Yeniden onaylamak ikinci bir gönderim açmaz.`,
      reload: true,
    };
  }
  if (action === "approveEdited" || action === "accept") {
    return { text: `${cause} Gönderim açılmış olabilir; istek yeniden yüklendi, durumuna bak.`, reload: true };
  }
  return { text: `${cause} İşlem yapılmış olabilir; istek yeniden yüklendi, durumuna bak.`, reload: true };
}

const INBOX_PART: ReadonlyMap<unknown, string> = new Map([
  ["title", "Kutu başlığı"],
  ["summary", "Kutu özeti"],
  ["link", "Kutu bağlantısı"],
]);

/** What the API found wrong with the inbox text (`params.part`, `params.reason`). */
function inboxProblem(error: ApiError): string {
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

export function approvalRefusal(thrown: unknown, action: ApprovalActionName): ApprovalRefusal {
  const error = asApiError(thrown);
  const again = (text: string): ApprovalRefusal => ({ text, reload: true });
  const say = (text: string): ApprovalRefusal => ({ text, reload: false });

  const time = timeRefusal(error);
  if (time) return say(time);

  switch (error.code) {
    case "mail_approval.schedule_passed":
      return again(
        action === "accept"
          ? "İstenen gidiş zamanı geçti; bu hâliyle gönderilemez. Kabul etme ve yeniden sun."
          : "İstenen gidiş zamanı geçti. Yeni bir zaman seç ya da hemen gönder.",
      );
    case "send.inbox_invalid":
      return say(inboxProblem(error));
    case "send.inbox_not_enabled":
      return say(
        SUBMISSIONS.includes(action) || action === "accept"
          ? "Uygulama içi kutuya gönderim şu an kapalı."
          : "Uygulama içi kutuya gönderim şu an kapalı. Düzenle ile kutuyu çıkar ya da reddet.",
      );
    case "mail_approval.template_republished":
      return again(
        action === "accept"
          ? "Bu istek sunulduktan sonra şablonun yeni sürümü yayımlandı; olduğu gibi gönderilemez. Kabul etme ve yeni sürümle yeniden sun."
          : "Bu istek sunulduktan sonra şablonun yeni sürümü yayımlandı; olduğu gibi gönderilemez. Reddet; isteyen yeni sürümle yeniden sunabilir.",
      );
    case "mail_approval.busy":
      if (action === "cancel" || action === "reschedule") return again("Gönderim şu an başlıyor olabilir. İstek yeniden yüklendi; biraz sonra durumuna bak.");
      return again("Şu anda başka biri bu istek üzerinde işlem yapıyor. İstek yeniden yüklendi; son hâline bakıp tekrar dene.");
    case "mail_approval.changed":
      // Its revision is not the one the decision was made on.
      if (error.params?.revision !== undefined) return again("İstek sen açtıktan sonra değişti; kararın uygulanmadı. Şimdi son hâlini görüyorsun, ona bakıp karar ver.");
      return again("İstek bu işlem hazırlanırken değişti. İstek yeniden yüklendi; son hâline bakıp tekrar dene.");
    case "mail_approval.expired":
      return again("İstek 7 gün içinde karara bağlanmadığı için süresi doldu; artık gönderilmez.");
    case "mail_approval.state_conflict": {
      // Approved, and no longer waiting: it went out, or someone cancelled it first.
      if (action === "cancel" || action === "reschedule") return again("Bu gönderim artık gidiş saatini beklemiyor. İstek yeniden yüklendi; son hâline bak.");
      const label = stateLabel(error);
      return again(label ? `Bu istek artık “${label}” durumunda; bu işlem yapılamaz.` : "Bu istek artık bu işlemin yapılabileceği durumda değil.");
    }
    case "mail_approval.not_submitter":
      return say("Bu işlemi yalnız isteyen yapabilir.");
    case "mail_approval.no_edit":
      return say("Düzenleme sunulan değerlerle aynı; geri göndermek için en az bir alanı değiştir.");
    case "mail_approval.required_variables_missing": {
      const names = missingVariables(error);
      return say(names ? `Zorunlu alan boş bırakılamaz: ${names}.` : "Şablonun zorunlu alanlarından biri boş.");
    }
    case "mail_approval.unrenderable": {
      const detail = typeof error.params?.error === "string" ? error.params.error : "";
      return say(detail ? `Şablon bu değerlerle oluşturulamıyor: ${detail}` : "Şablon bu değerlerle oluşturulamıyor.");
    }
    case "mail_approval.template_unavailable":
      return say("Şablon arşivlenmiş ya da yayımlanmış sürümü yok; gönderilemez.");
    case "mail_approval.audience_unavailable":
      return say("Liste arşivlenmiş ya da kulüp grubu artık yok; gönderilemez.");
    case "mail_approval.audience_empty":
      return say("Listede ya da grupta posta gönderilebilecek kimse yok (hesap kapalı, e-posta yok ya da doğrulanmamış).");
    // core's preferences could not be read at the approval (skynotify-backend, abonelik-cikisi 09): nothing was queued and the request is as it was.
    case "mail_task.preference_unavailable":
      return say("İletişim tercihleri şu an okunamıyor; gönderim açılmadı. Birkaç dakika sonra yeniden dene.");
    // Ekip postası (skynotify-backend #128).
    case "team_mail.not_leader":
      return say("Seçtiğin ekiplerden bazılarının artık lideri görünmüyorsun. Ekip listesi yenilendi; seçimini gözden geçirip yeniden sun.");
    case "team_mail.free_announcement_only":
      return say("Ekibine yalnız serbest duyuru gönderebilirsin; şablon seçilemez.");
    case "team_mail.purpose_fixed":
      return say("Ekip postası her zaman duyurudur ve her ekip kendi kategorisiyle gider; amaç ve kategori değiştirilemez.");
    case "team_mail.off":
      return say("Ekip postası şu an kapalı.");
    case "team_mail.leadership_unavailable":
      return say(
        SUBMISSIONS.includes(action)
          ? "Ekip liderliğin şu an doğrulanamadı; istek sunulmadı. Birkaç saniye sonra yeniden dene."
          : "İsteyenin ekip liderliği şu an doğrulanamadı; istek olduğu gibi bekliyor, gönderilmedi. Birkaç saniye sonra yeniden dene.",
      );
    case "mail_approval.team_leadership_lost":
      return again("İsteyen artık seçilen ekiplerin hiçbirinin lideri değil: istek gönderilmeden reddedildi.");
    case "mail_approval.team_mail_off":
      return say("Ekip postası şu an kapalı: istek olduğu gibi bekliyor, gönderilmedi.");
  }
  if (error.status === 0 || error.status >= 500) return unanswered(error, action);
  if (error.status === 403) {
    if (SUBMISSIONS.includes(action)) return say(forbiddenSubmission(error));
    return say(APPROVER_ACTIONS.includes(action) ? "Bu işlem için onaycı yetkin yok." : error.message);
  }
  if (error.status === 404) return say("İstek bulunamadı: yok ya da görme yetkin yok.");
  // A body the server could not read (`body`) is not the reason's fault: the general sentence stays.
  const unread = fieldErrors(error).some((entry) => entry.field === "body");
  if (error.code === "validation.error" && action === "reject" && !unread) return say("Ret gerekçesi boş olamaz.");
  if (SUBMISSIONS.includes(action)) return say(invalidSubmission(error) ?? error.message);
  return say(error.message);
}
