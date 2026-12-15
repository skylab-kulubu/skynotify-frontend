/**
 * Erişilebilirlik ve mobil (hub ticket skynotify-frontend-rewrite 16, spec
 * §10), the screens of the send's side: Gönderim, Posta takibi, Kişi
 * geçmişi, Engellenen adresler. On a phone and a tablet (320, 390, 768) nothing
 * scrolls sideways, the page's own actions stay in reach and the details
 * come after the main content, in both themes; from the keyboard a
 * recipient's row opens their mail, a row's "⋯" menu opens and closes with
 * Esc, and Kişi geçmişi searches with Enter. Its axe checks are in
 * accessibility.spec.ts (block B).
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { Profile } from "./fixtures/session";
import { mockSuppressions, seedEkran, type Ekran } from "./ekran/veri";

type Screen = Readonly<{
  name: string;
  profile: Profile;
  path: (ids: Ekran) => string;
  /** The main content's region, and the first region that comes after it on a phone. */
  main: string;
  after?: string;
  /** Regions that come before the main content on a phone. */
  before?: readonly string[];
  /** An action of the page's own: on a phone it is under "⋯" alone (spec §8.3, §8.3b). */
  action?: string;
  /** What shows once the screen's data is in. */
  loaded: (page: Page) => ReturnType<Page["getByText"]>;
  prepare?: (page: Page) => Promise<void>;
}>;

const SCREENS: readonly Screen[] = [
  {
    name: "Gönderim",
    profile: "yk",
    path: (ids) => `/mail-tasks/show/${ids.trackedSend}`,
    main: "Alıcılar",
    before: ["Teslim"],
    after: "Ayrıntılar",
    action: "Postayı gör",
    loaded: (page) => page.getByRole("table", { name: "Alıcılar" }).getByRole("link", { name: "Ali Can" }),
  },
  {
    name: "Gönderim (DK)",
    profile: "dk",
    path: (ids) => `/mail-tasks/show/${ids.trackedSend}`,
    main: "Alıcılar",
    before: ["Teslim"],
    after: "Ayrıntılar",
    action: "Postayı gör",
    loaded: (page) => page.getByRole("table", { name: "Alıcılar" }).getByRole("link", { name: "Ali Can" }),
  },
  {
    name: "Posta takibi",
    profile: "yk",
    path: (ids) => `/mail-tasks/show/${ids.trackedSend}/recipients/${ids.trackedSend}-0`,
    main: "Olaylar",
    after: "Postanın ayrıntıları",
    action: "Kişi geçmişi",
    loaded: (page) => page.getByText("Tıkladı: Haberi oku"),
  },
  {
    name: "Posta takibi (geri dönen)",
    profile: "dk",
    path: (ids) => `/mail-tasks/show/${ids.failedSend}/recipients/${ids.failedSend}-0`,
    main: "Olaylar",
    after: "Postanın ayrıntıları",
    action: "Postayı gör",
    loaded: (page) => page.getByText("Geri döndü: adres yok"),
  },
  {
    name: "Kişi geçmişi",
    profile: "yk",
    path: () => "/people",
    main: "Bu adrese giden postalar",
    loaded: (page) => page.getByRole("table", { name: "Bu adrese giden postalar" }).getByRole("link").first(),
    prepare: async (page) => {
      await page.getByRole("searchbox", { name: "E-posta adresi" }).fill("ali.can@example.test");
      await page.getByRole("searchbox", { name: "E-posta adresi" }).press("Enter");
    },
  },
  {
    name: "Engellenen adresler",
    profile: "yk",
    path: () => "/suppressions",
    main: "Engellenen adresler",
    before: ["Son 30 gün"],
    loaded: (page) => page.getByRole("button", { name: "eski.adres@example.test için işlemler" }),
  },
  {
    name: "Engellenen adresler (DK)",
    profile: "dk",
    path: () => "/suppressions",
    main: "Engellenen adresler",
    before: ["Son 30 gün"],
    loaded: (page) => page.getByRole("button", { name: "eski.adres@example.test için işlemler" }),
  },
];

/** A region of the page by its name: a section, an aside, a table or the figure strip. */
const region = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true }).or(page.getByRole("complementary", { name, exact: true })).or(page.getByRole("table", { name, exact: true })).first();

async function settled(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
}

/**
 * What reaches past the window's right edge: the document, anything in the
 * main content, or a scroll box in it that scrolls sideways. The view pills
 * alone may scroll sideways (a FilterPills group in its own scroller).
 */
function sidewaysOverflow(page: Page) {
  return page.evaluate(() => {
    const pills = (element: Element) => element.querySelector(':scope > [role="group"], :scope > div > [role="group"]') !== null;
    const scrollers = Array.from(document.querySelectorAll<HTMLElement>("main *")).filter((element) => /(auto|scroll)/.test(getComputedStyle(element).overflowX));
    const scrolling = scrollers.filter((element) => !pills(element) && element.scrollWidth > element.clientWidth + 1);
    const past = Array.from(document.querySelectorAll<HTMLElement>("main *")).filter((element) => {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.right <= window.innerWidth + 1) return false;
      return !scrollers.some((scroller) => pills(scroller) && scroller.contains(element));
    });
    const describe = (element: HTMLElement) => element.outerHTML.slice(0, 120);
    return { document: document.documentElement.scrollWidth - window.innerWidth, elements: past.slice(0, 3).map(describe), scrolling: scrolling.slice(0, 3).map(describe) };
  });
}

for (const width of [320, 390, 768]) {
  for (const theme of ["light", "dark"] as const) {
    for (const screen of SCREENS) {
      test(`${screen.name} at ${width}, ${theme}: nothing sideways, the title kept, actions under ⋯, details after the main content`, async ({ page, skynotify, signIn }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme: theme });
        await signIn(screen.profile);
        const ids = seedEkran(skynotify);
        await mockSuppressions(page);
        await page.goto(screen.path(ids));
        if (screen.prepare) await screen.prepare(page);
        await expect(screen.loaded(page)).toBeVisible();
        await settled(page);

        expect(await sidewaysOverflow(page)).toEqual({ document: 0, elements: [], scrolling: [] });
        // The title keeps its row: the actions fold into "⋯" rather than squeeze it out.
        const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
        expect(title.width).toBeGreaterThan(40);
        const main = (await region(page, screen.main).boundingBox())!;
        for (const name of screen.before ?? []) {
          const before = (await region(page, name).boundingBox())!;
          expect(before.y + before.height).toBeLessThanOrEqual(main.y + 1);
        }
        if (screen.after) {
          const after = (await region(page, screen.after).boundingBox())!;
          expect(after.y).toBeGreaterThanOrEqual(main.y + main.height - 1);
        }
        if (screen.action) {
          const actions = page.getByRole("main").getByRole("toolbar").first();
          await expect(actions.getByRole("button", { name: screen.action })).toHaveCount(0);
          await actions.getByRole("button", { name: "Diğer eylemler" }).click();
          await expect(page.getByRole("menuitem", { name: screen.action })).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(actions.getByRole("button", { name: "Diğer eylemler" })).toBeFocused();
        }
      });
    }
  }
}

for (const theme of ["light", "dark"] as const) {
  test(`axe, ${theme}: a tracked send with its open and click block, and Kişi geçmişi with results`, async ({ page, skynotify, signIn }) => {
    await page.emulateMedia({ colorScheme: theme });
    await signIn("yk");
    const ids = seedEkran(skynotify);
    const check = async () => {
      await settled(page);
      // skylcn SearchInput's clear button is 20×20 (under WCAG 2.2's 24×24): skylcn's part, on the design system's list.
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .exclude('iframe[sandbox=""]')
        .exclude('button[aria-label="Aramayı temizle"]')
        .analyze();
      expect(result.violations, JSON.stringify(result.violations.map((violation) => [violation.id, violation.nodes.map((node) => node.target)]))).toEqual([]);
    };
    await page.goto(`/mail-tasks/show/${ids.trackedSend}`);
    await expect(page.getByRole("region", { name: "Açılma ve tıklama" })).toBeVisible();
    await check();
    await page.goto("/people");
    await page.getByRole("searchbox", { name: "E-posta adresi" }).fill("ali.can@example.test");
    await page.getByRole("searchbox", { name: "E-posta adresi" }).press("Enter");
    await expect(page.getByRole("table", { name: "Bu adrese giden postalar" }).getByRole("link").first()).toBeVisible();
    await check();
  });
}

for (const width of [1024, 1280]) {
  test(`at ${width}, beside the side column, a recipient's name keeps its width`, async ({ page, skynotify, signIn }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn("yk");
    const ids = seedEkran(skynotify);
    for (const send of [ids.trackedSend, ids.failedSend]) {
      await page.goto(`/mail-tasks/show/${send}`);
      // The name as the cell shows it (the row link also names the row, for screen readers only).
      const name = page.getByRole("table", { name: "Alıcılar" }).locator("span.truncate", { hasText: /^Ali Can$/ }).first();
      await expect(name).toBeVisible();
      await settled(page);
      expect((await name.boundingBox())!.width).toBeGreaterThan(40);
      expect(await sidewaysOverflow(page)).toEqual({ document: 0, elements: [], scrolling: [] });
    }
  });
}

test("from the keyboard, a recipient's row opens their mail", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const ids = seedEkran(skynotify);
  await page.goto(`/mail-tasks/show/${ids.trackedSend}`);
  const row = page.getByRole("table", { name: "Alıcılar" }).getByRole("link", { name: "Ali Can" });
  await expect(row).toBeVisible();
  await row.focus();
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/mail-tasks/show/${ids.trackedSend}/recipients/${ids.trackedSend}-0`);
  await expect(page.getByRole("heading", { name: "Ali Can", level: 1 })).toBeVisible();
});

test("from the keyboard, Kişi geçmişi searches with Enter and a row opens the mail's page", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seedEkran(skynotify);
  await page.goto("/people");
  const box = page.getByRole("searchbox", { name: "E-posta adresi" });
  await box.focus();
  await page.keyboard.type("ali.can@example.test");
  await page.keyboard.press("Enter");
  const first = page.getByRole("table", { name: "Bu adrese giden postalar" }).getByRole("link", { name: "SKY LAB Eylül bülteni: postanın takibi" });
  await expect(first).toBeVisible();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/mail-tasks\/show\/[^/]+\/recipients\//);
});

test("from the keyboard, a blocked address's ⋯ menu opens, Esc closes it and focus comes back", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seedEkran(skynotify);
  await mockSuppressions(page);
  await page.goto("/suppressions");
  const trigger = page.getByRole("button", { name: "eski.adres@example.test için işlemler" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Kaldır" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
