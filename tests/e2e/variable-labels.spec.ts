/**
 * A template variable is shown by its label — the template's, else the
 * repo's list, else words made from its name — and a writer names one in
 * the editor; removing their name brings the earlier one back.
 */
import { expect, preview, test } from "./fixtures";

test("a writer names a variable in the editor, and the preview and sample fields use the name", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const html = "<!DOCTYPE html><html><body><p>{{.EventName}} için yerin ayrıldı.</p><p>{{.Seat}}</p></body></html>";
  const { id } = skynotify.addTemplate({
    name: "Etkinlik kaydı",
    subject: "{{.EventName}} kaydın",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "Yerin ayrıldı",
    labels: [{ name: "EventName", label: "Atölyenin adı", description: null, source: "seed" }],
  });

  await page.goto(`/templates/edit/${id}`);
  const body = preview(page, "Posta önizlemesi");
  await expect(body).toContainText("«Seat»");

  await page.getByRole("tab", { name: /^Değişkenler/ }).click();
  const panel = page.getByRole("region", { name: "Değişken adları" });
  await expect(panel.getByRole("listitem").filter({ hasText: "EventName" })).toContainText("Atölyenin adı");
  await expect(panel.getByRole("listitem").filter({ hasText: "EventName" })).toContainText("Depodan");

  await panel.getByRole("button", { name: "Adı değiştir: Seat" }).click();
  await panel.getByLabel("Ad", { exact: true }).fill("Koltuk");
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(body).toContainText("«Koltuk»");
  await expect(panel.getByRole("listitem").filter({ hasText: "Seat" })).toContainText("Koltuk");

  await page.getByRole("tab", { name: "İçerik" }).click();
  await page.getByText(/Örnek değerler/).click();
  await expect(page.getByRole("textbox", { name: "Atölyenin adı EventName" })).toBeVisible();
  await page.getByRole("textbox", { name: "Koltuk Seat" }).fill("B-12");
  await expect(body).toContainText("B-12");

  await page.getByRole("tab", { name: /^Değişkenler/ }).click();
  await panel.getByRole("button", { name: "Sıfırla: Seat" }).click();
  await expect(panel.getByRole("listitem").filter({ hasText: "Seat" })).toContainText("adsız");
  await page.getByRole("tab", { name: "İçerik" }).click();
  await expect(page.getByRole("textbox", { name: "Koltuk Seat" })).toHaveCount(0);
});
