import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json, scriptedClient } from "../api/testing";
import { buildVisual, visualSource } from "../mail-render/visual-document";
import type { ListRow } from "../mailing-lists";
import { accessOf } from "../roles";
import type { MailTemplate } from "../templates";
import { sendAccess } from "./access";
import { MAIL_ALONE } from "./delivery";
import { draftAudience, draftName, draftPrefill, fetchDrafts, formDraft, sendContent, storedContent, worthKeeping, type DraftForm, type StoredDraft } from "./drafts";
import { PURPOSE_START } from "./purpose";

const template = (over: Partial<MailTemplate> = {}) =>
  ({ id: "t", name: "Etkinlik hatırlatması", key: "event.reminder", subject: "{{.EventName}} yarın", html_content: "<p>{{.EventName}} {{.Location}}</p>", ...over }) as MailTemplate;
const free = template({ id: "f", name: "Serbest Gönderim", key: "free.basic", subject: "{{.Subject}}", html_content: "<h1>{{.Heading}}</h1>{{safeHTML .BodyHtml}}" });
const source = visualSource(buildVisual.document([buildVisual.paragraph([buildVisual.text("Merhaba")])]));

const FORM: DraftForm = {
  template: template(),
  fields: { values: { EventName: " GECEKODU ", Unused: "x" }, rich: {} },
  audience: "list",
  listId: "l",
  people: [{ name: "Ali", email: "ali@ornek.com" }],
  tracking: true,
  purpose: null,
  statements: PURPOSE_START,
  scheduledAt: null,
  delivery: MAIL_ALONE,
};

describe("the form as a draft", () => {
  it("holds the template's fields, one audience and the choices", () => {
    const { content, left, problem } = formDraft(FORM);
    assert.deepEqual(content, {
      template_id: "t",
      mail_list_id: "l",
      recipients: [],
      body_variables: { EventName: "GECEKODU", Location: "" },
      tracking: true,
      purpose: null,
      category: null,
      transactional_statement: null,
      commercial_content_absent: null,
      own_event_statement: null,
      scheduled_at: null,
      channels: null,
      inbox: null,
    });
    assert.deepEqual([left, problem], [[], null]);
  });

  it("holds the statements as they are ticked, not as a send would carry them", () => {
    const duyuru = formDraft({ ...FORM, purpose: { purpose: "duyuru", category: "club:haber", commercial_content_absent: true } }).content;
    assert.deepEqual([duyuru.category, duyuru.commercial_content_absent], ["club:haber", false]);
    const islem = formDraft({ ...FORM, purpose: { purpose: "islem", transactional_statement: true }, statements: { ...PURPOSE_START, transactional: true } }).content;
    assert.deepEqual([islem.purpose, islem.transactional_statement, islem.commercial_content_absent], ["islem", true, null]);
  });

  it("leaves out an address it cannot hold, and says so", () => {
    const people = [{ name: "Ali", email: "ali@ornek.com" }, { name: "", email: "" }, { name: "Elif", email: "elif@" }, { name: "", email: "ALI@ornek.com" }, { name: "Can", email: "" }];
    const { content, left } = formDraft({ ...FORM, audience: "people", people });
    assert.deepEqual(content.recipients, [{ email: "ali@ornek.com", full_name: "Ali" }]);
    assert.equal(content.mail_list_id, null);
    assert.deepEqual(left, ["Adresi eksik ya da hatalı 3 kişi kaydedilmedi."]);
    const crowd = formDraft({ ...FORM, audience: "people", people: Array.from({ length: 101 }, (_, n) => ({ name: "", email: `k${n}@ornek.com` })) });
    assert.equal(crowd.content.recipients.length, 100);
    assert.deepEqual(crowd.left, ["Yalnız ilk 100 kişi kaydedildi."]);
  });

  it("holds the text of a send to Teams, and not the Teams", () => {
    const { content, left } = formDraft({ ...FORM, audience: "team" });
    assert.deepEqual([content.mail_list_id, content.recipients.length, content.body_variables.EventName], [null, 0, "GECEKODU"]);
    assert.deepEqual(left, ["Ekip seçimi kaydedilmez."]);
  });

  it("is not written with a body that cannot be read: it would take the text saved before", () => {
    const { problem } = formDraft({ ...FORM, template: free, fields: { values: {}, rich: { BodyHtml: "{" } } });
    assert.match(problem ?? "", /: /);
  });

  it("holds what was typed before a template is chosen", () => {
    const { content } = formDraft({ ...FORM, template: null, fields: { values: { Subject: "Bahar", Heading: " " }, rich: { BodyHtml: source } } });
    assert.equal(content.template_id, null);
    assert.equal(content.body_variables.Subject, "Bahar");
    assert.match(content.body_variables.BodyHtml, /Merhaba/);
    assert.equal("Heading" in content.body_variables, false);
  });

  it("is worth keeping once something is typed", () => {
    assert.equal(worthKeeping(formDraft({ ...FORM, fields: { values: {}, rich: {} } }).content), false);
    assert.equal(worthKeeping(formDraft(FORM).content), true);
    assert.equal(worthKeeping(formDraft({ ...FORM, fields: { values: {}, rich: {} }, audience: "people" }).content), true);
  });
});

describe("the send as confirmed", () => {
  it("is the draft that is sent, to a list or to people, for its time", () => {
    const list = sendContent([{ template_id: "t", mail_list_id: "l", body_variables: { A: "1" }, tracking: true, purpose: "duyuru", category: "club:duyuru", commercial_content_absent: true }], "2026-12-24T10:00:00+03:00");
    assert.deepEqual([list?.mail_list_id, list?.recipients, list?.tracking, list?.commercial_content_absent, list?.scheduled_at], ["l", [], true, true, "2026-12-24T10:00:00+03:00"]);
    const person = (n: number) => ({ template_id: "t", recipient_email: `k${n}@ornek.com`, recipient_full_name: `K ${n}`, body_variables: {} });
    assert.deepEqual(sendContent([person(1), person(2)], null)?.recipients, [{ email: "k1@ornek.com", full_name: "K 1" }, { email: "k2@ornek.com", full_name: "K 2" }]);
    assert.equal(sendContent(Array.from({ length: 101 }, (_, n) => person(n)), null), null);
  });
});

describe("a draft in the form", () => {
  const access = sendAccess(accessOf(["skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:mails:write"]).can);
  const catalog = { templates: [template(), free], lists: [{ id: "l", name: "Üyeler", external: false }] as ListRow[], access };
  const stored = (over: Partial<StoredDraft>): StoredDraft => ({
    id: "d",
    template_id: "t",
    template_name: "Etkinlik hatırlatması",
    mail_list_id: "l",
    mail_list_name: "Üyeler",
    recipient_count: 0,
    revision: 3,
    updated_at: "2026-12-23T11:32:00Z",
    recipients: [],
    body_variables: { EventName: "GECEKODU" },
    tracking: true,
    scheduled_at: null,
    ...over,
  });

  it("comes back as it was written", () => {
    const text = formDraft({ ...FORM, template: free, fields: { values: { Subject: "Bahar", Heading: "Şenlik" }, rich: { BodyHtml: source } } }).content;
    const prefill = draftPrefill(stored({ ...text, recipients: [], template_name: "Serbest Gönderim" }), catalog);
    assert.deepEqual([prefill.what, prefill.templateId, prefill.audience, prefill.listId, prefill.tracking, prefill.notes], ["free", "f", "list", "l", true, []]);
    const again = formDraft({ ...FORM, template: free, fields: { values: prefill.values, rich: prefill.rich } }).content;
    assert.deepEqual(again.body_variables, text.body_variables);
  });

  it("says a template or a list that is gone, and keeps the text", () => {
    const prefill = draftPrefill(stored({ template_id: "x", template_name: "Eski", mail_list_id: "y", body_variables: { EventName: "GECEKODU" } }), catalog);
    assert.deepEqual(prefill.notes, ["Taslağın şablonu (“Eski”) arşivlenmiş ya da silinmiş. Bir şablon seç.", "Taslağın listesi artık yok ya da arşivlenmiş. Bir liste seç."]);
    assert.deepEqual([prefill.templateId, prefill.listId, prefill.values], [null, null, { EventName: "GECEKODU" }]);
  });

  it("has the people it names, and no audience where none was chosen", () => {
    const people = draftPrefill(stored({ mail_list_id: null, recipients: [{ email: "ali@ornek.com", full_name: "Ali" }] }), catalog);
    assert.deepEqual([people.audience, people.people], ["people", [{ name: "Ali", email: "ali@ornek.com" }]]);
    assert.equal(draftPrefill(stored({ mail_list_id: null }), catalog).audience, null);
  });
});

describe("a draft that names the inbox", () => {
  const access = sendAccess(accessOf(["skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:mails:write"]).can);
  const catalog = { templates: [template()], lists: [{ id: "l", name: "Üyeler", external: false }] as ListRow[], access };
  const email = formDraft(FORM).content;
  const draft = (over: Partial<StoredDraft>): StoredDraft => ({
    ...email, id: "d", template_name: null, mail_list_name: "Üyeler", recipient_count: 0, revision: 1, updated_at: "2026-12-23T11:32:00Z", ...over,
  });
  const inbox = { title: "Bahar şenliği", summary: "", link: "" };

  it("opens with its channels and its text, and holds what the form would write", () => {
    for (const [channels, picked] of [[["inbox"], { email: false }], [["email", "inbox"], { email: true }]] as const) {
      const prefill = draftPrefill(draft({ channels, inbox }), catalog);
      const delivery = { ...picked, inbox: true, ...inbox };
      assert.deepEqual(prefill.delivery, delivery);
      assert.deepEqual(prefill.notes, []);
      assert.equal(JSON.stringify(storedContent(draft({ channels, inbox }))), JSON.stringify(formDraft({ ...FORM, delivery }).content));
    }
  });

  it("is written with the send's own channels before it goes", () => {
    const request = { template_id: "t", mail_list_id: "l", body_variables: {}, channels: ["inbox"], inbox } as const;
    const sent = sendContent([request], "2026-12-25T10:00:00+03:00");
    assert.deepEqual([sent?.channels, sent?.inbox, sent?.scheduled_at], [["inbox"], inbox, "2026-12-25T10:00:00+03:00"]);
  });

  it("keeps an inbox text whose channel is not picked, and opens with it for when it is", () => {
    const delivery = { ...MAIL_ALONE, ...inbox };
    const kept = formDraft({ ...FORM, delivery });
    assert.deepEqual([kept.content.channels, kept.content.inbox, kept.problem], [null, inbox, null]);
    assert.deepEqual(draftPrefill(draft({ inbox }), catalog).delivery, delivery);
    assert.equal(JSON.stringify(storedContent(draft({ inbox }))), JSON.stringify(kept.content));
  });

  it("is not written over while the server's inbox is off: it would lose its text, and the server refuses one that names the inbox", () => {
    const { content, problem } = formDraft({ ...FORM, delivery: { ...MAIL_ALONE, ...inbox }, inboxOff: true });
    assert.deepEqual([content.channels, content.inbox], [null, null]);
    assert.match(problem ?? "", /Kutu metnin silinmesin/);
    assert.equal(formDraft({ ...FORM, inboxOff: true }).problem, null);
  });

  it("is worth keeping for its text alone", () => {
    const typed = (over: object) => formDraft({ ...FORM, fields: { values: {}, rich: {} }, delivery: { ...MAIL_ALONE, title: "Bahar", ...over } }).content;
    assert.equal(worthKeeping(typed({ inbox: true })), true);
    assert.equal(worthKeeping(typed({})), true);
    assert.equal(worthKeeping(typed({ title: " " })), false);
  });

  it("opens with the time it was to go at", () => {
    assert.equal(draftPrefill(draft({ scheduled_at: "2026-12-25T10:00:00+03:00" }), catalog).scheduledAt, "2026-12-25T10:00:00+03:00");
    assert.equal(draftPrefill(draft({}), catalog).scheduledAt, undefined);
  });

  it("is an e-mail's where it names none, or e-mail alone, also from a backend without channels", () => {
    for (const over of [{}, { channels: ["email"] }, { channels: undefined, inbox: undefined }]) {
      assert.equal(JSON.stringify(storedContent(draft(over))), JSON.stringify(email));
      assert.deepEqual(draftPrefill(draft(over), catalog).notes, []);
    }
  });
});

describe("the list of drafts", () => {
  it("names one by its subject, else its template, and says who it goes to", () => {
    assert.equal(draftName({ subject: "Bahar şenliği", template_name: "Serbest Gönderim" }), "Bahar şenliği");
    assert.equal(draftName({ subject: null, template_name: "Serbest Gönderim" }), "Serbest Gönderim");
    assert.equal(draftName({ template_name: null }), "Şablon seçilmedi");
    assert.equal(draftAudience({ mail_list_id: "l", mail_list_name: "Üyeler", recipient_count: 0 }), "Üyeler");
    assert.equal(draftAudience({ mail_list_id: "g", mail_list_name: null, recipient_count: 0 }), "Kulüp grubu");
    assert.equal(draftAudience({ mail_list_id: null, mail_list_name: null, recipient_count: 3 }), "3 kişi");
    assert.equal(draftAudience({ mail_list_id: null, mail_list_name: null, recipient_count: 0 }), "Seçilmedi");
  });

  it("is none from a server that keeps no drafts", async () => {
    assert.equal(await fetchDrafts(scriptedClient(json(404, { code: "server.not_found" })).api), null);
    assert.deepEqual(await fetchDrafts(scriptedClient(json(200, [])).api), []);
    await assert.rejects(fetchDrafts(scriptedClient(json(500, { code: "x" })).api));
  });
});
