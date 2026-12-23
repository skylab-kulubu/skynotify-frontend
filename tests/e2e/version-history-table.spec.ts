/**
 * The version history as a table (spec §8.11, ticket 13): a row per version
 * with its number, state, author and date; a refused Template seed in one
 * line with the rest under Ayrıntı; axe on the page for a writer and a
 * reader, and no sideways scroll on a phone. The flows themselves (compare,
 * restore, paging) are version-history.spec.ts's.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { OTHER_OPERATOR, TEMPLATE_SEED } from "./fixtures/mock-api";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

const mail = (text: string) => `<!DOCTYPE html><html><body><p>${text}</p></body></html>`;

function announcement(skynotify: MockSkyNotify) {
  const { id } = skynotify.addTemplate({
    name: "Etkinlik duyurusu",
    key: "club.event-announcement",
    subject: "Bu hafta SKY LAB'de",
    mainMode: "html",
    html: mail("İlk metin"),
    htmlContent: mail("İlk metin"),
    plainText: "İlk metin",
    author: TEMPLATE_SEED,
  });
  skynotify.publishAs(id, OTHER_OPERATOR, { subject: "Mehmet'in konusu", html_source: mail("Mehmet"), html_content: mail("Mehmet") });
  skynotify.addDraft(id, OTHER_OPERATOR, { html_source: mail("Taslak 1"), html_content: mail("Taslak 1") });
  skynotify.addDraft(id, OTHER_OPERATOR, { html_source: mail("Taslak 2"), html_content: mail("Taslak 2") });
  skynotify.refuseSeed(id, ["published_by_operator"]);
  return id;
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude('iframe:not([data-render-sandbox])').analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

for (const profile of ["writer", "reader", "dk"] as const) {
  test(`the history reads as a table for a ${profile}, with the refused seed in one line`, async ({ page, skynotify, signIn }) => {
    await signIn(profile);
    const id = announcement(skynotify);
    await page.goto(`/templates/history/${id}`);

    const table = page.getByRole("table", { name: "Sürümler" });
    await expect(table.getByRole("columnheader")).toContainText(["Sürüm", "Durum", "Yazan", "Tarih"]);
    const rows = table.locator('[data-slot="data-list-row"]');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("#4");
    await expect(rows.nth(0)).toContainText("Süren taslak");
    await expect(rows.nth(1)).toContainText("Gönderilen");
    await expect(rows.nth(1)).toContainText("Mehmet'in konusu");
    await expect(page.getByText("4 sürüm")).toBeVisible();

    // One line; why, and what forcing would do, under Ayrıntı.
    const refusal = page.getByRole("region", { name: "Depodaki sürüm uygulanmadı" });
    await expect(refusal.getByText(/sürüm uygulanmadı: bir operatör şablonu değiştirmiş/)).toBeVisible();
    await expect(refusal.getByText(/zorla bayrağıyla/)).toBeHidden();
    await refusal.getByText("Ayrıntı").click();
    await expect(refusal.getByText(/zorla bayrağıyla/)).toBeVisible();

    // The draft's earlier save opens under its row, by the row's own named button.
    const fold = rows.nth(0).getByRole("button", { name: "Aynı taslağın 1 önceki kaydı (#3)" });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("list", { name: "Sürüm #4 öncesi kayıtlar" })).toContainText("#3");

    // Restoring is the writer's; comparing is everyone's.
    await expect(page.getByRole("button", { name: /^Geri getir/ })).toHaveCount(profile === "writer" ? 3 : 0);
    await expect(page.getByRole("button", { name: /karşılaştır: sürüm #/ })).toHaveCount(4);
    await axe(page);
  });
}

test("on a phone the table keeps the version and its actions, without sideways scrolling", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const id = announcement(skynotify);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/templates/history/${id}`);
  await expect(page.getByRole("table", { name: "Sürümler" }).locator('[data-slot="data-list-row"]')).toHaveCount(3);
  await expect(page.getByRole("columnheader", { name: "Yazan" })).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await axe(page);
});
