/** "Çoğalt": a new send form filled from one that was made, and what is said where it cannot be. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ListRow } from "../mailing-lists";
import { accessOf, ROLE } from "../roles";
import type { SendAudience } from "../sends";
import type { MailTemplate } from "../templates";
import { formAudience, sendAccess } from "./access";
import { copiesSend, copySendHref, sendPrefill, type CopiedSend } from "./copy-send";
import type { TeamAudience } from "./teams";

const template = (over: Partial<MailTemplate> = {}) =>
  ({ id: "t", name: "Etkinlik hatırlatması", key: "event.reminder", subject: "{{.EventName}} yarın", html_content: "<p>{{.EventName}} {{.Location}}</p>", ...over }) as MailTemplate;
const list = { id: "l", name: "GECEKODU üyeleri" } as ListRow;
const audience = (over: Partial<SendAudience> = {}): SendAudience => ({
  kind: "mailing_list",
  mail_list_id: "l",
  name: "GECEKODU üyeleri",
  source: "internal",
  recipient_full_name: null,
  recipient_email: null,
  ...over,
});
const single = audience({ kind: "single", mail_list_id: null, name: null, source: null, recipient_full_name: "Ayşe Yılmaz", recipient_email: "ayse@ornek.com" });
const SENT: CopiedSend = {
  template_id: "t",
  template_name: "Etkinlik hatırlatması",
  audience: audience(),
  body_variables: { EventName: "GECEKODU", Location: "Davutpaşa" },
  content_sensitive: false,
  tracking: true,
};
const yk = sendAccess(accessOf([ROLE.access, ROLE.mailsRead, ROLE.mailsWrite, ROLE.templatesRead, ROLE.listsRead]).can);
const fill = (
  send: Partial<CopiedSend> = {},
  { templates = [template()], lists = [list], access = yk, teams = [] as TeamAudience[], teamsUnavailable = false } = {},
) => sendPrefill({ ...SENT, ...send }, { templates, lists, access, teams, teamsUnavailable });
const team = (id: string) => ({ id, path: `/UYELER/${id}`, code: id, display_name: { tr: id }, parent_id: null, depth: 0, category: `team:${id}:duyuru`, recipient_count: 2 }) as TeamAudience;

describe("a send copied to a new form", () => {
  it("has its template, list and text; its purpose and statements are the sender's to choose again, and no time comes along", () => {
    const prefill = fill();
    assert.deepEqual(
      [prefill.what, prefill.templateId, prefill.audience, prefill.listId, prefill.values, prefill.tracking, prefill.notes],
      ["template", "t", "list", "l", { EventName: "GECEKODU", Location: "Davutpaşa" }, true, []],
    );
    assert.deepEqual([prefill.purpose, prefill.scheduledAt, prefill.people], [undefined, undefined, []]);
  });

  it("does not bring the person it went to", () => {
    const prefill = fill({ audience: single });
    assert.deepEqual([prefill.audience, prefill.people, prefill.listId], ["people", [], null]);
    assert.deepEqual(prefill.notes, ["Alıcı taşınmadı. Kişiyi yeniden ekle."]);
    assert.ok(!JSON.stringify(prefill).includes("ayse@ornek.com"));
  });

  it("does not bring a form's respondents", () => {
    const form = audience({ kind: "form", mail_list_id: null, name: "Başvuru", source: "forms", form_source_id: "fs", form_id: "fo" });
    const prefill = fill({ audience: form });
    // Kime is asked, of a Leader of one Team too: nobody else is picked instead.
    assert.deepEqual([prefill.audience, prefill.listId, prefill.formSource], ["list", null, undefined]);
    assert.equal(formAudience(prefill.audience ?? null, { access: yk, presetList: false, teams: 1 }), "list");
    assert.equal(fill({ audience: form }, { access: { ...yk, list: false } }).audience, "people");
    assert.deepEqual(prefill.notes, ["“Başvuru” formunun yanıtlayanları taşınmadı. Formun yanıtlarından yeni bir gönderim hazırla ya da başka bir kitle seç."]);
  });

  it("stays Team mail for who leads the Team, and is no list's mail for who does not", () => {
    const mail = { team_mail: true, audience: audience({ mail_list_id: "WEBLAB", name: "WEBLAB", source: "keycloak" }) } as const;
    const lists = [{ id: "WEBLAB", name: "WEBLAB" } as ListRow];
    const led = fill(mail, { lists, teams: [team("weblab"), team("algolab")] });
    assert.deepEqual([led.audience, led.teamIds, led.listId, led.notes], ["team", ["weblab"], null, []]);

    const other = fill(mail, { lists, teams: [team("algolab")] });
    assert.deepEqual([other.audience, other.teamIds, other.listId], ["team", [], null]);
    assert.deepEqual(other.notes, ["“WEBLAB” ekibine giden bir ekip postasıydı; bu ekibin lideri görünmüyorsun. Başka bir kitle seç."]);
    const none = fill(mail, { lists });
    assert.deepEqual([none.listId, none.notes], [null, other.notes]);
    assert.deepEqual(fill(mail, { lists, teamsUnavailable: true }).notes, ["“WEBLAB” ekibine giden bir ekip postasıydı, ama ekiplerin şu an okunamadı. Biraz sonra yeniden dene ya da başka bir kitle seç."]);

    // A send to the same group that was no Team mail is a list's.
    assert.deepEqual([fill({ ...mail, team_mail: false }, { lists, teams: [team("weblab")] }).audience], ["list"]);
  });

  it("says that its template is gone, and keeps the text for the next one", () => {
    const prefill = fill({}, { templates: [] });
    assert.deepEqual([prefill.templateId, prefill.values.EventName], [null, "GECEKODU"]);
    assert.deepEqual(prefill.notes, ["Şablonu (“Etkinlik hatırlatması”) artık yok ya da arşivlenmiş. Bir şablon seç."]);
  });

  it("says that its list is gone, or that the viewer sees no lists", () => {
    const gone = fill({}, { lists: [] });
    assert.deepEqual([gone.audience, gone.listId, gone.notes], ["list", null, ["Listesi (“GECEKODU üyeleri”) artık yok ya da arşivlenmiş. Bir liste seç."]]);
    const blind = fill({}, { access: { ...yk, list: false } });
    assert.deepEqual([blind.audience, blind.listId, blind.notes], ["people", null, ["“GECEKODU üyeleri” listesine gitmişti; listeleri göremezsin. Kişi ekle."]]);
  });

  it("names the fields the template lost and gained since; one that was empty is no loss", () => {
    const now = template({ html_content: "<p>{{.EventName}} {{.Hall}}</p>" });
    assert.deepEqual(fill({}, { templates: [now] }).notes, [
      "Şablonda artık olmayan alan: Konum. Yazılanı taşınmadı.",
      "Şablona sonradan eklenen alan: Hall. Boş geldi.",
    ]);
    assert.deepEqual(fill({ body_variables: { EventName: "GECEKODU", Location: "", Hall: "" } }, { templates: [now] }).notes, []);
  });

  it("says that the text is gone once its content was emptied", () => {
    const prefill = fill({ body_variables: null });
    assert.deepEqual([prefill.values, prefill.notes], [{ EventName: "", Location: "" }, ["Metni silinmiş. Alanları yeniden doldur."]]);
  });

  it("goes where it went: the inbox and its text too", () => {
    const prefill = fill({ channels: ["email", "inbox"], inbox: { title: "Yarın", summary: "GECEKODU", link: null } });
    assert.deepEqual(prefill.delivery, { email: true, inbox: true, title: "Yarın", summary: "GECEKODU", link: "" });
  });
});

describe("Çoğalt", () => {
  const reader = [ROLE.access, ROLE.mailsRead];
  it("is offered to who reads the send and may write one", () => {
    assert.equal(copiesSend(SENT, accessOf([...reader, ROLE.mailsWrite, ROLE.templatesRead, ROLE.listsRead]).can), true);
    assert.equal(copiesSend(SENT, accessOf(reader).can), false);
    assert.equal(copiesSend(SENT, accessOf([ROLE.access, ROLE.mailsWrite, ROLE.templatesRead]).can), false);
  });

  it("is not offered for a mail with a code or one person's link, nor for a service's or a News send", () => {
    const { can } = accessOf([...reader, ROLE.mailsWrite, ROLE.templatesRead, ROLE.listsRead]);
    assert.equal(copiesSend({ ...SENT, content_sensitive: true }, can), false);
    assert.equal(copiesSend({ ...SENT, tracking_skip_reason: "erase_after_send" }, can), false);
    assert.equal(copiesSend({ ...SENT, kind: "system" }, can), false);
    assert.equal(copiesSend({ ...SENT, source: { kind: "news", ref: "news:bahar", slug: "bahar", version: 1 } }, can), false);
  });

  it("opens the send form on it", () => {
    assert.equal(copySendHref("a b"), "/mail-tasks/create?from_send=a+b");
  });
});
