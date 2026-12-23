/**
 * The notices of a News version's way to publication, read with the variables
 * core-backend's internal/newsnotice Sender gives every one of them: the
 * first News's own fields, and all of them (at most 20) as Items.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate, templates } from "../../../emails";
import { fillSampleValues, renderComponent, type SampleValues } from ".";
import { expandRanges, words } from "./testing";

const PANEL = "https://admin.yildizskylab.com/news";
/** notices.go batched: the kinds gathered into one notification. */
const GATHERED = ["news.review-requested", "news.approval-requested", "news.restricted-digest", "news.sync-failing", "news.sync-drift", "news.mail-failed"];
const SINGLE = ["news.reminder", "news.decided", "news.dropped", "news.published"];

interface Item {
  Title: string;
  NewsKind: string;
  TeamName: string;
  Change: string;
  Url: string;
}

const item = (n: number, more: Partial<Item> = {}): Item => ({ Title: `Kayıt ${n}`, NewsKind: "duyuru", TeamName: "", Change: "", Url: `${PANEL}/n-${n}`, ...more });

/** Sender.NewsNotice's variables. */
const sent = (Items: Item[], more: SampleValues = {}): SampleValues => ({
  Title: Items[0].Title,
  NewsKind: Items[0].NewsKind,
  TeamName: Items[0].TeamName,
  Decision: Items[0].Change,
  Late: "",
  Live: "",
  Audience: "approvers",
  Count: Items.length,
  Items,
  Url: Items.length === 1 ? Items[0].Url : `${PANEL}/queue`,
  ...more,
});

async function received(key: string, vars: SampleValues) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  const html = fillSampleValues(expandRanges(result.html, vars, "html"), vars);
  const plain = fillSampleValues(expandRanges(result.plainText, vars, "text"), vars, { as: "text" });
  const subject = fillSampleValues(template.meta.subject, vars, { as: "text" });
  assert.doesNotMatch((html + plain + subject).replace(/«UnsubscribeUrl»/g, ""), /\{\{|«|undefined/, `${key}: a value is missing`);
  return { subject, html, shown: words(html), plain };
}

describe("the notices of a News version", () => {
  it("are core's ten, each a required type by e-mail alone, with the variables core gives", () => {
    const news = templates.filter(({ meta }) => meta.key.startsWith("news."));
    assert.deepEqual(news.map(({ meta }) => meta.key).sort(), [...GATHERED, ...SINGLE].sort());
    const given = sent([item(1)]);
    for (const { meta } of news) {
      assert.deepEqual(meta.notification, { category: null, required: true, defaultChannels: ["email"], lane: "system" }, meta.key);
      assert.deepEqual([...meta.variables].sort(), Object.keys(given).sort(), meta.key);
      assert.deepEqual(Object.keys(meta.sample).sort(), Object.keys(given).sort(), meta.key);
      for (const one of meta.sample.Items as object[]) assert.deepEqual(Object.keys(one).sort(), Object.keys(item(1)).sort(), meta.key);
    }
  });

  it("name the News in the subject and the mail, and lead to it", async () => {
    const subjects: Record<string, string> = {
      "news.review-requested": "Ön onay bekliyor",
      "news.approval-requested": "YK onayı bekliyor",
      "news.reminder": "Onay bekliyor",
      "news.dropped": "Taslağa döndü",
      "news.published": "Yayında",
      "news.sync-failing": "Sitelere yazılamıyor",
      "news.sync-drift": "Panel dışından değiştirilmiş",
      "news.mail-failed": "E-postası gitmedi",
    };
    for (const [key, prefix] of Object.entries(subjects)) {
      const { subject, html, shown, plain } = await received(key, sent([item(1, { Title: "Ekip & kayıtlar", NewsKind: "haber" })]));
      assert.equal(subject, `${prefix}: Ekip & kayıtlar`);
      assert.match(shown, /Ekip &amp; kayıtlar/, key);
      assert.match(plain, /Ekip & kayıtlar/, key);
      assert.ok(html.includes(`href="${PANEL}/n-1"`), key);
    }
  });

  it("cut a long title in the subject alone, by characters", async () => {
    const long = "ğ".repeat(61);
    for (const key of ["news.published", "news.sync-drift"]) {
      const { subject, shown } = await received(key, sent([item(1, { Title: long })]));
      assert.ok(subject.endsWith(`: ${"ğ".repeat(60)}…`), subject);
      assert.ok(shown.includes(long), key);
    }
    assert.ok((await received("news.published", sent([item(1, { Title: long.slice(1) })]))).subject.endsWith("ğ"));
  });

  it("read without a title, a Team or an address", async () => {
    for (const { meta } of templates.filter(({ meta }) => meta.key.startsWith("news."))) {
      const { subject, html, shown } = await received(meta.key, sent([item(1, { Title: "", Url: "" })]));
      assert.match(subject, /haber|Haber/, meta.key);
      assert.doesNotMatch(subject, /:\s*…?$/, meta.key);
      assert.ok(!html.includes('href=""') && !html.includes(PANEL), meta.key);
      assert.doesNotMatch(shown, / · Kayıt|Panelde Aç|Kaydı Aç|Taslağı Aç/, meta.key);
    }
  });

  it("list all that wait, with their kind and Team, and count them", async () => {
    for (const key of ["news.review-requested", "news.approval-requested"]) {
      const { subject, html, shown } = await received(key, sent([item(1), item(2, { NewsKind: "haber", TeamName: "AIRLAB" })], { Count: 23 }));
      assert.match(subject, /bekleyen haber ya da duyuru var$/);
      assert.match(shown, / 23 haber ya da duyuru /);
      assert.match(shown, /Duyuru Kayıt 1 Haber · AIRLAB Kayıt 2 /);
      for (const href of [`${PANEL}/n-1`, `${PANEL}/n-2`, `${PANEL}/queue`]) assert.ok(html.includes(`href="${href}"`), `${key}: ${href}`);
    }
  });

  it("remind of the decision the version waits for", async () => {
    assert.match((await received("news.reminder", sent([item(1, { Change: "leader_review" })]))).shown, /Bir duyuru 48 saattir lider ön onayını bekliyor/);
    assert.match((await received("news.reminder", sent([item(1, { Change: "in_review", NewsKind: "haber" })]))).shown, /Bir haber 48 saattir YK onayını bekliyor/);
  });

  it("say each decision, and one they do not know without calling it a refusal", async () => {
    const said: Record<string, [subject: string, title: string]> = {
      forwarded: ["YK onayına iletildi", "YK Onayına İletildi"],
      approved: ["Onaylandı", "Onaylandı"],
      returned: ["Sana geri döndü", "Sana Geri Döndü"],
      leader_returned: ["Sana geri döndü", "Sana Geri Döndü"],
      rejected: ["Reddedildi", "Reddedildi"],
      leader_rejected: ["Reddedildi", "Reddedildi"],
      later_decision: ["Karar verildi", "Karar Verildi"],
    };
    const titles = new Set(Object.values(said).map(([, title]) => title));
    for (const [Change, [subject, title]] of Object.entries(said)) {
      const mail = await received("news.decided", sent([item(1, { Change })]));
      assert.equal(mail.subject, `${subject}: Kayıt 1`);
      for (const body of [mail.shown, mail.plain]) {
        assert.deepEqual([...titles].filter((other) => body.includes(other)), [title], Change);
        assert.doesNotMatch(body, /ve yayında|hemen yayımlandı/, Change);
      }
      assert.equal(mail.shown.includes("Zamanı gelince yayımlanacak."), Change === "approved", Change);
    }
  });

  it("say an approval that put it live, late or not", async () => {
    const approved = [item(1, { Change: "approved" })];
    const live = await received("news.decided", sent(approved, { Live: "yes" }));
    assert.equal(live.subject, "Onaylandı ve yayında: Kayıt 1");
    assert.match(live.shown, /Gönderdiğin duyuru onaylandı ve yayında\./);
    assert.doesNotMatch(live.shown, /Zamanı gelince|geçtiği için/);
    assert.match((await received("news.decided", sent(approved, { Live: "yes", Late: "yes" }))).shown, /ve yayında\. Yayın zamanı onay beklerken geçtiği için hemen yayımlandı\./);
  });

  it("say what happened to each of the day's changes and the failures", async () => {
    const lists: Record<string, [codes: string[], says: string]> = {
      "news.restricted-digest": [["unpublished", "restricted", "later"], "Yayından kaldırıldı Kayıt 1 Kısıtlandı Kayıt 2 Değiştirildi Kayıt 3 "],
      "news.sync-failing": [["timeout", "forbidden", "core", "later"], "Yeniden deneniyor Kayıt 1 Yazma durdu, incelenmeli Kayıt 2 Yeniden deneniyor Kayıt 3 Durumu panelden kontrol et Kayıt 4 "],
      "news.mail-failed": [
        ["expired", "news_send.no_recipients", "team_gone", "news_send.team_unknown", "news_send.not_published", "refused"],
        "Bir gün boyunca gönderilemedi Kayıt 1 Gönderilecek yeni alıcı yok Kayıt 2 Seçilen ekip artık yok Kayıt 3 Seçilen ekip artık yok Kayıt 4 Artık yayında değil Kayıt 5 Gönderilemedi Kayıt 6 ",
      ],
    };
    for (const [key, [codes, says]] of Object.entries(lists)) {
      const { shown } = await received(key, sent(codes.map((Change, at) => item(at + 1, { Change }))));
      assert.ok(shown.includes(says), `${key}: ${shown}`);
    }
    for (const [Change, prefix] of [["unpublished", "Yayından kaldırıldı"], ["restricted", "Kısıtlandı"]]) {
      assert.equal((await received("news.restricted-digest", sent([item(1, { Change })]))).subject, `${prefix}: Kayıt 1`);
    }
  });
});
