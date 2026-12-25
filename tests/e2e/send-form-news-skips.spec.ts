/**
 * The new send's two last pieces (Notify yeni gönderim, 2026-12-01):
 * "Haberden gönder" is Haber on Kime, which opens the News send form on the
 * record typed in; and Gözden geçir says how many the send would not reach,
 * and why, as skynotify-backend counts it (POST /mail_tasks/skip-count).
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";

function seed(skynotify: MockSkyNotify) {
  const free = skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "jsx",
    jsx: "export default () => null;",
    htmlContent: '<!DOCTYPE html><html><body><div class="t-body">{{safeHTML .BodyHtml}}</div></body></html>',
    plainText: "{{safeHTML .BodyHtml}}",
  });
  const list = skynotify.addList({
    name: "Kasım atölyesi katılımcıları",
    recipients: [
      { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
      { full_name: "Ali Can", email: "ali@ornek.com" },
      { full_name: "Zeynep Kaya", email: "zeynep@ornek.com" },
    ],
  });
  return { free, list };
}

/** News sends on, as skynotify-backend's GET /news_sends/availability says. */
async function newsOn(page: Page) {
  await page.route(`${E2E_API_URL}/news_sends/availability`, (route) => route.fulfill({ json: { available: true, read_more: "home" } }));
}

const kime = (page: Page) => page.getByRole("region", { name: "Kime" });
const review = (page: Page) => page.getByRole("region", { name: "Gözden geçir" });
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();

async function toReview(page: Page) {
  await page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: /Kasım atölyesi/ }).check();
  await next(page);
  await page.getByLabel("Konu").fill("Atölye salonu değişti");
  await page.getByRole("textbox", { name: "Gövde" }).click();
  await page.keyboard.type("Yarınki atölye B-210'da.");
  await next(page);
  await expect(review(page)).toBeVisible();
}

test("Haber on Kime opens the News send form on the record typed in; the send list has no second way in", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  await newsOn(page);

  await page.goto("/mail-tasks/create");
  await kime(page).getByRole("radio", { name: "Haber", exact: true }).click();
  await expect(kime(page).getByRole("group", { name: "Liste", exact: true })).toHaveCount(0);
  await next(page);
  await expect(page.getByText("Haberin adresini yaz.")).toBeVisible();
  await page.getByLabel("Haberin adresi").fill("bahar-kayitlari");
  await next(page);
  await expect(page).toHaveURL("/mail-tasks/create?source=news&slug=bahar-kayitlari");

  // The News send's own address without a record opens Kime on Haber.
  await page.goto("/mail-tasks/create?source=news");
  await expect(kime(page).getByRole("radio", { name: "Haber", exact: true })).toBeChecked();
  await expect(page.getByLabel("Haberin adresi")).toBeVisible();

  await page.goto("/mail-tasks");
  await expect(page.getByRole("link", { name: "Yeni gönderim" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Haberden gönder" })).toHaveCount(0);
});

test("Haber is not offered while News sends are off", async ({ page, skynotify, signIn }) => {
  seed(skynotify);
  await signIn("sender");
  await page.route(`${E2E_API_URL}/news_sends/availability`, (route) => route.fulfill({ json: { available: false, read_more: "home" } }));
  await page.goto("/mail-tasks/create");
  await expect(kime(page).getByRole("radio", { name: "Kişiler", exact: true })).toBeVisible();
  await expect(kime(page).getByRole("radio", { name: "Haber", exact: true })).toHaveCount(0);

  // The News send's own address says they are off.
  await page.goto("/mail-tasks/create?source=news");
  await expect(page.getByText("Haberden gönderim kapalı")).toBeVisible();
});

test("Haber is not offered to who cannot prepare a News send", async ({ page, skynotify, signIn }) => {
  seed(skynotify);
  await signIn("personSender");
  await newsOn(page);
  await page.goto("/mail-tasks/create");
  await expect(kime(page).getByRole("radio", { name: "Kişiler", exact: true })).toBeVisible();
  await expect(kime(page).getByRole("radio", { name: "Haber", exact: true })).toHaveCount(0);

  // The News send's own address says why not.
  await page.goto("/mail-tasks/create?source=news");
  await expect(page.getByText("Haberden gönderim için yetkin yok")).toBeVisible();
});

test("Gözden geçir says how many the send would not reach and why; a count that fails says nothing", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { free, list } = seed(skynotify);
  const asked: unknown[] = [];
  await page.route(`${E2E_API_URL}/mail_tasks/skip-count`, (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      json: { recipients: 3, not_sent: 3, classes: { suppressed: 1, preference: 2, reserved: 0, render: 0 }, no_consent: 1, unknown: [], group_skipped: { disabled: 1, no_email: 0, unverified: 2 } },
    });
  });

  await page.goto("/mail-tasks/create");
  await toReview(page);
  await expect(review(page)).toContainText(/Gitmeyecek\s*3 kişi \(1 engellenen adres, 1 almak istemiyor, 1 rıza yok\)/);
  await expect(review(page)).toContainText("3 üye atlanacak: 1 hesabı kapalı, 2 e-postası doğrulanmamış");
  expect(asked).toHaveLength(1);
  expect(asked[0]).toMatchObject({ template_id: free.id, mail_list_id: list, body_variables: { Subject: "Atölye salonu değişti" } });
  expect(asked[0]).not.toHaveProperty("tracking");
  expect(skynotify.sendRequests()).toEqual([]);

  // An older backend without the route: the line is left out.
  await page.unroute(`${E2E_API_URL}/mail_tasks/skip-count`);
  await page.route(`${E2E_API_URL}/mail_tasks/skip-count`, (route) => route.fulfill({ status: 404, json: { code: "server.not_found", message: "x" } }));
  await page.goto("/mail-tasks/create");
  await toReview(page);
  await expect(review(page)).toContainText("Kasım atölyesi katılımcıları");
  await expect(review(page)).not.toContainText("Gitmeyecek");
  await expect(review(page)).not.toContainText("atlanacak");
});
