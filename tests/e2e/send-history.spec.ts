/**
 * A send's Geçmiş tab against the mock of skynotify-backend's
 * GET /mail_tasks/{id}/events (B3): what happened, oldest first, who did it
 * and the numbers; an erased account as Silinmiş kullanıcı; no history, and a
 * refusal; the tab fits a phone's row. The tab lives in the address
 * (`?tab=gecmis`). Every person here is made up.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

const AYSE = { kind: "person", sub: "7d1c0000-0000-4000-8000-000000000001", name: "Ayşe Yılmaz", deleted: false };
const ERASED = { kind: "person", sub: "00000000-0000-4000-8000-000000000000", name: "Silinmiş kullanıcı", deleted: true };

function listSend(skynotify: MockSkyNotify): string {
  const { id: templateId } = skynotify.addTemplate({ name: "Kasım bülteni", subject: "SKY LAB Kasım bülteni", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const listId = skynotify.addList({
    name: "GECEKODU üyeleri",
    recipients: [
      { full_name: "Deneme Bir", email: "deneme.bir@example.test" },
      { full_name: "Deneme İki", email: "deneme.iki@example.test" },
    ],
  });
  return skynotify.addSend({ templateId, listId });
}

const history = (page: Page) => page.getByRole("region", { name: "Geçmiş" });
const tab = (page: Page) => page.getByRole("navigation", { name: "Gönderim bölümleri" }).getByRole("link", { name: "Geçmiş" });

test("Geçmiş tells what happened, oldest first: who, when, why and the numbers", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const id = listSend(skynotify);
  skynotify.setEvents(id, [
    { kind: "approval_submitted", at: "2026-11-25T09:00:00Z", actor: ERASED, approval_id: "a1000000-0000-4000-8000-000000000001", note: "Cuma çıkmalı" },
    { kind: "approval_approved", at: "2026-11-25T09:40:00Z", actor: AYSE, approval_id: "a1000000-0000-4000-8000-000000000001" },
    { kind: "created", at: "2026-11-25T09:40:00Z", actor: AYSE },
    { kind: "queued", at: "2026-11-25T09:40:01Z", actor: null, counts: { recipients: 1532 } },
    { kind: "paused", at: "2026-11-25T09:50:00Z", actor: null, reason: "failure_rate" },
    { kind: "resumed", at: "2026-11-25T10:05:00Z", actor: AYSE },
    { kind: "retried", at: "2026-11-25T10:05:00Z", until: "2026-11-25T10:50:00Z", actor: null, counts: { retries: 3 } },
    { kind: "finished", at: "2026-11-25T11:00:00Z", actor: null, counts: { sent: 1500, failed: 12, skipped: 20, retries: 3 } },
    { kind: "bounced", at: "2026-11-26T08:00:00Z", actor: null, counts: { bounced: 2 } },
  ]);

  await page.goto(`/mail-tasks/show/${id}`);
  await tab(page).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${id}?tab=gecmis`);

  const items = history(page).getByRole("listitem");
  await expect(items).toHaveCount(9);
  await expect(items.nth(0)).toContainText("Silinmiş kullanıcı onaya sundu");
  await expect(items.nth(0)).toContainText("Not: “Cuma çıkmalı”");
  await expect(items.nth(0).getByRole("link", { name: "Onay isteği" })).toHaveAttribute("href", "/mail-approvals/show/a1000000-0000-4000-8000-000000000001");
  await expect(items.nth(1)).toContainText("Ayşe Yılmaz onayladı; gönderildi");
  await expect(items.nth(2)).toContainText("Ayşe Yılmaz oluşturdu");
  await expect(items.nth(2)).toContainText("25 Kas 2026 12:40");
  await expect(items.nth(3)).toContainText("Sıraya alındı");
  await expect(items.nth(3)).toContainText("1.532 alıcı");
  await expect(items.nth(4)).toContainText("Hatalar çoğaldı, kendiliğinden duraklatıldı");
  await expect(items.nth(5)).toContainText("Ayşe Yılmaz sürdürdü");
  await expect(items.nth(6)).toContainText("25 Kas 2026 13:05 – 13:50");
  await expect(items.nth(6)).toContainText("3 deneme");
  await expect(items.nth(7)).toContainText("1.500 gönderildi · 12 başarısız · 20 atlandı · 3 alıcı yeniden denendi");
  await expect(items.nth(8)).toContainText("2 alıcı: adres yok");

  // The address opens the tab directly, and the back button returns to the recipients.
  await page.goBack();
  await expect(page).toHaveURL(`/mail-tasks/show/${id}`);
  await expect(page.getByRole("table", { name: "Alıcılar" })).toBeVisible();
});

test("a send with no history says so", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const id = listSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}?tab=gecmis`);
  await expect(history(page).getByText("Kayıt yok")).toBeVisible();
});

test("a refusal says the history is not theirs to see, and offers no retry", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const id = listSend(skynotify);
  skynotify.setEvents(id, { status: 403, body: { code: "server.forbidden" } });
  await page.goto(`/mail-tasks/show/${id}?tab=gecmis`);
  await expect(history(page).getByText("Geçmişi görme yetkin yok")).toBeVisible();
  await expect(history(page).getByRole("button", { name: "Tekrar dene" })).toHaveCount(0);
});

test("on a phone a tracked send's four tabs fit the row, Geçmiş included", async ({ page, skynotify, signIn }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn("watcher");
  const id = listSend(skynotify);
  skynotify.trackSend(id, { summary: { retained: false, report: null }, recipients: [] });
  await page.goto(`/mail-tasks/show/${id}`);
  const tabs = page.getByRole("navigation", { name: "Gönderim bölümleri" });
  await expect(tabs.getByRole("link")).toHaveText([/Alıcılar/, "Takip", "İçerik", "Geçmiş"]);
  await expect(tab(page)).toBeInViewport({ ratio: 1 });
});
