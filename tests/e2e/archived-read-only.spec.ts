/**
 * An archived template or list is read as it was, without restoring it first
 * (the API's lifecycle=all): from the Arşivli filter its name opens a
 * read-only page that says it is archived, offers nothing that sends or
 * changes it, and lets a writer bring it back.
 */
import { expect, preview, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

const html = "<!DOCTYPE html><html><body><p>Etkinlik iptal edildi.</p></body></html>";

function cancelled(skynotify: MockSkyNotify) {
  const { id } = skynotify.addTemplate({
    name: "Etkinlik iptali",
    key: "event.cancelled",
    subject: "Etkinlik iptal edildi",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "Etkinlik iptal edildi.",
  });
  skynotify.archiveTemplate(id);
  return id;
}

test("a reader reads an archived template as it was", async ({ page, skynotify, signIn }) => {
  await signIn("reader");
  const id = cancelled(skynotify);

  await page.goto("/templates?lifecycle=inactive");
  await page.getByRole("link", { name: "Etkinlik iptali" }).click();
  await expect(page).toHaveURL(`/templates/show/${id}`);
  await expect(page.getByText(/^Bu şablon arşivlendi · /)).toBeVisible();
  await expect(preview(page, "Posta önizlemesi")).toContainText("Etkinlik iptal edildi.");
  await expect(page.getByRole("button", { name: "Geri al" })).toHaveCount(0);
});

test("a writer reads an archived template without the editor, and restores it from there", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const id = cancelled(skynotify);

  await page.goto("/templates?lifecycle=inactive");
  await page.getByRole("link", { name: "Etkinlik iptali" }).click();
  await expect(page).toHaveURL(`/templates/show/${id}`);
  await expect(page.getByText(/^Bu şablon arşivlendi · /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Taslağı kaydet" })).toHaveCount(0);

  await page.getByRole("button", { name: "Geri al" }).click();
  await expect(page).toHaveURL(`/templates/edit/${id}`);
  await expect(page.getByRole("status").filter({ hasText: "“Etkinlik iptali” geri alındı" })).toBeVisible();
  expect(skynotify.row(id).archived_at).toBeNull();
});

test("an archived list shows its recipients and offers nothing that sends or changes it", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const listId = skynotify.addList({ name: "Eski GECEKODU", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  skynotify.archiveList(listId);

  await page.goto("/mailing-lists?lifecycle=inactive");
  await page.getByRole("link", { name: "Eski GECEKODU" }).click();
  await expect(page).toHaveURL(`/mailing-lists/show/${listId}`);
  await expect(page.getByText(/^Bu liste arşivlendi/)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "ali@ornek.com" })).toBeVisible();
  // On the page itself: the menu keeps its own Yeni gönderim.
  const main = page.getByRole("main");
  for (const name of ["Bu listeye gönder", "Yeni gönderim", "Adı değiştir", "Listenin öteki işlemleri", "Arşivle", "Alıcı ekle", "Geri al"]) {
    await expect(main.getByRole("button", { name }).or(main.getByRole("link", { name }))).toHaveCount(0);
  }
});
