/**
 * The send list (Gönderimler): the sends people make open first, the mail
 * services send by themselves on the second tab, each with its count; a
 * search narrows both. The view lives in the address. The mock API filters
 * by skynotify-backend's `kind` (one value or several, comma separated) and `q`.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

const rows = (page: Page) => page.getByRole("table", { name: "Gönderimler" }).getByRole("row");
const kindTab = (page: Page, name: RegExp) => page.getByRole("group", { name: "Gönderim türü" }).getByRole("button", { name });

function seed(skynotify: MockSkyNotify) {
  const bulletin = skynotify.addTemplate({ name: "Kasım bülteni", subject: "SKY LAB Kasım bülteni", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const code = skynotify.addTemplate({
    name: "Giriş kodu",
    key: "keycloak.login-code",
    system: true,
    subject: "Giriş kodun",
    mainMode: "html",
    htmlContent: "<p>Kod</p>",
    plainText: "Kod",
  });
  const list = skynotify.addList({ name: "GECEKODU üyeleri", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  skynotify.addSend({ templateId: bulletin.id, listId: list });
  skynotify.addSend({ templateId: code.id, recipients: [{ full_name: "Ali Veli", email: "ali@ornek.com" }] });
  skynotify.addSend({ templateId: code.id, recipients: [{ full_name: "Mert Can", email: "mert@ornek.com" }] });
  skynotify.addSend({ templateId: bulletin.id, recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }] });
}

test("the list opens on the sends people make, the automatic mail a tab away, each tab counted", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);

  await page.goto("/mail-tasks");
  await expect(page.getByRole("heading", { name: "Gönderimler", exact: true })).toBeVisible();
  await expect(kindTab(page, /Elle gönderilenler/)).toHaveAttribute("aria-pressed", "true");
  await expect(kindTab(page, /Elle gönderilenler/)).toContainText("2");
  await expect(kindTab(page, /Otomatik postalar/)).toContainText("2");
  // A header row and the two sends people made: the list send and the one to Ayşe.
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).filter({ hasText: "GECEKODU üyeleri" })).toContainText("1 kişi");
  await expect(rows(page).filter({ hasText: "Ayşe Yılmaz" })).toContainText("ayse@ornek.com");
  await expect(rows(page).filter({ hasText: "Giriş kodu" })).toHaveCount(0);
  // At most five columns.
  await expect(page.getByRole("table", { name: "Gönderimler" }).getByRole("columnheader")).toHaveText(["Gönderim", "Kime", "Durum", "Ulaşan", "Tarih"]);

  await kindTab(page, /Otomatik postalar/).click();
  await expect(page).toHaveURL("/mail-tasks?kind=system");
  await expect(rows(page).filter({ hasText: "Giriş kodu" })).toHaveCount(2);
  await expect(rows(page).filter({ hasText: "Kasım bülteni" })).toHaveCount(0);

  const lists = skynotify.requests.filter((request) => request.method === "GET" && request.path === "/mail_tasks");
  expect(lists.length).toBeGreaterThan(0);
});

test("a search narrows the list and lives in the address", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);

  await page.goto("/mail-tasks");
  await page.getByRole("searchbox", { name: "Gönderim ara" }).fill("gecekodu");
  await expect(page).toHaveURL("/mail-tasks?q=gecekodu");
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText("GECEKODU üyeleri");

  await page.getByRole("searchbox", { name: "Gönderim ara" }).fill("yok böyle");
  await expect(page.getByText("Aramaya uyan gönderim yok.")).toBeVisible();

  await page.goto("/mail-tasks?kind=system&q=kod");
  await expect(page.getByRole("searchbox", { name: "Gönderim ara" })).toHaveValue("kod");
  await expect(rows(page).filter({ hasText: "Giriş kodu" })).toHaveCount(2);

  // The back button changes the search from outside: the box follows the address.
  await kindTab(page, /Elle gönderilenler/).click();
  await expect(page).toHaveURL("/mail-tasks?q=kod");
  await page.getByRole("searchbox", { name: "Gönderim ara" }).fill("bülten");
  await expect(page).toHaveURL(/q=b%C3%BClten/);
  await page.goBack();
  await expect(page).toHaveURL("/mail-tasks?kind=system&q=kod");
  await expect(page.getByRole("searchbox", { name: "Gönderim ara" })).toHaveValue("kod");
  await page.waitForTimeout(600);
  await expect(page).toHaveURL("/mail-tasks?kind=system&q=kod");
});

test("the home screen sums up the sends people make, its tiles and its last five alike", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);

  const asked = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.endsWith("/mail_tasks/summary") && url.searchParams.get("days") !== "1";
  });
  await page.goto("/");
  expect(new URL((await asked).url()).searchParams.get("kind")).toBe("bulk,single");
});
