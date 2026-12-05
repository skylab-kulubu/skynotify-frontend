/**
 * Tekrarlayan yumuşak ret (ADR 0073 decision 5, skynotify-backend GET
 * /suppressions/soft-bounces): the addresses whose mail came back softly 3 or
 * more times in 30 days are not blocked, so Engellenen adresler marks them in
 * a view of their own, for the role that removes a bounce.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";

const SOFT = [
  { address: "dolu.kutu@ornek.com", count: 4, last_bounced_at: "2026-12-04T09:30:00Z", last_code: "5.2.2" },
  { address: "kural@ornek.com", count: 3, last_bounced_at: "2026-12-01T12:00:00Z", last_code: "5.7.1" },
];

async function mockSuppressions(page: Page, asked: string[]) {
  await page.route(`${E2E_API_URL}/suppressions**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/suppressions/bounces")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ days: 30, sent: 0, hard: 0, soft: 0, delay: 0, hard_rate: 0, reader: [] }) });
    }
    if (url.pathname.endsWith("/suppressions/soft-bounces")) {
      asked.push(url.search);
      const q = url.searchParams.get("q") ?? "";
      const rows = SOFT.filter((row) => row.address.includes(q));
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "X-Total-Count": String(rows.length) }, body: JSON.stringify(rows) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "X-Total-Count": "0" }, body: "[]" });
  });
}

test("the role that removes a bounce sees the addresses with repeated soft bounces", async ({ page, signIn }) => {
  const asked: string[] = [];
  await signIn("bounceKeeper");
  await mockSuppressions(page, asked);
  await page.goto("/suppressions");

  await page.getByRole("group", { name: "Görünüm" }).getByRole("button", { name: "Tekrarlayan yumuşak ret" }).click();
  await expect(page.getByText("Son 30 günde 3 ya da daha çok postası yumuşak retle")).toBeVisible();
  const table = page.getByRole("table", { name: "Tekrarlayan yumuşak ret" });
  await expect(table.getByText("dolu.kutu@ornek.com")).toBeVisible();
  await expect(table.getByText("Posta kutusu dolu · 5.2.2")).toBeVisible();
  await expect(table.getByText("Alıcının sunucusu reddetti · 5.7.1")).toBeVisible();
  await expect(page.getByText("2 adres")).toBeVisible();
  // Not blocked: nothing to remove.
  await expect(table.getByRole("button", { name: /engelini kaldır/ })).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Adreste ara" }).fill("kural");
  await page.getByRole("searchbox", { name: "Adreste ara" }).press("Enter");
  await expect(table.getByText("dolu.kutu@ornek.com")).toHaveCount(0);
  await expect(table.getByText("kural@ornek.com")).toBeVisible();
  expect(asked.at(-1)).toContain("q=kural");
});
