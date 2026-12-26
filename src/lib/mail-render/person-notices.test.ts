/**
 * The notices about a person's tasks, app roles, competitions and
 * certificate, and the one to an app's team: what each body says in each
 * case, and what stays out of it. The inbox texts are in inbox-texts.test.ts.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, renderComponent } from ".";

const text = (html: string) =>
  html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;|&#39;/g, "'").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1");

async function received(key: string, changed: Record<string, unknown> = {}) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  const values = { ...template.meta.sample, ...changed };
  const html = fillSampleValues(result.html, values);
  return { subject: fillSampleValues(template.meta.subject, values, { as: "text" }), html, shown: text(html) };
}

describe("the team task mails", () => {
  const TASK_PAGE = "https://admin.yildizskylab.com/my-teams/g-weblab/tasks/t-1";
  const says: Record<string, string> = {
    "team.task.assigned": "Etkinlik sayfası taslağı görevi sana verildi.",
    "team.task.returned": "Etkinlik sayfası taslağı teslimin için düzeltme istendi.",
    "team.task.reviewed": "Etkinlik sayfası taslağı teslimin değerlendirildi. Sonuç görevin sayfasında.",
  };
  for (const [key, sentence] of Object.entries(says)) {
    it(`${key} names the task and opens its page`, async () => {
      const { html, shown } = await received(key, { TeamId: "g-weblab", TeamTaskId: "t-1" });
      assert.ok(shown.includes(sentence), shown);
      assert.ok(html.includes(`href="${TASK_PAGE}"`), "the button");
    });

    it(`${key} opens the team's own switch from the footer, and the page alone without a TeamId`, async () => {
      const page = "https://my.yildizskylab.com/communication-preferences";
      const { html } = await received(key, { TeamId: "g-weblab" });
      assert.ok(html.includes(`href="${page}?kanal=email&amp;kategori=team:g-weblab:calisma"`), "the footer link");
      assert.ok((await received(key, { TeamId: "" })).html.includes(`href="${page}"`), "without a TeamId");
    });

    it(`${key} takes only the task: no score, comment or reviewer`, () => {
      assert.deepEqual(findTemplate(key)?.meta.variables, ["TeamName", "TeamId", "TaskTitle", "TeamTaskId", "DueAt"]);
    });
  }

  it("show the due date while there is something to hand in, and no row without one", async () => {
    for (const key of ["team.task.assigned", "team.task.returned"]) {
      assert.match((await received(key)).shown, /Son tarih 10\.01\.2027 23:59/);
      assert.doesNotMatch((await received(key, { DueAt: "" })).shown, /Son tarih/);
    }
    assert.doesNotMatch((await received("team.task.reviewed")).shown, /Son tarih/);
  });
});

describe("club.app-role", () => {
  it("says which role was given, and when it works", async () => {
    // An app's name in core's catalogue may carry an explanation after a colon.
    const { subject, shown } = await received("club.app-role", { AppName: "Panel: kısa link ve sertifika", RoleName: "Sertifika verme" });
    assert.equal(subject, "Uygulama yetkin değişti");
    assert.match(shown, /Uygulama Panel: kısa link ve sertifika Rol Sertifika verme/);
    assert.match(shown, /Sertifika verme rolü sana verildi\. Yeni yetkilerin en geç 5 dakika/);
    assert.match(shown, /İşlemi yapan Ada Lovelace/);
    assert.doesNotMatch(shown, /kaldırıldı/i);
  });

  it("says which role was removed, without an empty row for who did it", async () => {
    const { shown } = await received("club.app-role", { Action: "removed", ActorName: "" });
    assert.match(shown, /Sertifika verme rolü senden kaldırıldı\./);
    assert.doesNotMatch(shown, /verildi|5 dakika|İşlemi yapan/i);
  });
});

describe("the competition entry mails", () => {
  it("name the competition, with its date and place only on an entry", async () => {
    const added = await received("competition.entry-added");
    assert.match(added.shown, /GECEKODU 2027 kaydın yapıldı\..*Tarih 12\.04\.2027 10:00 Yer YTÜ/);
    const removed = await received("competition.entry-removed");
    assert.match(removed.shown, /GECEKODU 2027 kaydın kaldırıldı\. Bir yanlışlık varsa info@yildizskylab\.com adresine yaz\./);
    assert.doesNotMatch(removed.shown, /Tarih|Davutpaşa/);
  });

  it("leave no empty row for a date or a place core does not have", async () => {
    const { shown } = await received("competition.entry-added", { EventDate: "", Venue: "" });
    assert.doesNotMatch(shown, /Tarih|Yer /);
  });
});

describe("competition.result-published", () => {
  it("names the competition and says that its result is out", async () => {
    const { subject, shown } = await received("competition.result-published");
    assert.equal(subject, "Haftalık Yarışma 5: sonuç açıklandı");
    assert.match(shown, /Haftalık Yarışma 5 yarışmasının sonucu açıklandı\. Etkinlik GECEKODU 2026 Düzenleyen SKY LAB/);
  });

  it("takes neither a place nor a score", () => {
    assert.deepEqual(findTemplate("competition.result-published")?.meta.variables, [
      "CompetitionId", "CompetitionName", "EventId", "EventName", "ResultUrl", "OwnerTeam", "Theme", "EventBannerUrl",
    ]);
  });

  it("opens the result's page while it has a public one, and has no button otherwise", async () => {
    const ResultUrl = "https://yildizskylab.com/yarisma/agc-hafta-1-1f9c2e";
    const open = await received("competition.result-published", { ResultUrl });
    assert.ok(open.html.includes(`href="${ResultUrl}"`), "the button");
    assert.match(open.shown, /Sonuçları gör/);
    for (const none of ["", undefined]) {
      const { html, shown } = await received("competition.result-published", { ResultUrl: none });
      assert.doesNotMatch(shown, /Sonuçları gör/);
      assert.doesNotMatch(html, /\/yarisma\//);
    }
  });

  it("cuts a long name in the subject alone", async () => {
    const CompetitionName = "Şehir İçi Ulaşım Algoritma Yarışması ".repeat(5).trim();
    const { subject, shown } = await received("competition.result-published", { CompetitionName });
    assert.equal(subject, `${[...CompetitionName].slice(0, 60).join("")}…: sonuç açıklandı`);
    assert.ok(shown.includes(`${CompetitionName} yarışmasının sonucu`));
  });
});

describe("core.award-certificate", () => {
  it("names the award and its competition and opens the certificate's page", async () => {
    const { subject, html, shown } = await received("core.award-certificate", { VerifyURL: "https://skyl.app/c/S-1" });
    assert.equal(subject, "Birincilik sertifikan hazır");
    assert.match(shown, /Merhaba Ada, Haftalık Yarışma 5 yarışmasındaki Birincilik sertifikan hazır\./);
    assert.ok(html.includes('href="https://skyl.app/c/S-1"'), "the button");
  });
});

describe("core.certificate-revoked", () => {
  it("says the certificate no longer counts and opens its page", async () => {
    const { html, shown } = await received("core.certificate-revoked", { Serial: "S-1" });
    assert.match(shown, /Merhaba Ada, GECEKODU 2026 katılım sertifikan iptal edildi ve artık geçerli değil\./);
    assert.ok(html.includes('href="https://yildizskylab.com/sertifika/S-1"'), "the button");
    assert.doesNotMatch((await received("core.certificate-revoked", { FirstName: "" })).shown, /Merhaba/);
  });

  it("reads as a participation certificate's with an empty AwardName and with none", async () => {
    for (const AwardName of ["", undefined]) {
      const { subject, shown } = await received("core.certificate-revoked", { AwardName });
      assert.equal(subject, "GECEKODU 2026 sertifikan iptal edildi");
      assert.match(shown, /GECEKODU 2026 katılım sertifikan iptal edildi/);
      assert.doesNotMatch(shown, /Ödül|etkinliğindeki|«/);
    }
  });

  it("names the award of an Award certificate, cut in the subject alone", async () => {
    const third = await received("core.certificate-revoked", { AwardName: "Üçüncülük Ödülü" });
    assert.equal(third.subject, "GECEKODU 2026: Üçüncülük Ödülü sertifikan iptal edildi");
    assert.match(third.shown, /Merhaba Ada, GECEKODU 2026 etkinliğindeki Üçüncülük Ödülü sertifikan iptal edildi ve artık geçerli değil\./);
    assert.match(third.shown, /Ödül Üçüncülük Ödülü Düzenleyen/);
    assert.doesNotMatch(third.shown, /katılım/);

    const AwardName = "Şehir İçi Ulaşım Özel Ödülü ".repeat(7).trim();
    const long = await received("core.certificate-revoked", { AwardName });
    assert.equal(long.subject, `GECEKODU 2026: ${[...AwardName].slice(0, 60).join("")}… sertifikan iptal edildi`);
    assert.ok(long.shown.includes(`etkinliğindeki ${AwardName} sertifikan`));
  });
});

describe("the club membership mails", () => {
  const RECORDED = ["club.membership-recorded", "club.membership-invite"];

  it("say the year, the amount and the day, and the year's end only for one that is over", async () => {
    for (const key of RECORDED) {
      const { subject, shown } = await received(key);
      assert.match(subject, /^2026–2027 SKY LAB üyeliğin işlendi/);
      assert.match(shown, /Üyelik yılı 2026–2027 Tutar 20 TL Ödeme günü 01\.10\.2026/);
      assert.doesNotMatch(shown, /tarihinde bitti/);
      assert.match((await received(key, { EndedOn: "31.08.2027" })).shown, /Üyelik yılı 31\.08\.2027 tarihinde bitti\./);
    }
  });

  it("tell a person without an account how to open one; the link is the page alone", async () => {
    const { html, shown } = await received("club.membership-invite", { RegisterURL: "https://my.yildizskylab.com" });
    assert.match(shown, /Bu adresle hesap aç, üyeliğin hesabına bağlanır\. Hesabın varsa bu adresi orada doğrula\./);
    assert.ok(html.includes('href="https://my.yildizskylab.com"'), "the button");
    assert.equal(findTemplate("club.membership-invite")?.meta.notification, undefined);
  });

  it("say why a record was cancelled, and nothing of the payment", async () => {
    const { shown } = await received("club.membership-cancelled");
    assert.match(shown, /Kayıt yanlış girildiği için iptal edildi\./);
    assert.doesNotMatch(shown, /TL|Tutar/);
  });

  it("take no name or address, and are no invoice or receipt", async () => {
    for (const key of [...RECORDED, "club.membership-cancelled"]) {
      const { subject, shown } = await received(key, { EndedOn: "31.08.2027" });
      assert.doesNotMatch(`${subject} ${shown}`, /fatura|makbuz|sezon/i);
      assert.ok(!findTemplate(key)?.meta.variables.some((name) => /name|mail|id$/i.test(name)), key);
    }
  });
});

describe("club.membership-renewal", () => {
  const KEY = "club.membership-renewal";

  it("says the year, the fee, how to pay and why it came, and names nobody", async () => {
    const { subject, shown } = await received(KEY);
    assert.equal(subject, "2027–2028 SKY LAB üyeliğini yenile");
    assert.match(shown, /Üyelik yılı 2027–2028 Ücret 20 TL Nasıl ödenir /);
    assert.match(shown, /Bu yılın ücretini ödediysen bu e-postayı dikkate alma\./);
    assert.match(shown, /Bu e-postayı 2026–2027 yılı SKY LAB üyesi olduğun için alıyorsun\./);
    assert.doesNotMatch(`${subject} ${shown}`, /sezon/i);
    assert.ok(!findTemplate(KEY)?.meta.variables.some((name) => /name|mail|id$/i.test(name)));
  });

  it("breaks the payment note's lines in the markup, not by a style", async () => {
    // The preview leaves a range as written, so this reads the template's own.
    const { html } = await received(KEY);
    assert.match(html, /\{\{range \$i, \$s := \.PaymentLines\}\}\{\{if \$i\}\}\s*<br\s*\/?>\s*\{\{end\}\}\{\{\$s\}\}\{\{end\}\}/);
    assert.doesNotMatch(html, /pre-line/);
  });

  it("leaves the heading out without a payment note", async () => {
    assert.doesNotMatch((await received(KEY, { PaymentLines: [] })).shown, /Nasıl ödenir/);
  });

  it("carries the way out and is an announcement by e-mail alone", async () => {
    const link = "https://api.example.com/u/abc";
    assert.ok((await received(KEY, { UnsubscribeUrl: link })).html.includes(`href="${link}"`));
    assert.deepEqual(findTemplate(KEY)?.meta.notification, { category: "club.duyuru", required: false, defaultChannels: ["email"], lane: "bulk" });
  });
});

describe("app.problem-reported", () => {
  it("says how many reports came in for which app, and opens the page core names", async () => {
    const { subject, html, shown } = await received("app.problem-reported", { Count: 12, PanelUrl: "https://admin.yildizskylab.com/ornek" });
    assert.equal(subject, "SkyApp: 12 yeni sorun bildirimi");
    assert.match(shown, /SkyApp için 12 yeni sorun bildirimi var\./);
    assert.ok(html.includes('href="https://admin.yildizskylab.com/ornek"'), "the button");
  });

  it("takes neither a report's text nor its reporter", () => {
    assert.deepEqual(findTemplate("app.problem-reported")?.meta.variables, ["AppName", "Count", "PanelUrl"]);
  });
});
