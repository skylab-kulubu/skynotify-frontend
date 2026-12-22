/**
 * Engellenen adresler: the blocked addresses, the repeated soft bounces and
 * the reversed unsubscribes in one list with views, the last 30 days'
 * figures over it. A row's "⋯" offers Kişi geçmişi to a reader of the
 * sends, Kaldır on a bounce to skynotify:suppressions:manage and Çıkışı
 * geri al on an unsubscribe to skynotify:unsubscribes:reactivate (a reason
 * of 10–500 characters). DK (mails:read) reads every view and is offered
 * Kişi geçmişi alone (#248). The mock answers the suppression routes as
 * skynotify-backend does.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { asksFirst, expect, test } from "./fixtures";
import type { MockSkyNotify, SuppressionFixture } from "./fixtures/mock-api";

const BOUNCE: SuppressionFixture = {
  id: "s1",
  address: "kayip@ornek.com",
  reason: "bounce",
  stream: "all",
  source: "dsn",
  reason_code: "5.1.1",
  count: 2,
  first_seen: "2026-11-20T09:00:00Z",
  last_seen: "2026-11-24T09:00:00Z",
  exempt_flagged_at: "2026-11-25T08:00:00Z",
};
const UNSUBSCRIBED: SuppressionFixture = {
  id: "s2",
  address: "cikan@ornek.com",
  reason: "unsubscribed",
  stream: "duyuru",
  source: "link",
  reason_code: null,
  count: 1,
  first_seen: "2026-11-10T09:00:00Z",
  last_seen: "2026-11-10T09:00:00Z",
};
const REACTIVATED = {
  id: 1,
  actor: "recipient",
  actor_sub: null,
  reason: null,
  stream: "duyuru",
  source: "link",
  unsubscribed_at: "2026-10-01T09:00:00Z",
  reactivated_at: "2026-10-05T09:00:00Z",
};

function seed(skynotify: MockSkyNotify) {
  skynotify.setSuppressions({
    rows: [BOUNCE, UNSUBSCRIBED],
    softBounces: [{ address: "dolu.kutu@ornek.com", count: 4, last_bounced_at: "2026-12-04T09:30:00Z", last_code: "5.2.2" }],
    reactivations: [REACTIVATED],
    bounces: {
      days: 30,
      sent: 1240,
      hard: 6,
      soft: 11,
      delay: 3,
      hard_rate: 0.0048,
      reader: [{ mailbox: "bounce@example.test", mode: "on", last_polled_at: "2026-11-24T05:50:00Z", last_error: null }],
    },
  });
}

const views = (page: Page) => page.getByRole("group", { name: "Görünüm" });
const list = (page: Page) => page.getByRole("table", { name: "Engellenen adresler" });
const menuOf = (page: Page, address: string) => page.getByRole("button", { name: `${address} için işlemler` });

async function rowMenu(page: Page, address: string) {
  await menuOf(page, address).click();
  return page.getByRole("menu");
}

/**
 * Closes a row's open menu with Esc and waits until it is gone, so the next
 * step does not meet a menu still open over the page. An Esc that arrives
 * while the menu takes the focus is lost; it is pressed again until the menu
 * closes. The focus goes back to the row's "⋯".
 */
async function closeMenu(page: Page, address: string) {
  await expect(async () => {
    if (await page.getByRole("menu").count()) await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0, { timeout: 1_000 });
  }).toPass();
  await expect(menuOf(page, address)).toBeFocused();
}

test("YK removes a bounce, reverses an unsubscribe with a reason, and reads every view", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/suppressions");

  // The figures: the mail of the last 30 days, what did not arrive, the soft refusals, the report reader.
  const figures = page.getByRole("region", { name: "Son 30 gün" });
  await expect(figures.getByText("1.240")).toBeVisible();
  await expect(figures.getByText("%0,5")).toBeVisible();
  await expect(figures.getByText("3 gecikme")).toBeVisible();
  await expect(figures.getByText("Çalışıyor")).toBeVisible();

  await expect(list(page).getByText("kayip@ornek.com")).toBeVisible();
  await expect(list(page).getByText("Adres yok (2 kez)")).toBeVisible();
  await expect(list(page).getByText(/Hesap postası/)).toBeVisible();
  await expect(page.getByText("2 adres")).toBeVisible();

  // Kaldır, asked first.
  let menu = await rowMenu(page, "kayip@ornek.com");
  await expect(menu.getByRole("menuitem", { name: "Kişi geçmişi" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Çıkışı geri al" })).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Kaldır" }).click();
  const remove = page.getByRole("dialog", { name: "Engeli kaldır" });
  await expect(remove.getByText("Bu adrese yeniden posta gider.", { exact: false })).toBeVisible();
  await remove.getByRole("button", { name: "Kaldır" }).click();
  await expect(page.getByText("kayip@ornek.com artık engelli değil.")).toBeVisible();
  await expect(list(page).getByText("kayip@ornek.com")).toHaveCount(0);

  // Çıkışı geri al: a short reason is said, then a proper one goes.
  menu = await rowMenu(page, "cikan@ornek.com");
  await expect(menu.getByRole("menuitem", { name: "Kaldır" })).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Çıkışı geri al" }).click();
  const back = page.getByRole("dialog", { name: "Çıkışı geri al" });
  await back.getByRole("textbox", { name: "Gerekçe" }).fill("istedi");
  await expect(back.getByText("Gerekçe 10–500 karakter olmalı.")).toBeVisible();
  await expect(back.getByRole("button", { name: "Geri al" })).toBeDisabled();
  await back.getByRole("textbox", { name: "Gerekçe" }).fill("Kişi telefonla geri almak istedi.");
  await back.getByRole("button", { name: "Geri al" }).click();
  await expect(page.getByText("cikan@ornek.com yeniden duyuru alacak.")).toBeVisible();
  expect(skynotify.suppressionList()).toEqual([]);

  // Tekrarlayan yumuşak ret and Geri alınanlar.
  await views(page).getByRole("button", { name: "Tekrarlayan yumuşak ret" }).click();
  await expect(page.getByRole("table", { name: "Tekrarlayan yumuşak ret" }).getByText("Posta kutusu dolu · 5.2.2")).toBeVisible();
  await views(page).getByRole("button", { name: "Geri alınanlar" }).click();
  const reversals = page.getByRole("table", { name: "Geri alınanlar" });
  await expect(reversals.getByText("Kişinin kendisi")).toBeVisible();
  await expect(reversals.getByText("Kişi telefonla geri almak istedi.")).toBeVisible();

  // Colours are judged once the view pills' change has settled (a colour mid-transition reads as low contrast).
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(accessibility.violations.map((violation) => violation.id)).toEqual([]);
});

test("one who keeps bounces only (manage) removes them, reverses nothing, reads no send", async ({ page, skynotify, signIn }) => {
  await signIn("bounceKeeper");
  seed(skynotify);
  await page.goto("/suppressions");

  const menu = await rowMenu(page, "kayip@ornek.com");
  await expect(menu.getByRole("menuitem", { name: "Kaldır" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Kişi geçmişi" })).toHaveCount(0);
  await closeMenu(page, "kayip@ornek.com");
  // An unsubscribe is reactivate's: nothing to offer on its row.
  await expect(menuOf(page, "cikan@ornek.com")).toHaveCount(0);
  await expect(views(page).getByRole("button", { name: "Tekrarlayan yumuşak ret" })).toBeVisible();
  await expect(views(page).getByRole("button", { name: "Geri alınanlar" })).toHaveCount(0);
});

test("DK reads every view and is offered Kişi geçmişi alone", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  seed(skynotify);
  await page.goto("/suppressions");

  await expect(page.getByRole("region", { name: "Son 30 gün" }).getByText("1.240")).toBeVisible();
  for (const address of ["kayip@ornek.com", "cikan@ornek.com"]) {
    const menu = await rowMenu(page, address);
    await expect(menu.getByRole("menuitem")).toHaveText(["Kişi geçmişi"]);
    await closeMenu(page, address);
  }
  await views(page).getByRole("button", { name: "Tekrarlayan yumuşak ret" }).click();
  await expect(page.getByRole("table", { name: "Tekrarlayan yumuşak ret" }).getByText("dolu.kutu@ornek.com")).toBeVisible();
  await views(page).getByRole("button", { name: "Geri alınanlar" }).click();
  await expect(page.getByRole("table", { name: "Geri alınanlar" }).getByText("Kişinin kendisi")).toBeVisible();

  // Kişi geçmişi opens the address searched, never in the address bar.
  await views(page).getByRole("button", { name: "Tümü" }).click();
  const menu = await rowMenu(page, "kayip@ornek.com");
  await menu.getByRole("menuitem", { name: "Kişi geçmişi" }).click();
  await expect(page).toHaveURL("/people");
  await expect(page.getByRole("searchbox", { name: "E-posta adresi" })).toHaveValue("kayip@ornek.com");
  expect(skynotify.requests.filter((request) => request.method !== "GET")).toEqual([]);
});

test("one who reverses unsubscribes only (reactivate) reverses one, removes nothing, reads no bounce rate", async ({ page, skynotify, signIn, place }) => {
  await signIn("reactivateOnly");
  seed(skynotify);
  await page.goto("/suppressions");

  await expect(list(page).getByText("cikan@ornek.com")).toBeVisible();
  // The bounce rate and the soft bounces are manage's (or a reader's): neither is asked for.
  await expect(page.getByRole("region", { name: "Son 30 gün" })).toHaveCount(0);
  await expect(views(page).getByRole("button", { name: "Tekrarlayan yumuşak ret" })).toHaveCount(0);
  await expect(views(page).getByRole("button", { name: "Geri alınanlar" })).toBeVisible();
  expect(skynotify.requests.filter((request) => request.path === "/suppressions/bounces" || request.path === "/suppressions/soft-bounces")).toEqual([]);
  // A bounce is manage's: nothing to offer on its row.
  await expect(menuOf(page, "kayip@ornek.com")).toHaveCount(0);

  const menu = await rowMenu(page, "cikan@ornek.com");
  await expect(menu.getByRole("menuitem")).toHaveText(["Çıkışı geri al"]);
  await menu.getByRole("menuitem", { name: "Çıkışı geri al" }).click();
  const back = page.getByRole("dialog", { name: "Çıkışı geri al" });
  await expect(back).toBeVisible();
  expect(await asksFirst(page)).toBe(false);
  await back.getByRole("textbox", { name: "Gerekçe" }).fill("Kişi e-postayla geri almak istedi.");
  // The panel's page goes to the sign-in by itself once the session ends: what was written is asked for first
  await expect.poll(() => asksFirst(page)).toBe(place === "panel");
  await back.getByRole("button", { name: "Geri al" }).click();
  await expect(page.getByText("cikan@ornek.com yeniden duyuru alacak.")).toBeVisible();
  await expect.poll(() => asksFirst(page)).toBe(false);
  await views(page).getByRole("button", { name: "Geri alınanlar" }).click();
  await expect(page.getByRole("table", { name: "Geri alınanlar" }).getByText("Kişi e-postayla geri almak istedi.")).toBeVisible();
});

test("an empty list says so", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  skynotify.setSuppressions({ rows: [] });
  await page.goto("/suppressions");
  await expect(page.getByText("Engellenen adres yok.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Adreste ara" }).fill("yok");
  await page.getByRole("searchbox", { name: "Adreste ara" }).press("Enter");
  await expect(page.getByText("Bu aramaya uyan adres yok.")).toBeVisible();
});

test("a search too long is said under the search box, in either list, and the list stays", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/suppressions");
  await expect(list(page).getByText("kayip@ornek.com")).toBeVisible();

  const box = page.getByRole("searchbox", { name: "Adreste ara" });
  const said = page.getByText("Arama çok uzun. Adresin daha kısa bir bölümünü yaz.");
  // 254 characters fit the box; a Turkish letter is two bytes and the API counts bytes.
  await box.fill("ş".repeat(200));
  await box.press("Enter");
  await expect(said).toBeVisible();
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await expect(list(page).getByText("kayip@ornek.com")).toBeVisible();

  await box.fill("kayip");
  await expect(said).toHaveCount(0);
  await box.press("Enter");
  await expect(page.getByText("1 adres")).toBeVisible();

  await views(page).getByRole("button", { name: "Tekrarlayan yumuşak ret" }).click();
  await box.fill("ş".repeat(200));
  await box.press("Enter");
  await expect(said).toBeVisible();
});

test("a search the API finds too long is said under the search box, not as a list that failed", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.route(/\/suppressions\?.*q=ornek/, (route) =>
    route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: "suppression.query_too_long", message: "q is too long." }) }),
  );
  await page.goto("/suppressions");
  const box = page.getByRole("searchbox", { name: "Adreste ara" });
  await box.fill("ornek");
  await box.press("Enter");
  await expect(page.getByText("Arama çok uzun. Adresin daha kısa bir bölümünü yaz.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tekrar dene" })).toHaveCount(0);
});

test("a refused reversal is said under the reason only when the reason is what is wrong", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  let code = "suppression.id_invalid";
  await page.route(/\/suppressions\/s2\/reactivate$/, (route) =>
    route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code, message: "Refused." }) }),
  );
  await page.goto("/suppressions");
  const menu = await rowMenu(page, "cikan@ornek.com");
  await menu.getByRole("menuitem", { name: "Çıkışı geri al" }).click();
  const back = page.getByRole("dialog", { name: "Çıkışı geri al" });
  const reason = back.getByRole("textbox", { name: "Gerekçe" });
  await reason.fill("Kişi telefonla geri almak istedi.");
  await back.getByRole("button", { name: "Geri al" }).click();
  await expect(back.getByText("Bu kayıt tanınmadı. Sayfayı yenileyip tekrar dene.")).toBeVisible();
  await expect(reason).not.toHaveAttribute("aria-invalid", "true");

  code = "suppression.reason_has_address";
  await back.getByRole("button", { name: "Geri al" }).click();
  await expect(back.getByText("Gerekçeye adres yazma.")).toBeVisible();
  await expect(reason).toHaveAttribute("aria-invalid", "true");
});
