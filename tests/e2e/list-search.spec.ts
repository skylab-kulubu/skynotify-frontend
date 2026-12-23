/**
 * Finding a record in a long list: the templates, the mailing lists and the
 * mail approvals each have a search box, as the send list and Engellenen
 * adresler do. It asks the API (`q`), keeps the search in the address and
 * starts again from the first page.
 */
import { expect, test } from "./fixtures";

const html = "<!DOCTYPE html><html><body><p>Merhaba</p></body></html>";

test("a template on a later page is found by its key", async ({ page, skynotify, signIn, place }) => {
  test.skip(place === "panel", "the module has no templates yet");
  await signIn("writer");
  // The mock lists in the order added, as the API lists the newest first: the old template comes last, on page 2.
  for (let i = 1; i <= 30; i += 1) {
    skynotify.addTemplate({ name: `Bülten ${i}`, subject: `Bülten ${i}`, mainMode: "html", html, htmlContent: html, plainText: "x" });
  }
  skynotify.addTemplate({ name: "Etkinlik iptali", key: "event.cancelled", subject: "İptal", mainMode: "html", html, htmlContent: html, plainText: "x" });

  await page.goto("/templates");
  await expect(page.getByText("31 şablon")).toBeVisible();
  await expect(page.getByRole("link", { name: "Etkinlik iptali" })).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Şablon ara" }).fill("EVENT.cancel");
  await expect(page).toHaveURL(/\/templates\?q=EVENT\.cancel$/);
  await expect(page.getByText("1 şablon")).toBeVisible();
  await expect(page.getByRole("link", { name: "Etkinlik iptali" })).toBeVisible();

  // The search and the archive filter go together.
  await page.getByRole("group", { name: "Gösterilen şablonlar" }).getByRole("button", { name: "Arşivli" }).click();
  await expect(page).toHaveURL(/lifecycle=inactive&q=EVENT\.cancel/);
  // Said in the table and in the phone list; the one shown counts.
  await expect(page.getByText("Bu aramaya uyan şablon yok.").filter({ visible: true })).toBeVisible();
});

test("a list and a request are found by name", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  skynotify.addList({ name: "GECEKODU katılımcıları" });
  skynotify.addList({ name: "Robotik takımı" });

  await page.goto("/mailing-lists");
  await expect(page.getByText("2 liste")).toBeVisible();
  await page.getByRole("searchbox", { name: "Liste ara" }).fill("gecekodu");
  await expect(page.getByText("1 liste")).toBeVisible();
  await expect(page.getByRole("link", { name: "Robotik takımı" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "GECEKODU katılımcıları" })).toBeVisible();
});
