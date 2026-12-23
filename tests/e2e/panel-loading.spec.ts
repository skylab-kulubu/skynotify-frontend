/**
 * A part of the module that did not come (playwright.panel.config.ts): it is said where the part would
 * stand, and asked for again there. On the site Next.js loads the parts.
 */
import { expect, sourceIn, test } from "./fixtures";

test("an editor the network lost comes with Tekrar dene, and what was written beside it stays", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const html = "<p>Merhaba</p>";
  skynotify.addTemplate({ name: "Eylül bülteni", subject: "Eylül", mainMode: "html", html, htmlContent: html, plainText: "Merhaba" });
  await page.goto("/templates");
  const template = page.getByRole("link", { name: "Eylül bülteni" });
  await expect(template).toBeVisible();

  // Every page came with the first; only an editor is loaded when it is drawn
  const parts = /\/_mf\/notify\/[^/]+\/js\//;
  await page.route(parts, (route) => route.abort());
  await template.click();
  await expect(page.getByText("Bu bölüm yüklenemedi")).toBeVisible();
  await page.getByLabel("Konu").fill("Ekim");
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByText("Bu bölüm yüklenemedi")).toBeVisible();

  await page.unroute(parts);
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  expect(await sourceIn(page, "html")).toBe(html);
  await expect(page.getByLabel("Konu")).toHaveValue("Ekim");
});
