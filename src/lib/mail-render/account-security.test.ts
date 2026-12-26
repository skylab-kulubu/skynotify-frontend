/**
 * The account security mails: what changed, when, and what to do about it. A
 * sender passes what it knows; a value it does not know leaves no empty row,
 * no "<no value>" and no dead button.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, renderComponent } from ".";

const SECURITY_PAGE = "https://my.yildizskylab.com/security";

const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

async function received(key: string, sent: Record<string, string>) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  const values = { ...Object.fromEntries(template.meta.variables.map((name) => [name, ""])), ...sent };
  const html = fillSampleValues(result.html, values);
  return { subject: fillSampleValues(template.meta.subject, values, { as: "text" }), html, shown: text(html) };
}

const inboxCases = JSON.parse(await readFile(join(import.meta.dirname, "testdata", "inbox-texts.json"), "utf8")) as {
  type: string;
  when: string;
}[];
const titles = inboxCases.filter(({ type }) => type === "account.security-alert").map(({ when }) => when);

describe("account.security-alert", () => {
  for (const EventTitle of titles) {
    it(`says "${EventTitle}" when the sender knows nothing else`, async () => {
      const { subject, html, shown } = await received("account.security-alert", { EventTitle });
      assert.equal(subject, `SKY LAB hesabında: ${EventTitle}`);
      assert.ok(shown.includes(EventTitle));
      for (const label of ["Tarih", "Cihaz ", "Konum", "IP adresi", "sen yapmadıysan"]) assert.ok(!shown.includes(label), label);
      assert.ok(html.includes(`href="${SECURITY_PAGE}"`), "the button opens the security page");
      if (EventTitle === "Bir yönetici hesabını değiştirdi") {
        assert.match(shown, /Beklemiyorsan info@yildizskylab\.com adresine yaz\..*Hesabıma Git/);
        assert.doesNotMatch(shown, /haberin yoksa|parolanı değiştir|Hesabımı Güvene Al/);
      } else {
        assert.match(shown, /haberin yoksa hesabını güvene al: .* geçiş anahtarını \(passkey\) ve cihazı kaldır\. Giremiyorsan info@yildizskylab\.com adresine yaz\..*Hesabımı Güvene Al/);
        assert.doesNotMatch(shown, /Beklemiyorsan|Hesabıma Git/);
        assert.equal(shown.includes("Bağlanan hesabı kaldırmamız için de bu adrese yaz."), EventTitle === "Giriş hesabı bağlandı");
      }
    });
  }

  it("shows each detail on its own, without the others", async () => {
    const details = { OccurredAt: ["Tarih", "22.12.2026 16:04"], DeviceLabel: ["Cihaz", "macOS"], Location: ["Konum", "İstanbul"], IpAddress: ["IP adresi", "203.0.113.7"] };
    for (const [name, [label, value]] of Object.entries(details)) {
      const { shown } = await received("account.security-alert", { EventTitle: "Yeni parola belirlendi", [name]: value });
      assert.ok(shown.includes(`${label} ${value}`), name);
      for (const [other, [otherLabel, otherValue]] of Object.entries(details)) {
        if (other !== name) assert.ok(!shown.includes(`${otherLabel} ${otherValue}`) && !shown.includes(otherValue), other);
      }
    }
  });

  it("the title list in the template's note is the one the cases cover", async () => {
    const source = await readFile(join(import.meta.dirname, "../../../emails/account-security-alert.tsx"), "utf8");
    assert.equal(titles.length, 12);
    for (const title of titles) assert.ok(source.includes(title), title);
  });
});

describe("account.primary-email-changed", () => {
  it("never shows the new address: the old one may be a stranger's, entered by mistake", async () => {
    const { html } = await received("account.primary-email-changed", { OldEmail: "eski@example.com", NewEmail: "yeni@example.com" });
    assert.ok(html.includes("eski@example.com"));
    assert.ok(!html.includes("yeni@example.com") && !html.includes("Yeni adres"));
  });

  it("tells the old address what changed and where to go, also without the address", async () => {
    const { html, shown } = await received("account.primary-email-changed", { OccurredAt: "22.12.2026 16:04" });
    assert.ok(shown.includes("SKY LAB hesabının birincil e-posta adresi değişti."));
    assert.ok(shown.includes("Tarih 22.12.2026 16:04"));
    for (const label of ["Eski adres", "Yeni adres"]) assert.ok(!shown.includes(label), label);
    assert.ok(html.includes(`href="${SECURITY_PAGE}"`));
    assert.match(shown, /Giremiyorsan info@yildizskylab\.com adresine yaz\./);
  });
});
