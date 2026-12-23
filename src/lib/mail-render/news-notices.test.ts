/**
 * The notices of a News version's way to publication. core's Notifier has no
 * implementation yet, so the variables here are the contract it writes one
 * against: core-backend internal/news NoticeItem by its JSON names, as Items
 * for a notice core gathers (batched) and by themselves for one it never does.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate, templates } from "../../../emails";
import { fillSampleValues, renderComponent, type SampleValues } from ".";
import { expandRanges, words } from "./testing";

const PANEL = "https://admin.yildizskylab.com/news";
/** NoticeItem's JSON names. */
const ITEM = ["newsId", "versionId", "versionNumber", "decision", "late", "at"];
/** notices.go batched: the kinds gathered into one notification. */
const GATHERED = ["news.review-requested", "news.approval-requested", "news.restricted-digest", "news.sync-failing", "news.sync-drift"];
const SINGLE = ["news.reminder", "news.decided", "news.dropped", "news.published"];

/** The mail with exactly these variables, as core would send them. */
async function received(key: string, vars: SampleValues) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  const html = fillSampleValues(expandRanges(result.html, vars, "html"), vars);
  const plain = fillSampleValues(expandRanges(result.plainText, vars, "text"), vars, { as: "text" });
  const subject = fillSampleValues(template.meta.subject, vars, { as: "text" });
  assert.doesNotMatch(html + plain + subject, /\{\{|«|undefined/, `${key}: a value is missing`);
  return { subject, html, shown: words(html), plain };
}

const item = (newsId: string, versionNumber: number, decision?: string) => ({ newsId, versionNumber, ...(decision && { decision }), at: "2027-01-05T09:10:00Z" });

describe("the notices of a News version", () => {
  it("are core's nine, each a required type by e-mail alone", () => {
    const news = templates.filter(({ meta }) => meta.key.startsWith("news."));
    assert.deepEqual(news.map(({ meta }) => meta.key).sort(), [...GATHERED, ...SINGLE].sort());
    for (const { meta } of news) {
      assert.deepEqual(meta.notification, { category: null, required: true, defaultChannels: ["email"], lane: "system" }, meta.key);
    }
  });

  it("read the gathered items, or the one item's own fields, by core's names", () => {
    for (const key of GATHERED) {
      const { variables, sample } = findTemplate(key)!.meta;
      assert.deepEqual(variables, ["Items"], key);
      for (const one of sample.Items as object[]) assert.ok(Object.keys(one).every((name) => ITEM.includes(name)), key);
    }
    for (const key of SINGLE) assert.ok(findTemplate(key)!.meta.variables.every((name) => ITEM.includes(name)), key);
  });

  it("count what waits and open the queue of who decides", async () => {
    const Items = [item("n-1", 1), item("n-2", 3)];
    for (const [key, view] of [["news.review-requested", "review"], ["news.approval-requested", "approval"]]) {
      const { html, shown } = await received(key, { Items });
      assert.match(shown, /Yeni gönderim 2 /);
      assert.ok(html.includes(`href="${PANEL}/queue?view=${view}"`), key);
    }
  });

  it("remind of the decision the version waits for", async () => {
    assert.match((await received("news.reminder", item("n-1", 2, "leader_review"))).shown, /lider ön onayını bekliyor/);
    const { html, shown } = await received("news.reminder", item("n-1", 2, "in_review"));
    assert.match(shown, /YK onayını bekliyor/);
    assert.ok(html.includes(`href="${PANEL}/n-1"`));
  });

  it("say each decision, and one they do not know without calling it a refusal", async () => {
    const said: Record<string, [subject: RegExp, title: string]> = {
      forwarded: [/YK onayına iletildi$/, "YK Onayına İletildi"],
      approved: [/onaylandı$/, "Onaylandı"],
      returned: [/sana geri döndü$/, "Sana Geri Döndü"],
      leader_returned: [/sana geri döndü$/, "Sana Geri Döndü"],
      rejected: [/reddedildi$/, "Reddedildi"],
      leader_rejected: [/reddedildi$/, "Reddedildi"],
      later_decision: [/hakkında karar verildi$/, "Karar Verildi"],
    };
    const titles = new Set(Object.values(said).map(([, title]) => title));
    for (const [decision, [subject, title]] of Object.entries(said)) {
      const mail = await received("news.decided", item("n-1", 2, decision));
      assert.match(mail.subject, subject, decision);
      for (const body of [mail.shown, mail.plain]) {
        assert.deepEqual([...titles].filter((other) => body.includes(other)), [title], decision);
        assert.doesNotMatch(body, /hemen yayımlandı/, decision);
      }
      assert.ok(mail.html.includes(`href="${PANEL}/n-1"`));
    }
    assert.match((await received("news.decided", { ...item("n-1", 2, "approved"), late: true })).shown, /beklerken geçtiği için hemen yayımlandı\./);
  });

  it("tell the submitter it went live, or came back undecided", async () => {
    assert.match((await received("news.published", item("n-1", 2))).shown, /yayımlandı\. Sürüm 2 → Kaydı Aç/);
    assert.match((await received("news.dropped", item("n-1", 2))).shown, /yedi gün içinde karar verilmedi\. Taslağını yeniden gönderebilirsin\. Sürüm 2 → Taslağı Aç/);
  });

  it("list every item of the day's changes, the failures and the drifts with its history", async () => {
    const lists: Record<string, [codes: string[], says: string]> = {
      "news.restricted-digest": [["unpublished", "restricted", "later"], "Yayından kaldırıldı Sürüm 1 Kısıtlandı Sürüm 2 Değiştirildi Sürüm 3 "],
      "news.sync-failing": [["timeout", "forbidden", "core"], "Yeniden deneniyor Sürüm 1 Yazma durdu, incelenmeli Sürüm 2 Yeniden deneniyor Sürüm 3 "],
      "news.sync-drift": [["drift", "drift"], "Geri yazıldı Sürüm 1 Geri yazıldı Sürüm 2 "],
    };
    for (const [key, [codes, says]] of Object.entries(lists)) {
      const { html, shown } = await received(key, { Items: codes.map((code, at) => item(`n-${at + 1}`, at + 1, code)) });
      assert.ok(shown.includes(says), `${key}: ${shown}`);
      codes.forEach((_, at) => assert.ok(html.includes(`href="${PANEL}/n-${at + 1}/history"`), key));
    }
  });
});
