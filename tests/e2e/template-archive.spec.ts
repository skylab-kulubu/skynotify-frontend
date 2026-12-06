/**
 * Archiving a template from its own page (ADR-0042), not only from its row in
 * the list: the editor offers Arşivle, asks, archives, and the list says so
 * with Geri al. A System template is sent by a service by its key and offers
 * no Arşivle (ADR-0045).
 */
import { expect, test } from "./fixtures";

const html = "<!DOCTYPE html><html><body><p>Etkinlik iptal edildi.</p></body></html>";

test("a writer archives a template from its editor and can bring it back", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const { id } = skynotify.addTemplate({
    name: "Etkinlik iptali",
    key: "event.cancelled",
    subject: "Etkinlik iptal edildi",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "Etkinlik iptal edildi.",
  });

  await page.goto(`/templates/edit/${id}`);
  await expect(page.getByRole("heading", { name: "Etkinlik iptali" })).toBeVisible();
  await page.getByRole("button", { name: "Şablonun öteki işlemleri" }).click();
  await page.getByRole("menuitem", { name: "Arşivle" }).click();

  const dialog = page.getByRole("dialog", { name: "Şablonu arşivle" });
  await expect(dialog).toContainText("“Etkinlik iptali” arşivlenecek");
  await dialog.getByRole("button", { name: "Arşivle", exact: true }).click();

  await expect(page).toHaveURL(/\/templates$/);
  const notice = page.getByRole("status").filter({ hasText: "“Etkinlik iptali” arşivlendi." });
  await expect(notice).toBeVisible();
  expect(skynotify.row(id).archived_at).not.toBeNull();

  await notice.getByRole("button", { name: "Geri al" }).click();
  await expect(page.getByRole("status").filter({ hasText: "“Etkinlik iptali” geri alındı" })).toBeVisible();
  expect(skynotify.row(id).archived_at).toBeNull();
});

test("a System template's editor offers no Arşivle", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const { id } = skynotify.addTemplate({
    name: "Doğrulama kodu",
    key: "account.verification_code",
    system: true,
    subject: "Kodun",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "Kod",
  });

  await page.goto(`/templates/edit/${id}`);
  await expect(page.getByRole("heading", { name: "Doğrulama kodu" })).toBeVisible();
  await expect(page.getByText("Sistem", { exact: true })).toBeVisible();
  // Nothing else to offer on a published version: no ⋯ at all.
  await expect(page.getByRole("button", { name: "Şablonun öteki işlemleri" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Arşivle" })).toHaveCount(0);
});
