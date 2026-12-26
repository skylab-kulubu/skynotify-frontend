/**
 * Where a send goes (delivery.ts): when the form offers the inbox and to whom,
 * what the send then carries, and what Gözden geçir says of each channel.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MailTemplate } from "../templates";
import { MAIL_ALONE, channelLines, channelOffer, deliveryFields, deliveryFor, inboxAlone } from "./delivery";
import { sendPlan, type SendDraft } from "./send";
import { contentHeld, stepToFix } from "./steps";

const GROUP = { external: true };
const INBOX = { email: false, inbox: true, title: " Bahar şenliği ", summary: "", link: "/events/bahar" };

describe("the channels the form offers", () => {
  it("are none while SkyNotify takes no inbox", () => {
    assert.equal(channelOffer({ available: false, audience: "list", list: GROUP }), null);
    assert.deepEqual(deliveryFor(INBOX, null), { ...INBOX, email: true, inbox: false });
  });

  it("have the inbox for a club group, Teams and a form's respondents, and say why not for anyone else", () => {
    assert.equal(channelOffer({ available: true, audience: "list", list: GROUP })?.closed, null);
    assert.equal(channelOffer({ available: true, audience: "team", list: null })?.closed, null);
    assert.equal(channelOffer({ available: true, audience: "form", list: null })?.closed, null);
    for (const [audience, list] of [["list", { external: false }], ["people", null]] as const) {
      const offer = channelOffer({ available: true, audience, list });
      assert.match(offer?.closed ?? "", /yalnız kulüp gruplarına, ekiplere ve form yanıtlayanlarına/);
      // Picked for a group and then sent elsewhere, it goes by mail.
      assert.equal(inboxAlone(deliveryFor(INBOX, offer)), false);
    }
    // The people of a legacy transfer are respondents too: they are not told that respondents have it.
    const legacy = channelOffer({ available: true, audience: "people", list: null, legacyPeople: true });
    assert.equal(legacy?.closed, "Forms'tan eski yolla aktarılan kişilere yalnız e-posta gider.");
  });
});

describe("what a send carries", () => {
  it("is nothing of the channels for mail alone, whatever was typed", () => {
    assert.deepEqual(deliveryFields(MAIL_ALONE), {});
    assert.deepEqual(deliveryFields({ ...INBOX, email: true, inbox: false }), {});
  });

  it("is the channels and the text, trimmed, with the inbox", () => {
    const inbox = { title: "Bahar şenliği", summary: "", link: "/events/bahar" };
    assert.deepEqual(deliveryFields(INBOX), { channels: ["inbox"], inbox });
    assert.deepEqual(deliveryFields({ ...INBOX, email: true }), { channels: ["email", "inbox"], inbox });
  });
});

describe("the plan of a send to the inbox", () => {
  const template = {
    id: "t",
    name: "Hatırlatma",
    key: "event.reminder",
    subject: "{{.EventName}}",
    system: false,
    html_content: "<p>{{.EventName}}</p>",
    contract_required_variables: ["EventName"],
    operator_required_variables: [],
  } as unknown as MailTemplate;
  const draft = (over: Partial<SendDraft>): SendDraft => ({
    what: "template",
    template,
    fields: { values: {}, rich: {} },
    audience: "list",
    list: { id: "l", name: "Kulüp üyeleri", external: true },
    people: [],
    ...over,
  });

  it("asks for none of the mail's fields when no mail goes", () => {
    const check = sendPlan(draft({ delivery: INBOX }));
    assert.ok(check.ok && check.plan.kind === "list");
    assert.deepEqual(check.plan.request, { template_id: "t", mail_list_id: "l", body_variables: {}, ...deliveryFields(INBOX) });
    assert.deepEqual(check.warnings.lines, []);
    const both = sendPlan(draft({ delivery: { ...INBOX, email: true } }));
    assert.ok(both.ok && both.plan.kind === "list" && "EventName" in both.plan.request.body_variables);
  });

  it("does not go without a channel or without an inbox title, and İçerik is where it is fixed", () => {
    for (const [delivery, problem] of [
      [{ ...MAIL_ALONE, email: false }, "channels"],
      [{ ...INBOX, title: "  " }, "title"],
    ] as const) {
      const check = sendPlan(draft({ fields: { values: { EventName: "GECEKODU" }, rich: {} }, delivery }));
      assert.ok(!check.ok);
      assert.deepEqual(Object.keys(check.problems.delivery ?? {}), [problem]);
      assert.equal(contentHeld(check.problems), true);
      assert.equal(stepToFix(check.problems), 1);
    }
  });

  it("carries it to Teams, and says nothing of the channels for mail alone", () => {
    const team = { id: "web", path: "/UYELER/WEB", code: "WEB", display_name: { tr: "WEB" }, parent_id: null, depth: 0, category: "team:web:duyuru", recipient_count: 3 };
    const check = sendPlan(draft({ audience: "team", teams: [team], delivery: INBOX }));
    assert.ok(check.ok && check.plan.kind === "team");
    assert.deepEqual(check.plan.request.channels, ["inbox"]);
    const mail = sendPlan(draft({ fields: { values: { EventName: "GECEKODU" }, rich: {} }, delivery: MAIL_ALONE }));
    assert.ok(mail.ok && mail.plan.kind === "list");
    assert.deepEqual(mail.plan.request, { template_id: "t", mail_list_id: "l", body_variables: { EventName: "GECEKODU" } });
  });
});

describe("the channels on Gözden geçir", () => {
  const count = {
    recipients: 185,
    not_sent: 3,
    classes: { suppressed: 1, preference: 2, reserved: 0, render: 0 },
    no_consent: 0,
    unknown: [],
    inbox: { written: 190, skipped: { no_account: 4, preference: 1 } },
  };

  it("have a count each, and who they do not reach", () => {
    assert.deepEqual(channelLines(deliveryFields({ ...INBOX, email: true }), count), [
      { label: "E-posta", count: "182 kişi", notes: ["3 kişi almayacak: 1 engellenen adres, 2 almak istemiyor"] },
      { label: "Kutu", count: "190 kişi", notes: ["4 kişi: hesabı yok", "1 kişi: bu bildirimi kapatmış"] },
    ]);
    assert.deepEqual(channelLines(deliveryFields(INBOX), count)?.map(({ label }) => label), ["Kutu"]);
  });

  it("are named without a number while nothing counted them, and not said for mail alone", () => {
    assert.deepEqual(channelLines(deliveryFields(INBOX), null), [{ label: "Kutu", count: null, notes: [] }]);
    assert.equal(channelLines(deliveryFields(MAIL_ALONE), count), null);
  });

  it("say where the number of a Team's inbox will be: Teams are not counted before the request", () => {
    assert.deepEqual(channelLines({ ...deliveryFields(INBOX), team_ids: ["web"] }, null), [{ label: "Kutu", count: null, notes: ["Kutu sayısı sunduktan sonra istekte görünür."] }]);
    for (const [purpose, note] of [
      ["duyuru", "Yalnız hesabı olan ve duyuruyu alabilen yanıtlayanlara yazılır."],
      ["islem", "Yalnız hesabı olan yanıtlayanlara yazılır."],
    ]) {
      const form = { form_source_id: "kaynak", purpose };
      assert.deepEqual(channelLines({ ...deliveryFields({ ...INBOX, email: true }), ...form }, null)?.at(-1), { label: "Kutu", count: null, notes: [note] });
      assert.deepEqual(channelLines({ ...deliveryFields(INBOX), ...form }, null), [
        { label: "Kutu", count: null, notes: [note, "E-posta gitmez; hesabı olmayan yanıtlayanlar hiçbir şey almaz."] },
      ]);
    }
  });
});
