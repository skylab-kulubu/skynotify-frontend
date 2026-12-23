/**
 * Story 27: a template is previewed with realistic values even when the repo
 * has no file for it, and what the operator types stays for their next visit.
 * One the repo has shows the values its file declares.
 */
import { expect, preview, test } from "./fixtures";

test("a template the repo does not have previews with realistic values, and typed ones survive a reload", async ({
  page,
  skynotify,
  signIn,
}) => {
  await signIn("writer");
  const html = "<!DOCTYPE html><html><body><p>Merhaba {{.FirstName}}, {{.EventName}} için yerin ayrıldı.</p><p>{{.Seat}}</p></body></html>";
  const { id } = skynotify.addTemplate({
    name: "Etkinlik kaydı",
    subject: "{{.EventName}} kaydın",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "Merhaba",
  });

  await page.goto(`/templates/edit/${id}`);
  const body = preview(page, "Posta önizlemesi");
  await expect(body).toContainText("Merhaba Ayşe, GECEKODU 2026 için yerin ayrıldı.");
  await expect(body).toContainText("«Seat»");
  await expect(page.getByText("GECEKODU 2026 kaydın")).toBeVisible();

  await page.getByText(/Örnek değerler/).click();
  await page.getByRole("textbox", { name: "Ad FirstName" }).fill("Zeynep");
  await page.getByRole("textbox", { name: "Seat Seat" }).fill("B-12");
  await expect(body).toContainText("Merhaba Zeynep");
  await expect(body).toContainText("B-12");

  await page.reload();
  await expect(preview(page, "Posta önizlemesi")).toContainText("Merhaba Zeynep");
  await expect(preview(page, "Posta önizlemesi")).toContainText("B-12");
});

test("a template the repo has previews with the values its file declares", async ({ page, skynotify, signIn }) => {
  await signIn("reader");
  const html = "<!DOCTYPE html><html><body><p>Merhaba {{.firstName}}</p></body></html>";
  const { id } = skynotify.addTemplate({
    name: "Keycloak · Parola Sıfırlama",
    key: "keycloak.reset-password",
    system: true,
    subject: "SKY LAB parola sıfırlama isteği",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "Merhaba",
  });
  await page.goto(`/templates/show/${id}`);
  // Not the guess a common variable gets, "Ayşe"
  await expect(preview(page, "Posta önizlemesi")).toContainText("Merhaba Yusuf");
});
