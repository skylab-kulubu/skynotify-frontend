/**
 * Erişilebilirlik ve mobil, kişi kişi (hub ticket skynotify-frontend-rewrite
 * 16, spec §7, §10): on a phone (320 px) in the dark theme, each person
 * Keycloak knows opens every section of their menu from the menu itself,
 * nothing scrolls sideways, and the screen's first action of theirs is in
 * reach and opens. The menu opens and closes from the keyboard, and Esc
 * gives the focus back to its button. Each section's axe checks are in
 * accessibility.spec.ts; the desktop menu of each person in menu-roles.spec.ts.
 */
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { RETRY_SEND_ID, RetrySend } from "./fixtures/retry-send";
import type { Profile } from "./fixtures/session";
import { mockSuppressions, seedEkran, TEAMS, type Ekran } from "./ekran/veri";

const PHONE = { width: 320, height: 720 };
const ALL = ["Özet", "Gönderimler", "Onaylar", "Kişi geçmişi", "Şablonlar", "Listeler", "Engellenen adresler"];
const DENIED = "Bu sayfayı görme yetkin yok";

const openMenu = (page: Page) => page.getByRole("button", { name: "Menüyü aç" });
/** The phone's menu: the drawer the menu button opens. */
const drawer = (page: Page) => page.getByRole("dialog").filter({ has: page.getByRole("link", { name: /Onay|Şablonlar/ }) });

async function settled(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== "running" || animation.effect?.getComputedTiming().endTime === Infinity),
  );
}

/**
 * What reaches past the window's right edge, outside a box that scrolls on
 * purpose (the view pills, a table's own scroller): in the page's main
 * content and in an open dialog, which skylcn draws outside it (a portal).
 */
function sidewaysOverflow(page: Page) {
  return page.evaluate(() => {
    const roots = [document.querySelector("main"), ...Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'))].filter(
      (root): root is HTMLElement => root instanceof HTMLElement,
    );
    const all = roots.flatMap((root) => [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))]);
    const scrollers = all.filter((element) => /(auto|scroll)/.test(getComputedStyle(element).overflowX));
    const past = all.filter((element) => {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.right <= window.innerWidth + 1) return false;
      return !scrollers.some((scroller) => scroller !== element && scroller.contains(element));
    });
    return { document: document.documentElement.scrollWidth - window.innerWidth, elements: past.slice(0, 3).map((element) => element.outerHTML.slice(0, 120)) };
  });
}

/** The phone menu's sections by name, in order (the Onaylar badge's count left out). */
async function menuSections(page: Page): Promise<string[]> {
  await openMenu(page).click();
  const links = drawer(page).locator('a[href^="/"]');
  await expect(links.first()).toBeVisible();
  const names = (await links.allInnerTexts()).map((text) => text.split("\n")[0].trim()).filter(Boolean);
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  return names;
}

/** Opens a section from the phone menu and waits for its title. */
async function visit(page: Page, section: string) {
  await openMenu(page).click();
  await drawer(page).getByRole("link", { name: section }).first().click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(DENIED)).toHaveCount(0);
  await settled(page);
  expect(await sidewaysOverflow(page), section).toEqual({ document: 0, elements: [] });
}

/** A page's action: on a phone in sight on the page or under its header's "⋯". */
async function headerAction(page: Page, name: string | RegExp): Promise<Locator> {
  const main = page.getByRole("main");
  const direct = main.getByRole("button", { name, exact: true }).or(main.getByRole("link", { name, exact: true }));
  if (await direct.count()) {
    await expect(direct.first()).toBeVisible();
    return direct.first();
  }
  await main.getByRole("toolbar").first().getByRole("button", { name: "Diğer eylemler" }).click();
  const item = page.getByRole("menuitem", { name });
  await expect(item).toBeVisible();
  return item;
}

type Person = Readonly<{
  profile: Profile;
  who: string;
  start: string;
  menu: readonly string[];
  before?: (skynotify: MockSkyNotify) => void;
  /** The person's first action, from the screen it belongs to. */
  act: (page: Page, ids: Ekran) => Promise<void>;
}>;

/** A list send with failed recipients and some still waiting (retry-send.ts), opened. */
async function waitingSend(page: Page) {
  const fixture = new RetrySend();
  fixture.waiting();
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}`);
  await expect(page.getByRole("heading", { name: "Aralık bülteni", level: 1 })).toBeVisible();
}

/** Opens a dialog with this button and closes it with Esc. */
async function dialogRoundTrip(page: Page, button: Locator) {
  await button.click();
  const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog")).last();
  await expect(dialog).toBeVisible();
  // The dialog itself fits the phone: measured once its entrance has settled.
  await settled(page);
  expect(await sidewaysOverflow(page)).toEqual({ document: 0, elements: [] });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
}

const PEOPLE: readonly Person[] = [
  {
    profile: "yk",
    who: "YK",
    start: "/",
    menu: ALL,
    act: async (page, ids) => {
      // Decides a request: Onayla ve gönder opens its confirmation.
      await page.goto(`/mail-approvals/show/${ids.pendingList}`);
      await dialogRoundTrip(page, page.getByRole("button", { name: "Onayla ve gönder…" }));
      // Composes from the top bar: its icon, named.
      await page.getByRole("link", { name: "Yeni gönderim", exact: true }).and(page.locator(":not(main *)")).click();
      await expect(page).toHaveURL("/mail-tasks/create");
      await expect(page.getByRole("region", { name: "Kime" })).toBeVisible();
    },
  },
  {
    profile: "adminGroup",
    who: "ADMIN",
    start: "/",
    menu: ALL,
    act: async (page) => {
      // Pauses a send that is still going out, from the header's "⋯" on a phone; Sürdür takes its place.
      await waitingSend(page);
      await (await headerAction(page, "Duraklat")).click();
      await expect(page.getByRole("heading", { level: 1 }).locator("..").getByText("Duraklatıldı")).toBeVisible();
      await expect(await headerAction(page, "Sürdür")).toBeVisible();
      await page.keyboard.press("Escape");
    },
  },
  {
    profile: "dk",
    who: "DK",
    start: "/",
    menu: ALL,
    act: async (page, ids) => {
      // Reads a send's mail; composes nothing.
      await expect(page.getByRole("link", { name: "Yeni gönderim", exact: true })).toHaveCount(0);
      await page.goto(`/mail-tasks/show/${ids.trackedSend}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await dialogRoundTrip(page, await headerAction(page, "Postayı gör"));
    },
  },
  {
    profile: "leader",
    who: "a team leader",
    start: "/mail-approvals",
    menu: ["Onaya sunduklarım", "Şablonlar"],
    act: async (page) => {
      // Their first request starts from the empty list and goes for approval.
      await page.goto("/mail-approvals");
      await expect(page.getByText("Henüz isteğin yok.")).toBeVisible();
      // The header's "+" and the empty list's button: the latter, under "Henüz isteğin yok."
      await expect(page.getByRole("main").getByRole("button", { name: "Yeni gönderim" })).toHaveCount(2);
      await page.getByRole("main").getByRole("button", { name: "Yeni gönderim" }).last().click();
      await expect(page).toHaveURL(/\/mail-tasks\/create/);
      await expect(page.getByRole("region", { name: "Kime" })).toBeVisible();
    },
  },
  {
    profile: "teamSeat",
    who: "the team seat",
    start: "/mail-approvals",
    menu: ["Onaya sunduklarım"],
    before: (skynotify) => skynotify.setTeamAudiences([...TEAMS]),
    act: async (page) => {
      await page.getByRole("link", { name: "Ekibime gönder", exact: true }).and(page.locator(":not(main *)")).click();
      await expect(page).toHaveURL("/mail-tasks/create");
      await expect(page.getByRole("region", { name: "Kime" })).toBeVisible();
    },
  },
  {
    profile: "writer",
    who: "a template writer",
    start: "/templates",
    menu: ["Onaya sunduklarım", "Şablonlar"],
    act: async (page) => {
      await page.goto("/templates");
      await (await headerAction(page, "Yeni şablon")).click();
      await expect(page).toHaveURL("/templates/create");
      await expect(page.getByRole("heading", { name: "Yeni şablon", level: 1 })).toBeVisible();
    },
  },
  {
    profile: "listWriter",
    who: "a list writer",
    start: "/mailing-lists",
    menu: ["Onaya sunduklarım", "Şablonlar", "Listeler"],
    act: async (page) => {
      await page.goto("/mailing-lists");
      await (await headerAction(page, "Yeni liste")).click();
      await expect(page).toHaveURL("/mailing-lists/create");
      await expect(page.getByRole("heading", { name: "Yeni liste", level: 1 })).toBeVisible();
    },
  },
  {
    profile: "approverOnly",
    who: "an approver who holds nothing else",
    start: "/",
    menu: ["Onaylar"],
    act: async (page, ids) => {
      await page.goto(`/mail-approvals/show/${ids.pendingList}`);
      await dialogRoundTrip(page, page.getByRole("button", { name: "Onayla ve gönder…" }));
    },
  },
];

for (const person of PEOPLE) {
  test(`on a phone in the dark theme, ${person.who} opens every section of their menu and their first action`, async ({ page, skynotify, signIn }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(PHONE);
    await page.emulateMedia({ colorScheme: "dark" });
    await signIn(person.profile);
    const ids = seedEkran(skynotify);
    skynotify.setNewsAvailability({ available: true, read_more: "home" });
    person.before?.(skynotify);
    await mockSuppressions(page);
    await page.goto(person.start);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const sections = await menuSections(page);
    expect(sections).toEqual(person.menu);
    for (const section of sections) await visit(page, section);
    await person.act(page, ids);
  });
}

test("on a phone, the menu opens from the keyboard and Esc gives the focus back to its button", async ({ page, skynotify, signIn }) => {
  await page.setViewportSize(PHONE);
  await signIn("yk");
  seedEkran(skynotify);
  await page.goto("/mail-tasks");
  const button = openMenu(page);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(drawer(page).getByRole("link", { name: "Gönderimler" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("on a phone, each of YK's confirmations opens, fits and closes with Esc: retry, cancel, remove, take back an unsubscribe", async ({ page, skynotify, signIn }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn("yk");
  seedEkran(skynotify);
  await mockSuppressions(page);

  // A send with failed recipients that still goes out: retrying them and cancelling it ask first.
  await waitingSend(page);
  await dialogRoundTrip(page, await headerAction(page, /^Başarısızları yeniden dene/));
  await dialogRoundTrip(page, await headerAction(page, "İptal et"));

  // A blocked address: remove a bounce, take back an unsubscribe.
  await page.goto("/suppressions");
  await page.getByRole("button", { name: "eski.adres@example.test için işlemler" }).click();
  await dialogRoundTrip(page, page.getByRole("menuitem", { name: "Kaldır" }));
  await page.getByRole("button", { name: "cikis.yapan@example.test için işlemler" }).click();
  await dialogRoundTrip(page, page.getByRole("menuitem", { name: "Çıkışı geri al" }));
});
