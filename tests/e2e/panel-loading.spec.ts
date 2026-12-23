/**
 * What only the module loads (playwright.panel.config.ts): a part that did not come is said where it
 * would stand, and asked for again there; a mail's preview waits for its mail. On the site Next.js loads
 * the parts, and a preview is in the page.
 */
import { expect, preview, sourceIn, test } from "./fixtures";

test("an editor the network lost comes with Tekrar dene, and what was written beside it stays", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const html = "<p>Merhaba</p>";
  skynotify.addTemplate({ name: "Eylül bülteni", subject: "Eylül", mainMode: "html", html, htmlContent: html, plainText: "Merhaba" });
  const told: string[] = [];
  page.on("console", (message) => {
    if (message.text().startsWith("panel module error")) told.push(message.text());
  });
  await page.goto("/templates");
  const template = page.getByRole("link", { name: "Eylül bülteni" });
  await expect(template).toBeVisible();

  // Every page came with the first; only an editor is loaded when it is drawn
  const parts = /\/_mf\/notify\/[^/]+\/js\//;
  await page.route(parts, (route) => route.abort());
  await template.click();
  const failed = page.getByRole("alert").filter({ hasText: "Bu bölüm yüklenemedi" });
  await expect(failed).toBeVisible();
  // The panel hears of it (module/test/panel/main.tsx writes what it is told to the console)
  await expect.poll(() => told.length).toBe(1);
  await page.getByLabel("Konu").fill("Ekim");
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect.poll(() => told.length).toBe(2);
  // The button went with its card: the keyboard goes on from the new one's
  await expect(failed.getByRole("button", { name: "Tekrar dene" })).toBeFocused();

  await page.unroute(parts);
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  expect(await sourceIn(page, "html")).toBe(html);
  await expect(page.getByLabel("Konu")).toHaveValue("Ekim");
});

test("the preview's page waits for its mail past a message of another's", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const html = "<p>Merhaba</p>";
  const { id } = skynotify.addTemplate({ name: "Eylül bülteni", subject: "Eylül", mainMode: "html", html, htmlContent: html, plainText: "Merhaba" });
  await page.goto(`/templates/edit/${id}`);
  const src = await page.locator('iframe[title="Posta önizlemesi"]').getAttribute("src");
  await page.evaluate((address) => {
    const frame = document.createElement("iframe");
    frame.title = "Ayrı önizleme";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.src = address!;
    frame.onload = () => {
      for (const message of ["başka bir mesaj", { html: "<p>beklenen posta</p>", scheme: "light" }]) frame.contentWindow!.postMessage(message, "*");
    };
    document.body.append(frame);
  }, src);
  await expect(preview(page, "Ayrı önizleme")).toContainText("beklenen posta");
});
