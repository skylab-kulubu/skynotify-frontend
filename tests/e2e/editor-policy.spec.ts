/**
 * The page that loads the most, under the page's Content-Security-Policy: the
 * site's own, and in the admin panel the panel's. Monaco with its workers, its
 * icons and its <style> elements, and a mail preview with the mail's own
 * <style> block and an image.
 */
import type { Page } from "@playwright/test";
import { expect, preview, test, writeSource } from "./fixtures";

/** What the browser says when the policy blocks something. */
function violations(page: Page): string[] {
  const seen: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) seen.push(message.text());
  });
  return seen;
}

test("the template editor, Monaco and the mail preview run under the page's policy", async ({ page, skynotify, signIn }) => {
  const blocked = violations(page);
  await signIn("writer");
  const html = `<!DOCTYPE html><html><head><style>.boyali { color: rgb(255, 0, 0); }</style></head><body><p class="boyali">stilli metin</p><img alt="logo" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></body></html>`;
  const { id } = skynotify.addTemplate({
    name: "Stilli gövde",
    subject: "Merhaba",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "stilli metin",
  });

  await page.goto(`/templates/edit/${id}`);
  await page.waitForFunction(() => "monaco" in window);
  const body = preview(page, "Posta önizlemesi");
  await expect(body).toContainText("stilli metin");
  // The mail's own <style> block applied inside the frame.
  await expect(body.locator(".boyali")).toHaveCSS("color", "rgb(255, 0, 0)");

  expect(blocked).toEqual([]);
});

test("Monaco has its styles, its icons and the worker that reads the code", async ({ page, skynotify, signIn }) => {
  const blocked = violations(page);
  await signIn("writer");
  const { id } = skynotify.addTemplate({
    name: "Kodla yazılan",
    subject: "Merhaba",
    mainMode: "jsx",
    jsx: "export default () => <p>Merhaba</p>;",
    htmlContent: "<p>Merhaba</p>",
    plainText: "Merhaba",
  });
  await page.goto(`/templates/edit/${id}`);
  await expect(preview(page, "Posta önizlemesi")).toContainText("Merhaba");

  // Its stylesheet, and the one it writes itself: the theme's colours.
  const editor = page.locator(".monaco-editor").first();
  await expect(editor.locator(".view-lines").first()).toHaveCSS("white-space", "nowrap");
  await expect(editor.locator(".view-line span span").first()).not.toHaveCSS("color", await page.evaluate(() => getComputedStyle(document.body).color));
  expect(await page.evaluate(() => document.fonts.load("16px codicon").then((faces) => faces.length))).toBe(1);

  // Its menu has a <style> of its own, in a shadow root.
  await editor.locator(".view-line").first().click({ button: "right" });
  const menu = page.locator(".monaco-menu");
  await expect(menu).toBeVisible();
  await expect(menu.locator(".action-item").first()).toHaveCSS("display", "flex");
  await page.keyboard.press("Escape");

  // A tag that is not closed is marked: the TypeScript worker runs.
  await writeSource(page, "jsx", "export default () => <p>Merhaba;");
  await page.waitForFunction(() => {
    const { monaco } = window as unknown as { monaco: { editor: { getModelMarkers(filter: object): unknown[] } } };
    return monaco.editor.getModelMarkers({}).length > 0;
  });
  expect(blocked).toEqual([]);
});
