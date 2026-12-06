/**
 * The send form on a 320 px phone (hub spec skynotify-frontend-rewrite §8.4,
 * §10): the three steps fit the width, the preview waits behind "Önizle" in a
 * drawer from the bottom, and the confirmation fits the screen.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

test.use({ viewport: { width: 320, height: 640 } });

function seed(skynotify: MockSkyNotify) {
  skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: '<!DOCTYPE html><html><body><div class="t-body">{{safeHTML .BodyHtml}}</div><p>Bu e-postayı SKY LAB üyesi olduğun için alıyorsun.</p></body></html>',
    plainText: "{{safeHTML .BodyHtml}}",
  });
  return skynotify.addList({ name: "GECEKODU katılımcıları", recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }] });
}

/** Nothing is wider than the screen: no sideways scrolling. */
async function fitsTheWidth(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

const step = (page: Page) => page.locator('[aria-current="step"]');
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();

test("the three steps fit 320 px, the preview opens in a drawer, and the confirmation fits the screen", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);

  await page.goto("/mail-tasks/create");
  await expect(step(page)).toHaveText(/Kime/);
  await expect(page.getByRole("radio", { name: "Liste", exact: true })).toBeChecked();
  await fitsTheWidth(page);
  await page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: /GECEKODU/ }).check();
  await next(page);

  await expect(step(page)).toHaveText(/İçerik/);
  await fitsTheWidth(page);
  // The preview is not beside the form on a phone: it waits behind Önizle.
  await expect(page.getByRole("heading", { name: "Önizleme" })).toBeHidden();
  await page.getByLabel("Konu").fill("Bahar kayıtları");
  await page.getByRole("button", { name: "Önizle" }).click();
  const drawer = page.getByRole("dialog", { name: "Önizleme" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Bahar kayıtları")).toBeVisible();
  await expect(drawer.frameLocator('iframe[title="Gönderim önizlemesi"]').locator("body")).toContainText("SKY LAB üyesi olduğun için");
  const box = (await drawer.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude('iframe[sandbox=""]').analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await next(page);

  await expect(step(page)).toHaveText(/Gözden geçir/);
  await fitsTheWidth(page);
  await expect(page.getByRole("button", { name: "Önizle" })).toBeVisible();
  // A direct sender's list send (sender: mails:write): Gönder opens the confirmation, which fits the screen.
  const send = page.getByRole("button", { name: "Gönder…", exact: true });
  await expect(send).toBeEnabled();
  await send.click();
  const confirm = page.getByRole("dialog", { name: "Şimdi gönder (onaysız)" });
  await expect(confirm).toBeVisible();
  const dialogBox = (await confirm.boundingBox())!;
  expect(dialogBox.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(320);
  await expect(confirm.getByRole("button", { name: "Gönder", exact: true })).toBeInViewport();
});
