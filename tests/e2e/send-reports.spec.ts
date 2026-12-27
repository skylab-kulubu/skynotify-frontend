/**
 * Raporlar: the sends side by side with what came of each, a small summary
 * over them, the filters in the address and in the CSV file. A count
 * SkyNotify does not know is "bilinmiyor", in the table and in the summary.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { TEAMS } from "./ekran/veri";

const table = (page: Page) => page.getByRole("table", { name: "Gönderim raporları" });
/** The table's rows without the header's. */
const rows = (page: Page) => table(page).locator('[data-slot="data-list-row"]');
const summary = (page: Page) => page.getByRole("region", { name: "Özet" });
const kind = (page: Page, name: string) => page.getByRole("group", { name: "Gönderim türü" }).getByRole("button", { name });
const chip = (page: Page, name: string) => page.getByRole("button", { name: `${name} filtresini kaldır` });
const tracked = (people: number, opened: number, clicked: number | null) => ({ retained: false, tracked_recipients: people, unique_likely_human_opens: opened, unique_clickers: clicked });

function seed(skynotify: MockSkyNotify) {
  const bulletin = skynotify.addTemplate({ name: "Kasım bülteni", subject: "Bülten", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const invite = skynotify.addTemplate({ name: "Atölye daveti", subject: "Atölye", mainMode: "html", htmlContent: "<p>Atölye</p>", plainText: "Atölye" });
  const list = skynotify.addList({ name: "GECEKODU üyeleri", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  const known = skynotify.addSend({ templateId: bulletin.id, listId: list, createdAt: "2026-11-10T09:00:00Z" });
  skynotify.setReport(known, { recipients: 200, sent: 196, delivered: 190, undelivered: 8, refused: 2, tracking: tracked(180, 90, 18), unsubscribed: 3 });
  const blind = skynotify.addSend({ templateId: invite.id, listId: list, createdAt: "2026-11-20T09:00:00Z" });
  skynotify.setReport(blind, { recipients: 50, sent: 46, delivered: null, undelivered: null, refused: 4, tracking_requested: true, tracking: null, unsubscribed: null });
  const single = skynotify.addSend({ templateId: invite.id, recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }], createdAt: "2026-11-22T09:00:00Z" });
  return { bulletin: bulletin.id, invite: invite.id, known, blind, single };
}

/** One send still going after a first failure (its status says `failed`), one cancelled on the way (`sent`), one never tracked. */
function seedUnfinished(skynotify: MockSkyNotify) {
  const add = (name: string, createdAt: string) => {
    const template = skynotify.addTemplate({ name, subject: name, mainMode: "html", htmlContent: "<p>x</p>", plainText: "x" });
    return skynotify.addSend({ templateId: template.id, listId: list, createdAt });
  };
  const list = skynotify.addList({ name: "Üyeler", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  skynotify.setReport(add("Süren duyuru", "2026-12-20T09:00:00Z"), { status: "failed", recipients: 200, sent: 39, pending: 160, delivered: 38, undelivered: 2, refused: 1, tracking: tracked(200, 9, 2), unsubscribed: 0 });
  skynotify.setReport(add("Yarıda kalan duyuru", "2026-12-19T09:00:00Z"), { status: "sent", recipients: 300, sent: 40, cancelled_at: "2026-12-19T09:05:00Z", delivered: 40, tracking: tracked(300, 12, 3), unsubscribed: 0 });
  skynotify.setReport(add("Takipsiz duyuru", "2026-12-18T09:00:00Z"), { recipients: 500, sent: 499, delivered: 499, undelivered: 1, refused: 1, tracking_requested: false, tracking: null, unsubscribed: 2 });
}

/** The next page the table asks for: the summary's request has no order. */
async function asked(page: Page, act: () => Promise<unknown>): Promise<URLSearchParams> {
  const request = page.waitForRequest((candidate) => {
    const url = new URL(candidate.url());
    return url.pathname.endsWith("/mail_tasks/report") && url.searchParams.has("_sort");
  });
  await act();
  return new URL((await request).url()).searchParams;
}

test("the sends to many stand side by side, an unknown count said as unknown", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const ids = seed(skynotify);
  await page.goto("/");
  await page.getByRole("complementary", { name: "Gezinme" }).getByRole("link", { name: "Raporlar" }).click();
  await expect(page).toHaveURL("/reports");
  await expect(page.getByRole("heading", { name: "Raporlar", level: 1 })).toBeVisible();

  await expect(rows(page)).toHaveCount(2);
  const [blind, known] = [rows(page).nth(0), rows(page).nth(1)];
  for (const text of ["Kasım bülteni", "GECEKODU üyeleri", "%95", "190 / 200", "%50", "90 / 180", "%10", "18 / 180"]) await expect(known).toContainText(text);
  // Delivered, opened, clicked and unsubscribed are not known; of the ones refused, the four it was told while sending.
  await expect(blind).toContainText("Atölye daveti");
  await expect(blind.getByRole("cell").filter({ hasText: /^bilinmiyor$/ })).toHaveCount(4);
  await expect(blind.getByRole("cell").filter({ hasText: /^en az 4$/ })).toHaveCount(1);
  await expect(blind.getByRole("cell").filter({ hasText: "%" })).toHaveCount(0);

  await expect(summary(page)).toContainText("%95");
  await expect(summary(page).getByText("1 gönderimde bilinmiyor")).toHaveCount(4);

  await known.getByRole("link", { name: "Kasım bülteni" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${ids.known}`);
  await page.goBack();
  await expect(rows(page)).toHaveCount(2);
});

test("a send still going and one cancelled on the way have counts and a badge, no rate, and are not in the summary", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seedUnfinished(skynotify);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/reports");
  await expect(rows(page)).toHaveCount(3);
  const row = (name: string) => rows(page).filter({ hasText: name });
  for (const text of ["Sorunlu", "38 / 200", "9 / 200"]) await expect(row("Süren duyuru")).toContainText(text);
  for (const text of ["İptal edildi", "40 / 300", "12 / 300"]) await expect(row("Yarıda kalan duyuru")).toContainText(text);
  for (const name of ["Süren duyuru", "Yarıda kalan duyuru"]) await expect(row(name)).not.toContainText("%");
  // Not everyone: the share does not round up to all of them.
  await expect(row("Takipsiz duyuru")).toContainText("%99,8");
  await expect(row("Takipsiz duyuru").getByRole("cell").filter({ hasText: /^izlenmiyor$/ })).toHaveCount(2);

  await expect(page.getByText("1 gönderimin özeti; 1 süren, 1 iptal edilen gönderim katılmadı")).toBeVisible();
  await expect(summary(page)).toContainText("499 / 500");
  await expect(summary(page).getByText("izlenmiyor")).toHaveCount(2);
});

test("a paused send says so, and one that went to the inbox alone is not called one without recipients", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { known, blind } = seed(skynotify);
  skynotify.setReport(known, { status: "failed", recipients: 200, sent: 39, pending: 160, delivered: 38, undelivered: 1, refused: 1, paused_at: "2026-12-20T09:10:00Z", paused_reason: "failure_rate" });
  skynotify.setReport(blind, { recipients: 0, sent: 0, delivered: 0, undelivered: 0, refused: 0, unsubscribed: null, inbox_written: 40 });
  await page.goto("/reports");
  await expect(rows(page).filter({ hasText: "Kasım bülteni" })).toContainText("Otomatik duraklatıldı");
  await expect(rows(page).filter({ hasText: "Kasım bülteni" })).not.toContainText("Gönderiliyor");
  await expect(page.getByText("Özetlenecek gönderim yok; 1 duraklatılan, 1 yalnız kutuya giden gönderim katılmadı")).toBeVisible();
});

test("a send that skipped everyone says it was not sent, and is in no rate", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { blind } = seed(skynotify);
  skynotify.setReport(blind, { status: "failed", recipients: 4, skipped: 4, sent: 0, delivered: 0, undelivered: 0, refused: 0, tracking_requested: false, tracking: null, unsubscribed: null });
  await page.goto("/reports");
  await expect(rows(page).filter({ hasText: "Atölye daveti" })).toContainText("Gönderilmedi");
  await expect(page.getByText("1 gönderimin özeti; 1 gönderilmeyen gönderim katılmadı")).toBeVisible();
  await expect(summary(page)).toContainText("200 kişi");
});

test("a server that does not say whether a send is done gets counts, no rate and no summary", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { known } = seed(skynotify);
  skynotify.setReport(known, { recipients: 200, sent: 196, delivered: 190, tracking: tracked(180, 90, 18), pending: undefined, cancelled_at: undefined, tracking_requested: undefined });
  await page.goto("/reports");
  const row = rows(page).filter({ hasText: "Kasım bülteni" });
  await expect(row).toContainText("190 / 200");
  await expect(row).not.toContainText("%");
  await expect(page.getByText(/özeti/)).toHaveCount(0);
});

test("the kind, the template and the days narrow the table, the summary and the file, and stay in the address", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const ids = seed(skynotify);
  await page.goto("/reports");
  await expect(rows(page)).toHaveCount(2);

  await kind(page, "Tek kişiye").click();
  await expect(page).toHaveURL("/reports?kind=single");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Ayşe Yılmaz");
  await kind(page, "Tümü").click();
  await expect(rows(page)).toHaveCount(3);

  await page.getByRole("combobox", { name: "Şablon" }).fill("atölye");
  await page.getByRole("option", { name: "Atölye daveti" }).click();
  await expect(page).toHaveURL(`/reports?kind=all&template=${ids.invite}`);
  await expect(rows(page)).toHaveCount(2);
  await expect(chip(page, "Şablon: Atölye daveti")).toBeVisible();

  const query = await asked(page, () => page.goto(`/reports?kind=all&template=${ids.invite}&from=2026-11-01&to=2026-11-21`));
  expect(Object.fromEntries(query)).toMatchObject({ template_id: ids.invite, from: "2026-11-01", to: "2026-11-21" });
  expect(query.has("kind")).toBe(false);
  await expect(rows(page)).toHaveCount(1);
  // One send is left, and none of its delivery is known: no rate for the summary either.
  await expect(summary(page)).not.toContainText("%");
  await expect(page.getByRole("combobox", { name: "Şablon" })).toHaveValue("Atölye daveti");

  const file = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith("/mail_tasks.csv"));
  await page.getByRole("button", { name: "CSV indir" }).click();
  expect(Object.fromEntries(new URL((await file).url()).searchParams)).toEqual({ template_id: ids.invite, from: "2026-11-01", to: "2026-11-21" });

  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await chip(page, "Tarih: 1 Kas – 21 Kas").click();
  await expect(page).toHaveURL(`/reports?kind=all&template=${ids.invite}`);
  await page.goBack();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Temizle", exact: true }).click();
  await expect(page).toHaveURL("/reports?kind=all");
  await expect(rows(page)).toHaveCount(3);
});

test("a preset picks the days, and an archived template's sends are still found", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const ids = seed(skynotify);
  skynotify.archiveTemplate(ids.bulletin);
  await page.goto("/reports");
  await page.getByRole("button", { name: /Tarih aralığı/ }).click();
  await page.getByRole("button", { name: "Son 7 gün" }).click();
  await expect(page).toHaveURL(/\/reports\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByText("Süzgece uyan gönderim yok.")).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "CSV indir" })).toBeDisabled();

  await page.goto(`/reports?template=${ids.bulletin}`);
  await expect(chip(page, "Şablon: Kasım bülteni")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
});

test("the opens and the date order the table from their headers", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const ids = seed(skynotify);
  skynotify.setReport(ids.blind, { recipients: 50, delivered: 50, tracking: tracked(50, 5, 1) });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/reports");
  const header = (name: string) => table(page).getByRole("columnheader", { name }).getByRole("button");
  await expect(rows(page).first()).toContainText("Atölye daveti");

  const byRate = await asked(page, () => header("Açılma").click());
  expect(byRate.get("_sort")).toBe("open_rate");
  expect(byRate.get("_order")).toBe("desc");
  await expect(page).toHaveURL("/reports?sort=open_rate");
  await expect(rows(page).first()).toContainText("Kasım bülteni");
  await header("Açılma").click();
  await expect(page).toHaveURL("/reports?sort=open_rate&order=asc");
  await expect(rows(page).first()).toContainText("Atölye daveti");
  await header("Tarih").click();
  await expect(page).toHaveURL("/reports");
  await header("Tarih").click();
  await expect(page).toHaveURL("/reports?order=asc");
  await expect(rows(page).first()).toContainText("Kasım bülteni");
});

test("on a phone the order is picked from a list, and one from the address is named and can be removed", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/reports?sort=open_rate");
  await expect(rows(page).first()).toContainText("Kasım bülteni");
  await chip(page, "Sıra: Açılma oranı yüksek").click();
  await expect(page).toHaveURL("/reports");
  await expect(rows(page).first()).toContainText("Atölye daveti");
  await page.getByRole("combobox", { name: "Sıralama" }).click();
  await page.getByRole("option", { name: "Eski önce" }).click();
  await expect(page).toHaveURL("/reports?order=asc");
  await expect(rows(page).first()).toContainText("Kasım bülteni");
});

test("many sends come by the page, the summary says it adds up the newest hundred, and a page past the end is the last", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const template = skynotify.addTemplate({ name: "Bülten", subject: "Bülten", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const list = skynotify.addList({ name: "Üyeler", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  for (let index = 0; index < 110; index += 1) skynotify.addSend({ templateId: template.id, listId: list });

  await page.goto("/reports");
  await expect(page.getByText("110 gönderimden 1–25")).toBeVisible();
  await expect(page.getByText("Son 100 gönderimin özeti")).toBeVisible();
  await page.getByRole("navigation", { name: "Rapor sayfaları" }).getByRole("button", { name: "Sayfa 2", exact: true }).click();
  await expect(page).toHaveURL("/reports?page=2");
  await expect(page.getByText("110 gönderimden 26–50")).toBeVisible();

  await page.goto("/reports?page=99");
  await expect(page).toHaveURL("/reports?page=5");
  await expect(rows(page)).toHaveCount(10);
});

test("a failure says so and asks again; no sends yet is not a failure", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  let down = true;
  await page.route("**/mail_tasks/report?*", (route) =>
    down ? route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ code: "server.internal" }) }) : route.fallback(),
  );
  void skynotify;
  await page.goto("/reports");
  await expect(page.getByText("Raporlar yüklenemedi")).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByText("Henüz toplu gönderim yok.")).toBeVisible();
});

for (const profile of ["leader", "individual", "teamSeat"] as const) {
  test(`${profile} does not read the sends: no Raporlar in the menu, and its address does not open`, async ({ page, skynotify, signIn }) => {
    if (profile === "teamSeat") skynotify.setTeamAudiences([...TEAMS]);
    await signIn(profile);
    await page.goto("/reports");
    await expect(page.getByText("Bu sayfayı görme yetkin yok")).toBeVisible();
    await expect(page.getByRole("link", { name: "Raporlar" })).toHaveCount(0);
  });
}

test("on a phone every figure is under the send's name, and nothing runs off the screen", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/reports");
    await expect(rows(page)).toHaveCount(2);
    const known = rows(page).filter({ hasText: "Kasım bülteni" });
    for (const text of ["Teslim %95 (190 / 200)", "Açılma %50 (90 / 180)", "Tıklama %10 (18 / 180)", "Çıkış 3", "Kalıcı ret 8"]) await expect(known.getByText(text)).toBeVisible();
    await expect(rows(page).filter({ hasText: "Atölye daveti" }).getByText("Teslim bilinmiyor")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
});
