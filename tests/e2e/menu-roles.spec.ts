/**
 * The menu, the top bar and the gates for each person Keycloak knows (hub spec
 * skynotify-frontend-rewrite §6, §7, §8.14; Yusuf 2026-12-06, S1a and S1b):
 * every section the viewer may open is in their menu, and none they may not.
 * Yeni gönderim is not in the menu but at the top right, where SkyMail has
 * Yeni posta, for whoever may compose a send; the team seat's says Ekibime
 * gönder. A page opened by its address that the viewer may not use says so.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { expect, test } from "./fixtures";
import { E2E_API_URL, E2E_AUTH_SECRET, E2E_BASE_URL } from "./fixtures/env";
import { SESSION_COOKIE, VIEWER, accessToken as profileToken, type Profile } from "./fixtures/session";
import { TEAMS } from "./ekran/veri";

const menu = (page: Page) => page.getByRole("complementary", { name: "Gezinme" });
/** The top bar's way to the send form: the only link of that name outside the menu and the page. */
const compose = (page: Page, name = "Yeni gönderim") => page.getByRole("link", { name, exact: true }).and(page.locator(":not(main *)"));
const ALL = ["Özet", "Gönderimler", "Onaylar", "Kişi geçmişi", "Şablonlar", "Listeler", "Engellenen adresler"];
const DENIED = "Bu sayfayı görme yetkin yok";

/** The menu's sections by name, in order: its links within Notify (not the credit), the badge's count left out. */
async function menuLinks(page: Page): Promise<string[]> {
  const links = menu(page).locator('a[href^="/"]');
  await expect(links.first()).toBeVisible();
  return (await links.allInnerTexts()).map((text) => text.split("\n")[0].trim()).filter(Boolean);
}

async function axe(page: Page) {
  // Colours are judged once the entrance animations have settled; a scene's drawing moves for ever and is not waited for.
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== "running" || animation.effect?.getComputedTiming().endTime === Infinity),
  );
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

/**
 * A session with roles no profile has (an approver who holds nothing else, as
 * /ROLLER/SKYNOTIFY-MAILS-APPROVE alone gives). The mock API knows the
 * profiles' tokens only: its requests go on as `api`'s, whose roles cover
 * what the page reads.
 */
async function signInWith(page: Page, roles: readonly string[], api: Profile) {
  const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const accessToken = `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ sub: VIEWER.sub, resource_access: { skynotify: { roles } } })}.`;
  const value = await encode({
    secret: E2E_AUTH_SECRET,
    salt: SESSION_COOKIE,
    token: {
      accessToken,
      refreshToken: "not-a-refresh-token",
      expiresAt: Date.now() + 24 * 3600_000,
      roles: [...roles],
      subject: VIEWER.sub,
      user: { name: VIEWER.name, email: VIEWER.email },
    },
  });
  await page.context().addCookies([{ name: SESSION_COOKIE, value, url: E2E_BASE_URL, httpOnly: true, sameSite: "Lax" }]);
  await page.route(`${E2E_API_URL}/**`, (route) =>
    route.fallback({ headers: { ...route.request().headers(), authorization: `Bearer ${profileToken(api)}` } }),
  );
}

test("YK has every section and Yeni gönderim at the top right, which opens the send form", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await page.goto("/");

  expect(await menuLinks(page)).toEqual(ALL);
  await expect(menu(page).getByText("Yönetim")).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Yeni gönderim" })).toHaveCount(0);
  const button = compose(page);
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  expect(box.y).toBeLessThan(60);
  expect(box.x).toBeGreaterThan(page.viewportSize()!.width / 2);
  await axe(page);

  await button.click();
  await expect(page).toHaveURL("/mail-tasks/create");
  // The form is the top bar's: no menu item lights up for it.
  await expect(menu(page).locator('[aria-current="page"]')).toHaveCount(0);
  await expect(page.getByText(DENIED)).toHaveCount(0);
});

test("ADMIN has YK's menu and sends from the top bar too", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("adminGroup");
  await page.goto("/");

  expect(await menuLinks(page)).toEqual(ALL);
  await expect(compose(page)).toBeVisible();
});

// DK reads everything and writes nothing (skynotify-backend #188): Yönetim to read, no Yeni gönderim.
test("DK reads every section from the menu and has no Yeni gönderim", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("dk");
  await page.goto("/");

  expect(await menuLinks(page)).toEqual(ALL);
  await expect(compose(page)).toHaveCount(0);
  await axe(page);

  for (const [name, path] of [
    ["Şablonlar", "/templates"],
    ["Listeler", "/mailing-lists"],
    ["Engellenen adresler", "/suppressions"],
  ] as const) {
    await menu(page).getByRole("link", { name }).click();
    await expect(page).toHaveURL(path);
    await expect(menu(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(DENIED)).toHaveCount(0);
  }

  // The send form by its address: the gate, with the way back.
  await page.goto("/mail-tasks/create");
  await expect(page.getByRole("heading", { name: DENIED })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ana sayfaya dön" })).toHaveAttribute("href", "/");
});

// A team leader (LIDERLER, KOORDINATORLER, ALGOLAB): their requests, the templates they send from, and a new send.
test("a team leader lands on Onaya sunduklarım, reads Şablonlar, and composes from the top bar", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("leader");
  await page.goto("/");

  await expect(page).toHaveURL("/mail-approvals");
  expect(await menuLinks(page)).toEqual(["Onaya sunduklarım", "Şablonlar"]);
  await expect(compose(page)).toBeVisible();
  await axe(page);

  await menu(page).getByRole("link", { name: "Şablonlar" }).click();
  await expect(page).toHaveURL("/templates");
  await expect(page.getByText(DENIED)).toHaveCount(0);

  for (const path of ["/mail-tasks", "/people", "/mailing-lists", "/suppressions"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: DENIED })).toBeVisible();
  }

  await compose(page).click();
  await expect(page).toHaveURL("/mail-tasks/create");
  await expect(page.getByText(DENIED)).toHaveCount(0);
});

// A Leader without skynotify:access (ekip-postasi 06): their requests, and Ekibime gönder at the top right.
test("the team seat has Onaya sunduklarım in the menu and Ekibime gönder at the top right, and nothing else opens", async ({ page, skynotify, signIn }) => {
  skynotify.setTeamAudiences([...TEAMS]);
  await signIn("teamSeat");
  await page.goto("/mail-approvals");

  expect(await menuLinks(page)).toEqual(["Onaya sunduklarım"]);
  await expect(compose(page)).toHaveCount(0);
  await expect(compose(page, "Ekibime gönder")).toBeVisible();
  await axe(page);

  await compose(page, "Ekibime gönder").click();
  await expect(page).toHaveURL("/mail-tasks/create");
  await expect(page.getByText(DENIED)).toHaveCount(0);

  await page.goto("/templates");
  await expect(page.getByRole("heading", { name: DENIED })).toBeVisible();
  await expect(page.getByText("Buradan yalnız ekiplerine duyuru hazırlayabilir ve onaya sunduklarını izleyebilirsin.")).toBeVisible();
});

test("one with no Notify role and no Team gets Erişimin yok and the other consoles", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("teamSeat");
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Erişimin yok" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Diğer konsollar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Başka bir hesapla giriş yap" })).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
  await axe(page);
});

test("an approver who holds nothing else has Onaylar alone, and the home screen leads there", async ({ page, skynotify }) => {
  void skynotify;
  await signInWith(page, ["skynotify:access", "skynotify:mails:approve"], "approver");
  await page.goto("/");

  expect(await menuLinks(page)).toEqual(["Onaylar"]);
  await expect(compose(page)).toHaveCount(0);
  await expect(page.getByText("Gönderim yetkin yok")).toBeVisible();
  await page.getByRole("link", { name: "Onaylara git" }).click();
  await expect(page).toHaveURL("/mail-approvals");
});

// /ROLLER/SKYNOTIFY-MAILS-WRITE without TEMPLATES-READ: prepares News sends, composes nothing (spec §6).
test("one who may prepare a News send and not compose one finds Haberden gönder at the top right", async ({ page, skynotify }) => {
  void skynotify;
  await signInWith(page, ["skynotify:access", "skynotify:mails:write"], "sender");
  await page.route(`${E2E_API_URL}/news_sends/availability`, (route) => route.fulfill({ json: { available: true, read_more: "home" } }));
  await page.goto("/mail-approvals");

  await expect(compose(page)).toHaveCount(0);
  await compose(page, "Haberden gönder").click();
  await expect(page).toHaveURL("/mail-tasks/create?source=news");
  await expect(page.getByLabel("Haberin adresi (slug)")).toBeVisible();
  await expect(page.getByText(DENIED)).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Yeni gönderim is an icon in the top bar, and the drawer has no Yeni gönderim", async ({ page, skynotify, signIn }) => {
    void skynotify;
    await signIn("yk");
    await page.goto("/");

    const button = compose(page);
    await expect(button).toBeVisible();
    await expect(button).toHaveText("");
    const box = (await button.boundingBox())!;
    expect(box.y).toBeLessThan(56);
    await expect(page.getByRole("button", { name: "Hesap: Deneme Operatör" })).toBeVisible();

    await page.getByRole("button", { name: "Menüyü aç" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByRole("link", { name: "Özet" })).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Engellenen adresler" })).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Yeni gönderim" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await button.click();
    await expect(page).toHaveURL("/mail-tasks/create");
  });
});
