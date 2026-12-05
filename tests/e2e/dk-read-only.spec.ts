/**
 * DK reads everything in Notify and writes nothing (e-skylab ADR-0077; Yusuf
 * 2026-12-05). Keycloak gives DK skynotify:mails:read and none of the
 * templates', the lists' or the suppression list's own roles, and
 * skynotify-backend lets mails:read read all three: Yönetim opens to DK for
 * reading, and no page offers a write.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";

const html = "<!DOCTYPE html><html><body><p>Hoş geldin.</p></body></html>";
const menu = (page: Page) => page.getByRole("complementary", { name: "Gezinme" });

async function mockSuppressions(page: Page) {
  await page.route(`${E2E_API_URL}/suppressions**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown, total?: number) =>
      route.fulfill({ status: 200, contentType: "application/json", headers: total === undefined ? {} : { "X-Total-Count": String(total) }, body: JSON.stringify(body) });
    if (path.endsWith("/bounces")) return json({ days: 30, sent: 120, hard: 1, soft: 0, delay: 0, hard_rate: 1 / 120, reader: [] });
    if (path.endsWith("/soft-bounces")) return json([], 0);
    if (path.endsWith("/reactivations")) return json([], 0);
    return json(
      [{ id: "s1", address: "kayip@ornek.com", reason: "bounce", stream: "all", source: "dsn", reason_code: "5.1.10", count: 1, first_seen: "2026-12-01T10:00:00Z", last_seen: "2026-12-01T10:00:00Z" }],
      1,
    );
  });
}

test("DK reads the templates, the lists and the blocked addresses, and is offered no write", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const { id } = skynotify.addTemplate({ name: "Hoş geldin", subject: "Hoş geldin", mainMode: "html", html, htmlContent: html, plainText: "x" });
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  await mockSuppressions(page);

  await page.goto("/templates");
  for (const name of ["Şablonlar", "Listeler", "Engellenen adresler"]) {
    await expect(menu(page).getByRole("link", { name })).toBeVisible();
  }
  await expect(menu(page).getByRole("link", { name: "Yeni gönderim" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Yeni şablon" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /arşivle/i })).toHaveCount(0);

  // The read-only page, not the editor.
  await page.getByRole("link", { name: "Hoş geldin" }).click();
  await expect(page).toHaveURL(`/templates/show/${id}`);
  await expect(page.getByRole("button", { name: "Taslağı kaydet" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Yayımla" })).toHaveCount(0);

  await page.goto("/mailing-lists");
  await expect(page.getByRole("link", { name: "Yeni liste" })).toHaveCount(0);
  await page.getByRole("link", { name: "GECEKODU katılımcıları" }).click();
  await expect(page).toHaveURL(`/mailing-lists/show/${listId}`);
  await expect(page.getByText("ali@ornek.com")).toBeVisible();
  for (const name of ["Yeni gönderim", "Düzenle", "Arşivle", "Alıcı ekle"]) {
    await expect(page.getByRole("main").getByRole("button", { name }).or(page.getByRole("main").getByRole("link", { name }))).toHaveCount(0);
  }

  await page.goto("/suppressions");
  await expect(page.getByText("kayip@ornek.com")).toBeVisible();
  await expect(page.getByText(/Son 30 gün: 120 gönderildi/)).toBeVisible();
  await expect(page.getByRole("button", { name: "kayip@ornek.com engelini kaldır" })).toHaveCount(0);
  const views = page.getByRole("group", { name: "Görünüm" });
  await expect(views.getByRole("button", { name: "Tekrarlayan yumuşak ret" })).toBeVisible();
  await expect(views.getByRole("button", { name: "Geri alınanlar" })).toBeVisible();

  // Nothing above wrote: every request DK's pages made was a read.
  expect(skynotify.requests.filter((request) => request.method !== "GET")).toEqual([]);
});
