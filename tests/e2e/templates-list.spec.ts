/**
 * The templates list as a table (spec §8.9, ticket 11): a row per template —
 * name with Sistem and the key, subject, how it stands with any drafts, when
 * it changed — whose link opens the editor for a writer and the read-only
 * page for anyone else; the row's ⋯ holds Düzenle, Sürüm geçmişi, Arşivle or
 * Geri al, a reader's only Sürüm geçmişi. axe checks the page here (the
 * shared accessibility file is ticket 16's).
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { OTHER_OPERATOR } from "./fixtures/mock-api";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { VIEWER } from "./fixtures/session";

const html = "<!DOCTYPE html><html><body><p>Merhaba</p></body></html>";
const ME = { kind: "operator" as const, sub: VIEWER.sub, name: VIEWER.name };

function seed(skynotify: MockSkyNotify) {
  const bulletin = skynotify.addTemplate({ name: "Eylül bülteni", subject: "SKY LAB Eylül bülteni", mainMode: "html", html, htmlContent: html, plainText: "x" }).id;
  const code = skynotify.addTemplate({
    name: "Giriş kodu",
    key: "keycloak.login-code",
    system: true,
    subject: "Giriş kodun",
    mainMode: "html",
    html,
    htmlContent: html,
    plainText: "x",
  }).id;
  skynotify.addDraft(bulletin, ME, { subject: "Benim taslağım" });
  skynotify.addDraft(bulletin, OTHER_OPERATOR, { subject: "Mehmet'in taslağı" });
  return { bulletin, code };
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

const rowOf = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });
const menuOf = (page: Page, name: string) => page.getByRole("button", { name: `“${name}” şablonunun işlemleri` });

test("a writer reads the table, opens a template's editor from its row, archives from ⋯ and brings it back", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const { bulletin, code } = seed(skynotify);
  await page.goto("/templates");

  await expect(page.getByRole("table", { name: "Şablonlar" }).getByRole("columnheader")).toContainText(["Şablon", "Konu", "Durum", "Güncellendi"]);
  await expect(rowOf(page, "Giriş kodu")).toContainText("Sistem");
  await expect(rowOf(page, "Giriş kodu")).toContainText("keycloak.login-code");
  await expect(rowOf(page, "Eylül bülteni")).toContainText("Yayında");
  await expect(rowOf(page, "Eylül bülteni")).toContainText("2 taslak · biri senin");
  await expect(page.getByText("2 şablon")).toBeVisible();
  await axe(page);

  // A System template: no Arşivle, and the menu says why.
  await menuOf(page, "Giriş kodu").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Düzenle", "Sürüm geçmişi", "Arşivlenemez: sistem şablonu"]);
  await page.getByRole("menuitem", { name: "Sürüm geçmişi" }).click();
  await expect(page).toHaveURL(`/templates/history/${code}`);
  await page.goBack();

  await menuOf(page, "Eylül bülteni").click();
  await page.getByRole("menuitem", { name: "Arşivle" }).click();
  await page.getByRole("dialog", { name: "Şablonu arşivle" }).getByRole("button", { name: "Arşivle", exact: true }).click();
  const notice = page.getByRole("status").filter({ hasText: "“Eylül bülteni” arşivlendi." });
  await expect(notice).toBeVisible();
  await expect(rowOf(page, "Eylül bülteni")).toHaveCount(0);

  // Under Arşivli its row leads to the read-only page, and ⋯ brings it back.
  await page.getByRole("group", { name: "Gösterilen şablonlar" }).getByRole("button", { name: "Arşivli" }).click();
  await expect(page.getByRole("link", { name: "Eylül bülteni" })).toHaveAttribute("href", `/templates/show/${bulletin}`);
  await menuOf(page, "Eylül bülteni").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Sürüm geçmişi", "Geri al"]);
  await page.getByRole("menuitem", { name: "Geri al" }).click();
  await expect(page.getByRole("status").filter({ hasText: "“Eylül bülteni” geri alındı" })).toBeVisible();
  expect(skynotify.row(bulletin).archived_at).toBeNull();

  await page.getByRole("group", { name: "Gösterilen şablonlar" }).getByRole("button", { name: "Aktif" }).click();
  await page.getByRole("link", { name: "Eylül bülteni" }).click();
  await expect(page).toHaveURL(`/templates/edit/${bulletin}`);
});

for (const profile of ["reader", "yk"] as const) {
  test(`${profile === "yk" ? "YK" : "a reader"}, who writes no template, opens the read-only page and finds only Sürüm geçmişi in ⋯`, async ({
    page,
    skynotify,
    signIn,
  }) => {
    await signIn(profile);
    const { bulletin } = seed(skynotify);
    await page.goto("/templates");
    await expect(page.getByRole("button", { name: "Yeni şablon" })).toHaveCount(0);
    await menuOf(page, "Eylül bülteni").click();
    await expect(page.getByRole("menuitem")).toHaveText(["Sürüm geçmişi"]);
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "Eylül bülteni" }).click();
    await expect(page).toHaveURL(`/templates/show/${bulletin}`);
    expect(skynotify.writes()).toHaveLength(0);
  });
}

test("an empty list offers a writer the first template, and a reader nothing to do", async ({ page, skynotify, signIn, context }) => {
  await signIn("writer");
  await page.goto("/templates");
  const main = page.getByRole("main");
  await expect(main.getByText("Henüz şablon yok.")).toBeVisible();
  await expect(main.getByRole("button", { name: "Yeni şablon" })).toHaveCount(2);

  await context.clearCookies();
  await signIn("reader");
  await page.goto("/templates");
  await expect(main.getByText("Henüz şablon yok.")).toBeVisible();
  await expect(main.getByRole("button", { name: "Yeni şablon" })).toHaveCount(0);
  expect(skynotify.writes()).toHaveLength(0);
});

test("on a phone the table keeps the name and ⋯, without sideways scrolling", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seed(skynotify);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/templates");
  await expect(rowOf(page, "Eylül bülteni")).toContainText("Yayında · 2 taslak");
  await expect(page.getByRole("columnheader", { name: "Konu" })).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await axe(page);
});

// Ticket 01 opens /templates to mails:read (the page gate asks templates:read today); remove fixme when it lands.
test.fixme("DK reads the list, opens the read-only page, and finds only Sürüm geçmişi in ⋯", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const { bulletin } = seed(skynotify);
  await page.goto("/templates");
  await expect(page.getByRole("button", { name: "Yeni şablon" })).toHaveCount(0);
  await menuOf(page, "Eylül bülteni").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Sürüm geçmişi"]);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Eylül bülteni" }).click();
  await expect(page).toHaveURL(`/templates/show/${bulletin}`);
  await expect(page.getByRole("button", { name: "Taslağı kaydet" })).toHaveCount(0);
  expect(skynotify.writes()).toHaveLength(0);
});
