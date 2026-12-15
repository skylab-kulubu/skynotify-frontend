/**
 * The club's app launcher at the top left and the person's photo at the top
 * right (hub notes/urun-gecisi-ve-profil-fotografi-2026-12-06.md; ticket 01),
 * from core's GET /v1/users/me/shell, which the panel's server asks with the
 * session's token (fake-core.mjs answers it here). Whenever core does not
 * answer, the shell is as before: the configured consoles and initials.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_PICTURE_ORIGIN } from "./fixtures/env";

/** A 1×1 PNG: the photo the fake core points to. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const menu = (page: Page) => page.getByRole("complementary", { name: "Gezinme" });
const launcher = (page: Page) => menu(page).getByRole("button", { name: "Kulüp konsolları" });

async function servePhotos(page: Page) {
  const asked: string[] = [];
  await page.route(`${E2E_PICTURE_ORIGIN}/**`, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "image/png", body: PNG });
  });
  return asked;
}

test("the brand opens the apps core lists for the person, Notify ticked; the account button shows their photo", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const asked = await servePhotos(page);
  await page.goto("/");

  await launcher(page).click();
  const apps = page.getByRole("menu", { name: "Kulüp konsolları" });
  await expect(apps).toBeVisible();
  for (const name of ["Yönetim", "Forms", "Mail", "Hesap merkezi"]) {
    await expect(apps.getByRole("menuitem", { name: new RegExp(name) })).toBeVisible();
  }
  await expect(apps.getByRole("menuitem", { name: /Mail/ })).toHaveAttribute("href", "https://mail.yildizskylab.com");
  // Notify is the current one: ticked, not a link away.
  await expect(apps.getByRole("menuitem", { name: /Notify/ })).not.toHaveAttribute("href", /./);
  await page.keyboard.press("Escape");

  const account = page.getByRole("button", { name: /^Hesap: / });
  await expect(account.locator("img")).toHaveAttribute("src", `${E2E_PICTURE_ORIGIN}/images/operator/card.png`);
  expect(asked.length).toBeGreaterThan(0);
});

// MEMBER's token: core answers 401 (the skynotify client's token without core's audience); APPROVER's: 503.
for (const profile of ["member", "approver"] as const) {
  test(`without core's answer (${profile}) the brand lists the configured consoles and the account button shows initials`, async ({ page, skynotify, signIn }) => {
    void skynotify;
    await signIn(profile);
    await servePhotos(page);
    await page.goto("/mail-approvals");

    await launcher(page).click();
    const apps = page.getByRole("menu", { name: "Kulüp konsolları" });
    await expect(apps.getByRole("menuitem")).toHaveCount(3);
    for (const name of ["Yönetim", "Forms", "Notify"]) await expect(apps.getByRole("menuitem", { name: new RegExp(name) })).toBeVisible();
    await expect(apps.getByRole("menuitem", { name: /Mail/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    const account = page.getByRole("button", { name: /^Hesap: / });
    await expect(account).toBeVisible();
    await expect(account.locator("img")).toHaveCount(0);
  });
}

test("Erişimin yok lists the other apps the person may open, from core", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("teamSeat");
  await page.goto("/");

  const others = page.getByRole("navigation", { name: "Diğer konsollar" });
  await expect(others.getByRole("link")).toHaveText(["Yönetim", "Forms", "Mail", "Hesap merkezi"]);
  await expect(others.getByRole("link", { name: "Hesap merkezi" })).toHaveAttribute("href", "https://my.yildizskylab.com");
});
