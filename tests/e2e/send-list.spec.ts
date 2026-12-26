/**
 * The send list (Gönderimler): the sends people make open first, the mail
 * services send by themselves on the second tab, each with its count; a
 * search narrows both, as do the type, a date range and whose sends they are;
 * the order is newest first or another. The view lives in the address. The
 * mock API filters by skynotify-backend's `kind` (one value or several, comma
 * separated), `q`, `from`/`to`, `sent_by`, and orders by `_sort`/`_order` (B1).
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import type { MockSkyNotify } from "./fixtures/mock-api";

const rows = (page: Page) => page.getByRole("table", { name: "Gönderimler" }).getByRole("row");
const filtersButton = (page: Page) => page.getByRole("button", { name: /^Filtreler/ });
const chip = (page: Page, label: string) => page.getByRole("button", { name: `${label} filtresini kaldır` });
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
  await expect(page.getByRole("table", { name: "Gönderimler" }).getByRole("columnheader")).toHaveText(["Gönderim", "Kime", "Durum", "Teslim", "Tarih"]);

  await kindTab(page, /Otomatik postalar/).click();
  await expect(page).toHaveURL("/mail-tasks?kind=system");
  await expect(rows(page).filter({ hasText: "Giriş kodu" })).toHaveCount(2);
  await expect(rows(page).filter({ hasText: "Kasım bülteni" })).toHaveCount(0);

  const lists = skynotify.requests.filter((request) => request.method === "GET" && request.path === "/mail_tasks");
  expect(lists.length).toBeGreaterThan(0);
});

test("a paused send says so in the list and once on its page, and not that it goes out", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const template = skynotify.addTemplate({ name: "Atölye daveti", subject: "Atölye", mainMode: "html", htmlContent: "<p>x</p>", plainText: "x" });
  const list = skynotify.addList({ name: "GECEKODU üyeleri", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  const send = skynotify.addSend({ templateId: template.id, listId: list, status: "pending" });
  skynotify.pauseSend(send);
  await page.goto("/mail-tasks");
  const row = rows(page).filter({ hasText: "Atölye daveti" });
  await expect(row).toContainText("Duraklatıldı");
  await expect(row).not.toContainText("Gönderiliyor");
  await row.getByRole("link", { name: "Atölye daveti" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${send}`);
  const title = page.getByRole("heading", { level: 1 }).locator("..");
  await expect(title.getByText("Duraklatıldı")).toHaveCount(1);
  await expect(title.getByText("Gönderiliyor")).toHaveCount(0);
});

test("a send cancelled on the way says so in the list and once on its page", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const template = skynotify.addTemplate({ name: "Atölye daveti", subject: "Atölye", mainMode: "html", htmlContent: "<p>x</p>", plainText: "x" });
  const send = skynotify.addSend({ templateId: template.id, listId: skynotify.addList({ name: "GECEKODU üyeleri", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] }) });
  skynotify.cancelSend(send);
  await page.goto("/mail-tasks");
  const row = rows(page).filter({ hasText: "Atölye daveti" });
  await expect(row).toContainText("İptal edildi");
  await expect(row).not.toContainText("Gönderildi");
  await row.getByRole("link", { name: "Atölye daveti" }).click();
  const title = page.getByRole("heading", { level: 1 }).locator("..");
  await expect(title.getByText("İptal edildi")).toHaveCount(1);
  await expect(title.getByText("Gönderildi")).toHaveCount(0);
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

/** Three sends people made in November: a list send by the viewer, one to Ayşe and one more list send by someone else. */
function seedNovember(skynotify: MockSkyNotify) {
  const bulletin = skynotify.addTemplate({ name: "Kasım bülteni", subject: "SKY LAB Kasım bülteni", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const invite = skynotify.addTemplate({ name: "Atölye daveti", subject: "Atölye", mainMode: "html", htmlContent: "<p>Atölye</p>", plainText: "Atölye" });
  const list = skynotify.addList({ name: "GECEKODU üyeleri", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  const other = "4b2a0000-0000-4000-8000-0000000000aa";
  skynotify.addSend({ templateId: bulletin.id, listId: list, createdAt: "2026-11-10T09:00:00Z" });
  skynotify.addSend({ templateId: invite.id, recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }], sentBy: other, createdAt: "2026-11-20T09:00:00Z" });
  skynotify.addSend({ templateId: invite.id, listId: list, sentBy: other, createdAt: "2026-11-25T09:00:00Z" });
}

/** The next request for a page of the list (not the other tab's count, which asks for one row). */
async function nextPage(page: Page, act: () => Promise<void>): Promise<URLSearchParams> {
  const asked = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.endsWith("/mail_tasks") && url.searchParams.get("_end") !== "1";
  });
  await act();
  return new URL((await asked).url()).searchParams;
}

const filtersPanel = (page: Page) => page.getByRole("dialog", { name: "Filtreler" });

/** Closes the Filtreler panel and waits until it is gone (it fades out). */
async function closeFilters(page: Page) {
  // Esc closes it (spec §10).
  if (await filtersPanel(page).isVisible()) await page.keyboard.press("Escape");
  await expect(filtersPanel(page)).toBeHidden();
}

/** Picks an option in the Filtreler panel, opening it first when it is closed. */
async function choose(page: Page, select: string, option: string) {
  if (!(await filtersPanel(page).isVisible())) await filtersButton(page).click();
  await expect(filtersPanel(page)).toBeVisible();
  const box = page.getByRole("combobox", { name: select });
  await box.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("the type, whose sends and the order narrow the list, live in the address and clear at once", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seedNovember(skynotify);
  await page.goto("/mail-tasks");
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).nth(1)).toContainText("Atölye daveti");

  await choose(page, "Tür", "Tek kişiye");
  await expect(page).toHaveURL("/mail-tasks?kind=single");
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText("Ayşe Yılmaz");

  // Ayşe's send is someone else's: none of the viewer's own is to one person.
  const mine = await nextPage(page, () => choose(page, "Gönderen", "Benim gönderdiklerim"));
  await expect(page).toHaveURL("/mail-tasks?kind=single&mine=1");
  await expect(page.getByText("Süzgece uyan gönderim yok.")).toBeVisible();
  expect(mine.get("kind")).toBe("single");
  expect(mine.get("sent_by")).toBeTruthy();
  // Each filter that is on is a chip under the tool row, and the button counts them.
  await closeFilters(page);
  await expect(chip(page, "Tür: Tek kişiye")).toBeVisible();
  await expect(chip(page, "Benim gönderdiklerim")).toBeVisible();
  await expect(filtersButton(page)).toHaveAccessibleName("Filtreler (2)");

  // One chip takes its own filter off; Temizle, offered while two or more are on, takes them all.
  await chip(page, "Benim gönderdiklerim").click();
  await expect(page).toHaveURL("/mail-tasks?kind=single");
  await choose(page, "Gönderen", "Benim gönderdiklerim");
  await expect(page).toHaveURL("/mail-tasks?kind=single&mine=1");
  await closeFilters(page);
  await page.getByRole("button", { name: "Temizle" }).click();
  await expect(page).toHaveURL("/mail-tasks");
  await expect(rows(page)).toHaveCount(4);

  const oldest = await nextPage(page, () => choose(page, "Sıralama", "Eski önce"));
  await expect(page).toHaveURL("/mail-tasks?order=asc");
  await expect(rows(page).nth(1)).toContainText("Kasım bülteni");
  expect(oldest.get("_order")).toBe("asc");
  expect(oldest.get("_sort")).toBeNull();
  await closeFilters(page);
  await expect(chip(page, "Sıra: Eski önce")).toBeVisible();

  // The date column's header asks for the order too: pressed on oldest first, it goes back to newest first.
  await page.getByRole("table", { name: "Gönderimler" }).getByRole("columnheader", { name: "Tarih" }).getByRole("button").click();
  await expect(page).toHaveURL("/mail-tasks");
  await expect(rows(page).nth(1)).toContainText("Atölye daveti");

  const byRate = await nextPage(page, () => choose(page, "Sıralama", "Açılma oranı yüksek"));
  await expect(page).toHaveURL("/mail-tasks?sort=open_rate");
  expect(byRate.get("_sort")).toBe("open_rate");
  expect(byRate.get("_order")).toBeNull();
});

test("a date range from the address narrows the list and asks for the days", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seedNovember(skynotify);

  const asked = await nextPage(page, async () => {
    await page.goto("/mail-tasks?from=2026-11-15&to=2026-11-22");
  });
  expect(asked.get("from")).toBe("2026-11-15");
  expect(asked.get("to")).toBe("2026-11-22");
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText("Ayşe Yılmaz");
  await expect(chip(page, "Tarih: 15 Kas – 22 Kas")).toBeVisible();
  await filtersButton(page).click();
  await expect(page.getByRole("button", { name: /Tarih aralığı/ })).toContainText("15");
  await closeFilters(page);

  // The chip takes the range off.
  await chip(page, "Tarih: 15 Kas – 22 Kas").click();
  await expect(page).toHaveURL("/mail-tasks");
  await expect(rows(page)).toHaveCount(4);
});

test("one who reads the sends without lists:read opens the list from Kime too", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);
  await page.goto("/mail-tasks");

  // mails:read opens the lists' pages (#248, ticket 01): the name is a link to one.
  await rows(page).filter({ hasText: "GECEKODU üyeleri" }).getByRole("link", { name: "GECEKODU üyeleri" }).click();
  await expect(page.getByRole("heading", { name: "GECEKODU üyeleri", level: 1 })).toBeVisible();
});

test("YK presses the list in Kime to its page, and Kime's person to the send", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/mail-tasks");
  const listRow = rows(page).filter({ hasText: "GECEKODU üyeleri" });
  await listRow.getByRole("link", { name: "GECEKODU üyeleri" }).click();
  await expect(page).toHaveURL(/\/mailing-lists\/show\//);
  await expect(page.getByRole("heading", { name: "GECEKODU üyeleri", level: 1 })).toBeVisible();

  await page.goBack();
  // The person's name in Kime is not a link of its own: a press there lands on the row's link, which opens the send
  // (force: Playwright sees the row's link over the text, as a real pointer does).
  await rows(page).filter({ hasText: "ayse@ornek.com" }).getByText("Ayşe Yılmaz", { exact: true }).click({ force: true });
  await expect(page).toHaveURL(/\/mail-tasks\/show\//);
});

test("DK reads the list and every filter and has nothing to send from it", async ({ page, skynotify, signIn, linkTo }) => {
  await signIn("dk");
  seed(skynotify);
  await page.goto("/mail-tasks?status=failed");
  await expect(page.getByRole("group", { name: "Durum" }).getByRole("button", { name: "Sorunlu" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Süzgece uyan gönderim yok.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Yeni gönderim" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Haberden gönder" })).toHaveCount(0);

  await page.getByRole("group", { name: "Durum" }).getByRole("button", { name: "Tümü" }).click();
  await expect(page).toHaveURL("/mail-tasks");
  await expect(rows(page)).toHaveCount(3);
  // DK reads the lists and their pages open for DK: the list's name is a link.
  await expect(rows(page).filter({ hasText: "GECEKODU üyeleri" }).getByRole("link", { name: "GECEKODU üyeleri" })).toHaveAttribute("href", new RegExp(`^${linkTo("/mailing-lists/show/")}`));
});

test("YK sends from the header, and an empty list offers the first send", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await page.goto("/mail-tasks");
  await expect(page.getByText("Henüz gönderim yok.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button", { name: "Yeni gönderim" })).toHaveCount(2);
  await page.getByRole("main").getByRole("button", { name: "Yeni gönderim" }).last().click();
  await expect(page).toHaveURL("/mail-tasks/create");
});

test("a Leader cannot open the list, and it is not in their menu", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("leader");
  await page.goto("/mail-tasks");
  await expect(page.getByText("Bu sayfayı görme yetkin yok")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Gezinme" }).getByRole("link", { name: "Gönderimler" })).toHaveCount(0);
});

test("on a phone the Filtreler panel fits a 320 px screen", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/mail-tasks");
  await expect(rows(page)).toHaveCount(3);
  await filtersButton(page).click();
  const panel = page.getByRole("dialog", { name: "Filtreler" });
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 320).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("the list and its open Filtreler panel pass axe", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/mail-tasks?kind=bulk&mine=1");
  await expect(chip(page, "Benim gönderdiklerim")).toBeVisible();
  await filtersButton(page).click();
  await expect(page.getByRole("combobox", { name: "Sıralama" })).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
});

test("the Filtreler panel opens from the keyboard, Esc closes it and the focus returns to its button", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/mail-tasks");
  await expect(rows(page)).toHaveCount(3);
  await filtersButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Filtreler" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Filtreler" })).toBeHidden();
  await expect(filtersButton(page)).toBeFocused();
});

test("one who prepares a News send but reads no templates finds Haberden gönder in the header, and no send form", async ({ page, skynotify, signIn }) => {
  await signIn("newsPreparer");
  seed(skynotify);
  await page.goto("/mail-tasks");
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Yeni gönderim" })).toHaveCount(0);
  await page.getByRole("main").getByRole("button", { name: "Haberden gönder" }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/create\?source=news/);
});

test("who may open the send form finds News on Kime, not in the list's header", async ({ page, skynotify, signIn }) => {
  for (const profile of ["sender", "yk"] as const) {
    await signIn(profile);
    seed(skynotify);
    await page.goto("/mail-tasks");
    await expect(page.getByRole("main").getByRole("button", { name: "Yeni gönderim" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Haberden gönder" })).toHaveCount(0);
  }
});

test("a send to a club group says the group is Harici in Kime, as the list screens do", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const bulletin = skynotify.addTemplate({ name: "Kasım bülteni", subject: "Bülten", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const group = skynotify.addList({ name: "YK", source: "keycloak", groupPath: "/YK", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  const list = skynotify.addList({ name: "GECEKODU üyeleri", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  skynotify.addSend({ templateId: bulletin.id, listId: group });
  skynotify.addSend({ templateId: bulletin.id, listId: list });
  await page.goto("/mail-tasks");
  await expect(rows(page).filter({ hasText: "YK" }).getByText("Harici", { exact: true })).toBeVisible();
  await expect(rows(page).filter({ hasText: "GECEKODU üyeleri" }).getByText("Harici", { exact: true })).toHaveCount(0);
  // Its name still links to the group's list page, 24 px tall and wide even for a two-letter name.
  const link = rows(page).filter({ hasText: "YK" }).getByRole("link", { name: "YK", exact: true });
  const box = await link.boundingBox();
  // Whole pixels: where the row lies may make 24 into 23.99999
  expect(box && Math.round(box.width) >= 24 && Math.round(box.height) >= 24).toBe(true);

  // On a phone Kime goes under the name, the tag with it.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rows(page).getByText(/^YK \(Harici\) · /)).toBeVisible();
});

test("a send to a Forms form's respondents says so in Kime, and its page leads to the form's answers", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const free = skynotify.addTemplate({ name: "Serbest Gönderim", subject: "Duyuru", mainMode: "html", htmlContent: "<p>Duyuru</p>", plainText: "Duyuru" });
  const formId = "3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f607";
  const send = skynotify.addSend({
    templateId: free.id,
    recipients: [
      { full_name: "Ece Ak", email: "ece@ornek.com" },
      { full_name: "Ali Can", email: "ali@ornek.com" },
    ],
    form: { form_source_id: "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", form_id: formId, name: "GECEKODU başvuru formu", recipient_count: 2, prepared_at: "2026-09-20T08:30:00Z" },
  });
  await page.goto("/mail-tasks");
  const row = rows(page).filter({ hasText: "GECEKODU başvuru formu" });
  await expect(row.getByText("Forms", { exact: true })).toBeVisible();
  await expect(row.getByText("2 yanıtlayan")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rows(page).getByText(/^GECEKODU başvuru formu \(Forms\) · /)).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/mail-tasks/show/${send}`);
  const details = page.getByRole("region", { name: "Ayrıntılar" });
  await expect(details.getByText(/Forms · 2 yanıtlayan · hazırlandı/)).toBeVisible();
  const toForm = details.getByRole("link", { name: "Forma git" });
  await expect(toForm).toHaveAttribute("href", new RegExp(`/admin/forms/${formId}/responses$`));
  await expect(toForm).toHaveAttribute("target", "_blank");
});
