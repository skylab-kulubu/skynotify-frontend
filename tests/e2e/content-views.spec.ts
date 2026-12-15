/**
 * "İçeriği açanlar" in a send's right column, folded until opened (hub ticket
 * skymail-frontend-rewrite 32; rewrite ticket 04) against
 * the mock of skynotify-backend's GET /mail_tasks/{id}/content-views (#135):
 * DK (skynotify:audit:read) sees who opened a sensitive send's content, newest
 * first, with the recipient whose mail was opened, and the section stands
 * before anyone opened it; SkyNotify's administrator, who opens the content
 * without the audit role, sees no section and the page never asks. Every
 * person here is made up.
 */
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

function sensitiveSend(skynotify: MockSkyNotify, opened = true) {
  const { id: templateId } = skynotify.addTemplate({
    name: "Etkinlik giriş kodu",
    subject: "Giriş kodun",
    mainMode: "html",
    html: "<p>Kodun: {{.Code}}</p>",
    htmlContent: "<p>Kodun: {{.Code}}</p>",
    plainText: "Kodun: {{.Code}}",
    contentSensitive: true,
  });
  const listId = skynotify.addList({
    name: "Atölye katılımcıları",
    recipients: [
      { full_name: "Deneme Bir", email: "deneme.bir@example.test" },
      { full_name: "Deneme İki", email: "deneme.iki@example.test" },
      { full_name: "", email: "adsiz@example.test" },
    ],
  });
  const id = skynotify.addSend({ templateId, listId });
  if (!opened) return id;
  skynotify.recordContentViews(id, [
    { id: "v3", queue_item_id: `${id}-1`, actor: { sub: "s-ayse", name: "Ayşe Denetçi" }, masked_by: "none", masked_variables: [], created_at: "2026-11-22T10:42:00Z" },
    { id: "v2", queue_item_id: `${id}-2`, actor: { sub: "s-mert", name: "Mert Yönetici" }, masked_by: "none", masked_variables: [], created_at: "2026-11-22T09:15:00Z" },
    { id: "v1", queue_item_id: `${id}-0`, actor: { sub: "00000000-0000-4000-8000-000000000000", name: "Silinmiş kullanıcı" }, masked_by: "patterns", masked_variables: [], created_at: "2026-11-21T16:05:00Z" },
  ]);
  return id;
}

test("DK sees who opened a sensitive send's content, newest first, with the recipient of each mail", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const id = sensitiveSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}?tab=icerik`);

  const section = page.getByRole("region", { name: "İçeriği açanlar" });
  const toggle = section.getByRole("button", { name: "İçeriği açanlar" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(section.getByRole("columnheader")).toHaveText(["Kim", "Ne zaman", "Alıcı"]);
  const rows = section.getByRole("row");
  await expect(rows).toHaveCount(1 + 3);
  await expect(rows.nth(1)).toContainText("Ayşe Denetçi");
  await expect(rows.nth(1)).toContainText("Deneme İki");
  await expect(rows.nth(2)).toContainText("Mert Yönetici");
  // A recipient without a name reads by address, as in the recipients table.
  await expect(rows.nth(2)).toContainText("adsiz@example.test");
  await expect(rows.nth(3)).toContainText("Silinmiş kullanıcı");
  await expect(rows.nth(3)).toContainText("Deneme Bir");
});

test("SkyNotify's administrator, without the audit role, gets no section and the page never asks", async ({ page, skynotify, signIn }) => {
  await signIn("admin");
  const id = sensitiveSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(page.getByRole("region", { name: "Alıcılar" })).toBeVisible();
  await page.goto(`/mail-tasks/show/${id}?tab=icerik`);
  await expect(page.getByRole("region", { name: "Ayrıntılar" })).toBeVisible();
  await expect(page.getByRole("region", { name: "İçeriği açanlar" })).toHaveCount(0);
  expect(skynotify.contentViewRequests()).toHaveLength(0);
});

test("DK sees the section on a sensitive send before anyone opened it", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const id = sensitiveSend(skynotify, false);
  await page.goto(`/mail-tasks/show/${id}?tab=icerik`);

  const section = page.getByRole("region", { name: "İçeriği açanlar" });
  await section.getByRole("button", { name: "İçeriği açanlar" }).click();
  await expect(section.getByText("Henüz kimse açmadı.")).toBeVisible();
});
