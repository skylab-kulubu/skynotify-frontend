/**
 * Erişilebilirlik ve mobil (hub ticket skynotify-frontend-rewrite 16, spec
 * §10), the screens of the send's side: Gönderim, Posta takibi, Kişi
 * geçmişi, Engellenen adresler. On a phone (320 and 390 wide) nothing
 * scrolls sideways, the page's own actions stay in reach and the details
 * come after the main content, in both themes; from the keyboard a
 * recipient's row opens their mail, a row's "⋯" menu opens and closes with
 * Esc, and Kişi geçmişi searches with Enter. Its axe checks are in
 * accessibility.spec.ts (block B).
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { Profile } from "./fixtures/session";
import { mockSuppressions, seedEkran, type Ekran } from "./ekran/veri";

type Screen = Readonly<{
  name: string;
  profile: Profile;
  path: (ids: Ekran) => string;
  /** The main content's heading, and the first heading of what comes after it on a phone. */
  main: string;
  after?: string;
  /** An action of the page's own, a button or under "⋯". */
  action?: string;
  prepare?: (page: Page) => Promise<void>;
}>;

const SCREENS: readonly Screen[] = [
  { name: "Gönderim", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}`, main: "Alıcılar", after: "Ayrıntılar", action: "Postayı gör" },
  { name: "Gönderim (DK)", profile: "dk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}`, main: "Alıcılar", after: "Ayrıntılar" },
  { name: "Posta takibi", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}/recipients/${ids.trackedSend}-0`, main: "Olaylar", after: "Teslim", action: "Kişi geçmişi" },
  { name: "Posta takibi (geri dönen)", profile: "dk", path: (ids) => `/mail-tasks/show/${ids.failedSend}/recipients/${ids.failedSend}-0`, main: "Olaylar", after: "Teslim" },
  {
    name: "Kişi geçmişi",
    profile: "yk",
    path: () => "/people",
    main: "Kişi geçmişi",
    prepare: async (page) => {
      await page.getByRole("searchbox", { name: "E-posta adresi" }).fill("ali.can@example.test");
      await page.getByRole("searchbox", { name: "E-posta adresi" }).press("Enter");
      await expect(page.getByRole("table", { name: "Bu adrese giden postalar" }).getByRole("row").nth(1)).toBeVisible();
    },
  },
  { name: "Engellenen adresler", profile: "yk", path: () => "/suppressions", main: "Engellenen adresler" },
  { name: "Engellenen adresler (DK)", profile: "dk", path: () => "/suppressions", main: "Engellenen adresler" },
];

async function settled(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
}

/** How far the page reaches past the window's right edge: the document, or anything in the main content. */
function sidewaysOverflow(page: Page) {
  return page.evaluate(() => {
    const past = Array.from(document.querySelectorAll<HTMLElement>("main *")).filter((element) => {
      const box = element.getBoundingClientRect();
      // A box inside a sideways scroller (the view pills) may run past; the scroller itself may not.
      let parent = element.parentElement;
      while (parent && parent.tagName !== "MAIN") {
        if (/(auto|scroll)/.test(getComputedStyle(parent).overflowX)) return false;
        parent = parent.parentElement;
      }
      return box.width > 0 && box.right > window.innerWidth + 1;
    });
    return { document: document.documentElement.scrollWidth - window.innerWidth, elements: past.slice(0, 3).map((element) => element.outerHTML.slice(0, 120)) };
  });
}

for (const width of [320, 390]) {
  for (const theme of ["light", "dark"] as const) {
    for (const screen of SCREENS) {
      test(`${screen.name} at ${width}, ${theme}: nothing sideways, actions in reach, details after the main content`, async ({ page, skynotify, signIn }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme: theme });
        await signIn(screen.profile);
        const ids = seedEkran(skynotify);
        await mockSuppressions(page);
        await page.goto(screen.path(ids));
        await expect(page.getByRole("heading", { name: screen.main }).first()).toBeVisible();
        if (screen.prepare) await screen.prepare(page);
        await settled(page);

        expect(await sidewaysOverflow(page)).toEqual({ document: 0, elements: [] });
        if (screen.after) {
          const main = (await page.getByRole("heading", { name: screen.main }).first().boundingBox())!.y;
          const after = (await page.getByRole("heading", { name: screen.after }).first().boundingBox())!.y;
          expect(after).toBeGreaterThan(main);
        }
        if (screen.action) {
          const button = page.getByRole("main").getByRole("button", { name: screen.action });
          if (!(await button.isVisible())) {
            await page.getByRole("main").getByRole("button", { name: "Diğer eylemler" }).first().click();
            await expect(page.getByRole("menuitem", { name: screen.action })).toBeVisible();
          }
        }
      });
    }
  }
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
  const first = page.getByRole("table", { name: "Bu adrese giden postalar" }).getByRole("link").first();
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
