/**
 * Tekrarlayan yumuşak ret (ADR 0073 decision 5, skynotify-backend GET
 * /suppressions/soft-bounces): the addresses whose mail came back softly 3 or
 * more times in 30 days are not blocked, so Engellenen adresler marks them in
 * a view of their own, for the role that removes a bounce and for one who
 * reads the sends. The mock answers the suppression routes as the backend
 * does.
 */
import { expect, test } from "./fixtures";

const SOFT = [
  { address: "dolu.kutu@ornek.com", count: 4, last_bounced_at: "2026-12-04T09:30:00Z", last_code: "5.2.2" },
  { address: "kural@ornek.com", count: 3, last_bounced_at: "2026-12-01T12:00:00Z", last_code: "5.7.1" },
];

test("the role that removes a bounce sees the addresses with repeated soft bounces", async ({ page, skynotify, signIn }) => {
  await signIn("bounceKeeper");
  skynotify.setSuppressions({ softBounces: SOFT });
  await page.goto("/suppressions");

  await page.getByRole("group", { name: "Görünüm" }).getByRole("button", { name: "Tekrarlayan yumuşak ret" }).click();
  await expect(page.getByText("Son 30 günde 3 ya da daha çok postası yumuşak retle")).toBeVisible();
  const table = page.getByRole("table", { name: "Tekrarlayan yumuşak ret" });
  await expect(table.getByText("dolu.kutu@ornek.com")).toBeVisible();
  await expect(table.getByText("Posta kutusu dolu · 5.2.2")).toBeVisible();
  await expect(table.getByText("Alıcının sunucusu reddetti · 5.7.1")).toBeVisible();
  await expect(page.getByText("2 adres")).toBeVisible();
  // Not blocked: nothing to remove; and this role reads no send, so no Kişi geçmişi either.
  await expect(table.getByRole("button", { name: /için işlemler/ })).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Adreste ara" }).fill("kural");
  await page.getByRole("searchbox", { name: "Adreste ara" }).press("Enter");
  await expect(table.getByText("dolu.kutu@ornek.com")).toHaveCount(0);
  await expect(table.getByText("kural@ornek.com")).toBeVisible();
  const asked = skynotify.requests.filter((request) => request.path === "/suppressions/soft-bounces");
  expect(asked.length).toBeGreaterThan(0);
});
