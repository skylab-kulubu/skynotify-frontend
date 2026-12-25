/**
 * "Test postaları" under Özet, folded until opened, beside "CSV indirmeleri",
 * against the mock of skynotify-backend's GET /mail_test_sends: DK
 * (skynotify:audit:read) sees who sent a test mail of which template, newest
 * first; anyone else sees no section and the page never asks; a backend
 * without the route shows none. Every person here is made up.
 */
import { expect, test } from "./fixtures";
import type { TestMailFixture } from "./fixtures/mock-api";

const record = (id: number, more: Partial<TestMailFixture> = {}): TestMailFixture => ({
  id,
  actor: { sub: "s-mert", name: "Mert Yönetici" },
  kind: "send",
  template_id: "7c1f0000-0000-4000-8000-000000000001",
  template_name: "Eylül bülteni",
  template_version_seq: 4,
  recipients: 3,
  queued: 2,
  created_at: "2026-12-21T09:40:00Z",
  ...more,
});

test("DK sees who sent a test mail, of which template and to how many", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  skynotify.recordTestMails([
    record(3, { actor: { sub: "s-ayse", name: "Ayşe Yönetici" } }),
    record(2, { kind: "news", template_name: "Serbest Gönderim", template_version_seq: null, recipients: 1, queued: 1 }),
    record(1, { actor: { sub: "00000000-0000-4000-8000-000000000000", name: "Silinmiş kullanıcı" }, template_name: null, template_version_seq: null }),
  ]);
  await page.goto("/");

  const section = page.getByRole("region", { name: "Test postaları" });
  const toggle = section.getByRole("button", { name: "Test postaları" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(section.getByRole("columnheader")).toHaveText(["Kim", "Ne zaman", "Şablon", "Adres", "Giden"]);
  const rows = section.getByRole("row");
  await expect(rows).toHaveCount(1 + 3);
  await expect(rows.nth(1)).toContainText("Ayşe Yönetici");
  await expect(rows.nth(1)).toContainText("Eylül bülteni");
  await expect(rows.nth(1)).toContainText("Sürüm 4");
  await expect(rows.nth(1).getByRole("cell").nth(3)).toHaveText("3");
  await expect(rows.nth(1).getByRole("cell").nth(4)).toHaveText("2");
  await expect(rows.nth(2)).toContainText("Haber denemesi");
  await expect(rows.nth(3)).toContainText("Silinmiş kullanıcı");

  // Its name is read whole, on a phone too, where nothing runs past the page.
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await toggle.locator("span").evaluate((name) => name.scrollWidth - name.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("the section stays open from one page to the next", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  skynotify.recordTestMails(Array.from({ length: 21 }, (_, index) => record(21 - index)));
  await page.goto("/");

  const section = page.getByRole("region", { name: "Test postaları" });
  await section.getByRole("button", { name: "Test postaları" }).click();
  await expect(section.getByRole("row")).toHaveCount(1 + 20);
  const pages = section.getByRole("navigation", { name: "Test postası sayfaları" });
  await pages.getByRole("button", { name: "Sayfa 2" }).click();
  await expect(section.getByRole("row")).toHaveCount(1 + 1);
});

test("without the audit role there is no section and the page never asks", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  skynotify.recordTestMails([record(1)]);
  await page.goto("/");

  await expect(page.getByRole("table", { name: "Son gönderimler" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Test postaları" })).toHaveCount(0);
  expect(skynotify.testMailRecordRequests()).toHaveLength(0);
});

test("a backend without the route shows no section", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  await page.goto("/");

  await expect.poll(() => skynotify.testMailRecordRequests().length).toBeGreaterThan(0);
  await expect(page.getByRole("table", { name: "Son gönderimler" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Test postaları" })).toHaveCount(0);
});
