/**
 * The admin panel's Notify section for each person Keycloak knows
 * (playwright.panel.config.ts): the menu holds what they may do and see and
 * nothing else, each of its links opens a page of theirs, and a section left
 * out of it says so at its address. The way to the send form is the menu's
 * first link: the top bar, where the site has it, is the panel's.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { Profile } from "./fixtures/session";
import { seedEkran, TEAMS } from "./ekran/veri";

const nav = (page: Page) => page.getByRole("navigation", { name: "Notify" });
const DENIED = "Bu sayfayı görme yetkin yok";

const SECTIONS = {
  Özet: "/",
  Gönderimler: "/mail-tasks",
  Onaylar: "/mail-approvals",
  "Onaya sunduklarım": "/mail-approvals",
  "Kişi geçmişi": "/people",
  Raporlar: "/reports",
  Şablonlar: "/templates",
  Listeler: "/mailing-lists",
  "Engellenen adresler": "/suppressions",
} as const;
type Section = keyof typeof SECTIONS;

const ALL: readonly Section[] = ["Özet", "Gönderimler", "Onaylar", "Kişi geçmişi", "Raporlar", "Şablonlar", "Listeler", "Engellenen adresler"];

type Person = Readonly<{ profile: Profile; compose?: string; menu: readonly Section[] }>;

const PEOPLE: readonly Person[] = [
  { profile: "yk", compose: "Yeni gönderim", menu: ALL },
  { profile: "adminGroup", compose: "Yeni gönderim", menu: ALL },
  { profile: "dk", menu: ALL },
  { profile: "approver", compose: "Yeni gönderim", menu: ALL },
  { profile: "sender", compose: "Yeni gönderim", menu: ALL },
  { profile: "leader", compose: "Yeni gönderim", menu: ["Onaya sunduklarım", "Şablonlar"] },
  { profile: "writer", compose: "Yeni gönderim", menu: ["Onaya sunduklarım", "Şablonlar"] },
  { profile: "individual", compose: "Yeni gönderim", menu: ["Onaya sunduklarım", "Şablonlar"] },
  { profile: "listWriter", compose: "Yeni gönderim", menu: ["Onaya sunduklarım", "Şablonlar", "Listeler"] },
  { profile: "teamSeat", compose: "Ekibime gönder", menu: ["Onaya sunduklarım"] },
  { profile: "approverOnly", menu: ["Onaylar"] },
];

/** The menu's links, in order, without the badge's count. */
async function menuLinks(page: Page): Promise<string[]> {
  await expect(nav(page)).toHaveAttribute("aria-busy", "false");
  return (await nav(page).getByRole("link").allInnerTexts()).map((text) => text.replace(/\s*\d*$/, ""));
}

for (const { profile, compose, menu } of PEOPLE) {
  test(`${profile}: the menu, every page it opens, and the ones it does not have`, async ({ page, skynotify, signIn }) => {
    seedEkran(skynotify);
    if (profile === "teamSeat") skynotify.setTeamAudiences([...TEAMS]);
    await signIn(profile);
    await page.goto("/mail-approvals");
    expect(await menuLinks(page)).toEqual([...(compose ? [compose] : []), ...menu]);

    for (const section of menu) {
      const link = nav(page).getByRole("link", { name: section });
      await link.click();
      await expect(page).toHaveURL(SECTIONS[section]);
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("main").getByRole("heading", { level: 1, name: section })).toBeVisible();
    }
    if (compose) {
      await nav(page).getByRole("link", { name: compose }).click();
      await expect(page).toHaveURL("/mail-tasks/create");
      await expect(page.getByRole("region", { name: "Kime" })).toBeVisible();
    }

    const open = new Set<string>(menu.map((section) => SECTIONS[section]));
    const closed = Object.values(SECTIONS).filter((path) => path !== "/" && !open.has(path));
    for (const path of compose ? closed : [...closed, "/mail-tasks/create"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: DENIED })).toBeVisible();
    }
  });
}

test("one with no Notify role and no Team has no menu, and no page opens", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("teamSeat");
  for (const path of ["/", "/mail-approvals", "/mail-tasks/create"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: DENIED })).toBeVisible();
    expect(await menuLinks(page)).toEqual([]);
  }
});
