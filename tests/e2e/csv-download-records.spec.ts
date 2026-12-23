/**
 * "CSV indirmeleri" under Özet, folded until opened, against the mock of
 * skynotify-backend's GET /csv_downloads: DK (skynotify:audit:read) sees who
 * downloaded which file, newest first; SkyNotify's administrator, who
 * downloads the files without the audit role, sees no section and the page
 * never asks; a backend without the route shows none. Every person here is
 * made up.
 */
import { expect, test } from "./fixtures";
import type { CsvDownloadFixture } from "./fixtures/mock-api";

const SEND = "5c0de000-0000-4000-8000-000000000001";

const download = (id: number, more: Partial<CsvDownloadFixture> = {}): CsvDownloadFixture => ({
  id,
  actor: { sub: "s-mert", name: "Mert Yönetici" },
  kind: "sends",
  task_id: null,
  row_count: 10,
  filters: {},
  created_at: "2026-12-21T09:40:00Z",
  ...more,
});

test("DK sees who downloaded which file, with what narrowed it", async ({ page, skynotify, signIn, linkTo }) => {
  await signIn("dk");
  skynotify.recordCsvDownloads([
    download(3, { actor: { sub: "s-ayse", name: "Ayşe Yönetici" }, filters: { status: "failed", q: true }, row_count: 1046 }),
    download(2, { kind: "recipients", task_id: SEND, row_count: 312 }),
    download(1, { actor: { sub: "00000000-0000-4000-8000-000000000000", name: "Silinmiş kullanıcı" }, kind: "suppressions" }),
  ]);
  await page.goto("/");

  const section = page.getByRole("region", { name: "CSV indirmeleri" });
  const toggle = section.getByRole("button", { name: "CSV indirmeleri" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(section.getByRole("columnheader")).toHaveText(["Kim", "Ne zaman", "Dosya", "Satır"]);
  const rows = section.getByRole("row");
  await expect(rows).toHaveCount(1 + 3);
  await expect(rows.nth(1)).toContainText("Ayşe Yönetici");
  await expect(rows.nth(1)).toContainText("Sorunlu · arama");
  await expect(rows.nth(1)).toContainText("1.046");
  await expect(rows.nth(2).getByRole("link", { name: "Gönderimin alıcıları" })).toHaveAttribute("href", linkTo(`/mail-tasks/show/${SEND}`));
  await expect(rows.nth(3)).toContainText("Silinmiş kullanıcı");
  await expect(rows.nth(3)).toContainText("Engellenen adresler");

  // Its name is read whole, on a phone too, where nothing runs past the page.
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await toggle.locator("span").evaluate((name) => name.scrollWidth - name.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("the section stays open from one page to the next", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  skynotify.recordCsvDownloads(Array.from({ length: 21 }, (_, index) => download(21 - index, { row_count: 21 - index })));
  await page.goto("/");

  const section = page.getByRole("region", { name: "CSV indirmeleri" });
  await section.getByRole("button", { name: "CSV indirmeleri" }).click();
  await expect(section.getByRole("row")).toHaveCount(1 + 20);
  const pages = section.getByRole("navigation", { name: "İndirme sayfaları" });
  await pages.getByRole("button", { name: "Sayfa 2" }).click();
  await expect(section.getByRole("row")).toHaveCount(1 + 1);
  await pages.getByRole("button", { name: "Sayfa 1" }).click();
  await expect(section.getByRole("row")).toHaveCount(1 + 20);
});

test("without the audit role there is no section and the page never asks", async ({ page, skynotify, signIn }) => {
  await signIn("admin");
  skynotify.recordCsvDownloads([download(1)]);
  await page.goto("/");

  await expect(page.getByRole("table", { name: "Son gönderimler" })).toBeVisible();
  await expect(page.getByRole("region", { name: "CSV indirmeleri" })).toHaveCount(0);
  expect(skynotify.csvDownloadRequests()).toHaveLength(0);
});

test("a backend without the route shows no section", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  await page.goto("/");

  await expect.poll(() => skynotify.csvDownloadRequests().length).toBeGreaterThan(0);
  await expect(page.getByRole("table", { name: "Son gönderimler" })).toBeVisible();
  await expect(page.getByRole("region", { name: "CSV indirmeleri" })).toHaveCount(0);
});
