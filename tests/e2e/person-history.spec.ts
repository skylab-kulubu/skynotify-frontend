/**
 * Kişi geçmişi (skymail-yeni-tasarim 13): every mail to one address, from
 * `GET /recipients/history` (skynotify-backend #151, skynotify:mails:read).
 * The API records each read, so the screen asks only when the operator
 * searches. A row is a link to its mail's page (Posta takibi, the rewrite),
 * its send a link of its own. The box also takes a mail's id (a Message-ID
 * or its queue row id), found by `GET /mail_queue/{itemId}` (B-1). The mock
 * API answers as skynotify-backend does.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";

const menu = (page: Page) => page.getByRole("complementary", { name: "Gezinme" });
const box = (page: Page) => page.getByRole("searchbox", { name: "E-posta adresi" });
const list = (page: Page) => page.getByRole("table", { name: "Bu adrese giden postalar" });
const historyReads = (skynotify: MockSkyNotify) => skynotify.requests.filter((request) => request.path === "/recipients/history");

async function search(page: Page, address: string) {
  await box(page).fill(address);
  await page.getByRole("button", { name: "Ara", exact: true }).click();
}

function seed(skynotify: MockSkyNotify) {
  const bulletin = skynotify.addTemplate({ name: "Kasım bülteni", subject: "SKY LAB Kasım bülteni", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const code = skynotify.addTemplate({ name: "Giriş kodu", key: "keycloak.login-code", system: true, subject: "Giriş kodun", mainMode: "html", htmlContent: "<p>Kod 123456</p>", plainText: "Kod 123456" });
  const list = skynotify.addList({
    name: "GECEKODU üyeleri",
    recipients: [
      { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
      { full_name: "Ece Ak", email: "ece@ornek.com" },
    ],
  });
  const listSend = skynotify.addSend({ templateId: bulletin.id, listId: list });
  const codeSend = skynotify.addSend({ templateId: code.id, recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }] });
  skynotify.addSend({ templateId: code.id, recipients: [{ full_name: "Ali Veli", email: "ali@ornek.com" }] });
  return { listSend, codeSend };
}

test("a reader of the sends finds every mail to an address, newest first, each a press from its send", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { listSend } = seed(skynotify);

  await page.goto("/mail-tasks");
  await menu(page).getByRole("link", { name: "Kişi geçmişi" }).click();
  await expect(page).toHaveURL("/people");
  await expect(page.getByRole("heading", { name: "Kişi geçmişi", exact: true })).toBeVisible();
  // Nothing is asked before a search: every read is recorded.
  expect(historyReads(skynotify)).toHaveLength(0);

  // Not an address: said under the box, never asked about.
  await search(page, "ayse");
  await expect(page.getByText("Geçerli bir e-posta adresi yaz.")).toBeVisible();
  expect(historyReads(skynotify)).toHaveLength(0);

  // Any case: the address is compared whole and case-insensitively.
  await search(page, " AYSE@ornek.com ");
  await expect(list(page).getByRole("columnheader")).toHaveText(["Tarih", "Posta", "Durum", "Açılma", "Gönderim"]);
  // A header row and her two mails, newest first: the code, then the bulletin.
  await expect(list(page).getByRole("row")).toHaveCount(3);
  await expect(list(page).getByRole("row").nth(1)).toContainText("Giriş kodun");
  await expect(list(page).getByRole("row").nth(1)).toContainText("Sistem · işlem");
  await expect(list(page).getByRole("row").nth(2)).toContainText("SKY LAB Kasım bülteni");
  await expect(list(page).getByRole("row").nth(2)).toContainText("Toplu · duyuru");
  // One line over the list: who, the address, how many mails, the last one.
  await expect(page.getByText("Ayşe Yılmaz", { exact: true })).toBeVisible();
  await expect(page.getByText("2 posta", { exact: true })).toBeVisible();
  await expect(page.getByText(/^son posta /)).toBeVisible();
  await expect(page.getByText("ece@ornek.com")).toHaveCount(0);
  expect(historyReads(skynotify)).toHaveLength(1);

  // The bulletin's row opens its mail's page.
  await list(page).getByRole("link", { name: "SKY LAB Kasım bülteni: postanın takibi" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${listSend}/recipients/${listSend}-0`);
  await expect(page.getByRole("heading", { name: "Ayşe Yılmaz", level: 1 })).toBeVisible();

  // Back: the same address, asked about again.
  await page.goBack();
  await expect(box(page)).toHaveValue("AYSE@ornek.com");
  await expect(list(page).getByRole("row")).toHaveCount(3);
  expect(historyReads(skynotify)).toHaveLength(2);

  // Its send is a press away too, and back again keeps the search.
  await page.getByRole("button", { name: "SKY LAB Kasım bülteni: gönderimi aç" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${listSend}`);
  await page.goBack();
  await expect(box(page)).toHaveValue("AYSE@ornek.com");
  await expect(list(page).getByRole("row")).toHaveCount(3);
  expect(historyReads(skynotify)).toHaveLength(3);
  // The way-back flag leaves the address once used: a reload asks nothing.
  await expect(page).toHaveURL("/people");
  await page.reload();
  await expect(box(page)).toHaveValue("");
  await expect(list(page)).toHaveCount(0);
  expect(historyReads(skynotify)).toHaveLength(3);

  // From the menu: an empty box, nothing asked.
  await menu(page).getByRole("link", { name: "Özet" }).click();
  await expect(page).toHaveURL("/");
  await menu(page).getByRole("link", { name: "Kişi geçmişi" }).click();
  await expect(page).toHaveURL("/people");
  await expect(box(page)).toHaveValue("");
  await expect(list(page)).toHaveCount(0);
  expect(historyReads(skynotify)).toHaveLength(3);
});

test("the way-back flag gives nobody else the last search", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);

  await page.goto("/people");
  await search(page, "ayse@ornek.com");
  await expect(list(page).getByRole("row")).toHaveCount(3);
  expect(historyReads(skynotify)).toHaveLength(1);

  // Someone else on the same tab.
  await signIn("approver");
  await page.goto("/people?geri=1");
  await expect(page).toHaveURL("/people");
  await expect(box(page)).toHaveValue("");
  await expect(list(page)).toHaveCount(0);
  expect(historyReads(skynotify)).toHaveLength(1);
});

test("signing out forgets the tab's last search", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);
  const saved = () => page.evaluate(() => window.sessionStorage.getItem("notify.kisi-gecmisi"));

  await page.goto("/people");
  await search(page, "ayse@ornek.com");
  await expect(list(page).getByRole("row")).toHaveCount(3);
  expect(await saved()).not.toBeNull();

  await page.getByRole("button", { name: /^Hesap:/ }).click();
  // The sign-out ends at Keycloak, which the tests' browser never reaches.
  const leaving = page.waitForRequest((request) => request.url().startsWith("https://keycloak.e2e.invalid/"));
  await page.getByRole("menuitem", { name: "Çıkış yap" }).click();
  await leaving;
  await page.goto("/login");
  expect(await saved()).toBeNull();
});

test("a mail's content opens from its page, in the send page's window", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);

  await page.goto("/people");
  await search(page, "ayse@ornek.com");
  await list(page).getByRole("link", { name: "Giriş kodun: postanın takibi" }).click();
  await page.getByRole("button", { name: "Postayı gör" }).click();
  const dialog = page.getByRole("dialog", { name: "Gönderilen posta · Ayşe Yılmaz" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Düz metin" }).click();
  await expect(dialog.getByText("Kod 123456")).toBeVisible();
});

test("a mail's id opens its page straight away; an unknown one says so", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { codeSend } = seed(skynotify);
  const row = `${codeSend}-0`;

  await page.goto("/people");
  await expect(page.getByText("Her arama kayda geçer.")).toBeVisible();
  // A Message-ID as a mail client shows it.
  await search(page, `<${row}@notify.example.test>`);
  await expect(page).toHaveURL(`/mail-tasks/show/${codeSend}/recipients/${row}`);
  await expect(page.getByRole("heading", { name: "Ayşe Yılmaz", level: 1 })).toBeVisible();
  expect(historyReads(skynotify)).toHaveLength(0);

  // The bare queue row id, and one no mail has.
  await page.goto("/people");
  await search(page, row);
  await expect(page).toHaveURL(`/mail-tasks/show/${codeSend}/recipients/${row}`);
  await page.goto("/people");
  await search(page, "0f5b8a52-1c1d-4f7e-9d61-3a2b1c0d9e8f");
  await expect(page.getByText("Bu kimlikte posta yok.")).toBeVisible();
  await expect(page).toHaveURL("/people");

  // skylcn SearchInput's clear button (20×20, skylcn-ui's own part) is under WCAG 2.2's 24×24: reported to skylcn, left out here.
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude('button[aria-label="Aramayı temizle"]')
    .analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations.map((violation) => [violation.id, violation.nodes.map((node) => node.target)]))).toEqual([]);
});

for (const profile of ["yk", "dk"] as const) {
  test(`${profile} searches, opens a mail's page from its row and comes back to the same search`, async ({ page, skynotify, signIn }) => {
    await signIn(profile);
    const { codeSend } = seed(skynotify);
    await page.goto("/people");
    await search(page, "ayse@ornek.com");
    await expect(list(page).getByRole("row")).toHaveCount(3);
    const accessibility = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .exclude('button[aria-label="Aramayı temizle"]')
      .analyze();
    expect(accessibility.violations, JSON.stringify(accessibility.violations.map((violation) => [violation.id, violation.nodes.map((node) => node.target)]))).toEqual([]);

    await list(page).getByRole("link", { name: "Giriş kodun: postanın takibi" }).click();
    await expect(page).toHaveURL(`/mail-tasks/show/${codeSend}/recipients/${codeSend}-0`);
    await page.goBack();
    await expect(box(page)).toHaveValue("ayse@ornek.com");
    await expect(list(page).getByRole("row")).toHaveCount(3);
  });
}

test("a Leader has no Kişi geçmişi", async ({ page, skynotify, signIn }) => {
  await signIn("leader");
  seed(skynotify);
  await page.goto("/people");
  await expect(page.getByText("Bu sayfayı görme yetkin yok")).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Kişi geçmişi" })).toHaveCount(0);
  expect(historyReads(skynotify)).toHaveLength(0);
});

test("an address that reads like a mail's id is searched as an address when no mail has the id", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);
  await page.goto("/people");
  await search(page, "0f5b8a52-1c1d-4f7e-9d61-3a2b1c0d9e8f@ornek.com");
  await expect(page.getByText("Bu adrese giden posta yok.")).toBeVisible();
  expect(historyReads(skynotify)).toHaveLength(1);
});

test("a backend without the id route says the id search is not there", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { codeSend } = seed(skynotify);
  await page.route(`${E2E_API_URL}/mail_queue/**`, (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ code: "server.not_found", message: "not found", params: { original_code: 404, original_message: "Cannot GET /v1/mail_queue/x" } }),
    }),
  );
  await page.goto("/people");
  await search(page, `${codeSend}-0`);
  await expect(page.getByText("İleti kimliğiyle arama bu sunucuda yok; adresle ara.")).toBeVisible();
});

test("an address no mail went to says so", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);

  await page.goto("/people");
  await search(page, "kimse@ornek.com");
  await expect(page.getByText("Bu adrese giden posta yok.")).toBeVisible();
});

test("the API's refusals: an address it does not take under the box, a missing role on a card", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);
  let answer = { status: 400, code: "validation.error" };
  await page.route(`${E2E_API_URL}/recipients/history**`, (route) =>
    route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify({ code: answer.code, message: answer.code }) }),
  );

  await page.goto("/people");
  await search(page, "ayse@ornek.com");
  await expect(page.getByText("Geçerli bir e-posta adresi yaz.")).toBeVisible();
  // Typing again: the answer about the old address goes.
  await box(page).fill("ece@ornek.co");
  await expect(page.getByText("Geçerli bir e-posta adresi yaz.")).toHaveCount(0);

  answer = { status: 403, code: "server.forbidden" };
  await search(page, "ece@ornek.com");
  await expect(page.getByText("Kişi geçmişini görme yetkin yok.")).toBeVisible();

  // A mail's id the API refuses: the same card.
  await page.route(`${E2E_API_URL}/mail_queue/**`, (route) =>
    route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "server.forbidden", message: "forbidden" }) }),
  );
  await search(page, "0f5b8a52-1c1d-4f7e-9d61-3a2b1c0d9e8f");
  await expect(page.getByText("Kişi geçmişini görme yetkin yok.")).toBeVisible();
});

test("one who does not read the sends has no Kişi geçmişi", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seed(skynotify);

  await page.goto("/templates");
  await expect(menu(page).getByRole("link", { name: "Şablonlar" })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Kişi geçmişi" })).toHaveCount(0);
  await page.goto("/people");
  await expect(page.getByText("Bu sayfayı görme yetkin yok")).toBeVisible();
  expect(historyReads(skynotify)).toHaveLength(0);
});

test("a send's recipient row leads to their mail, the address never in the address bar", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { codeSend } = seed(skynotify);
  const addresses: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) addresses.push(frame.url());
  });
  await page.goto(`/mail-tasks/show/${codeSend}`);
  await page.getByRole("table", { name: "Alıcılar" }).getByRole("link", { name: "Ayşe Yılmaz" }).click();
  await expect(page).toHaveURL(new RegExp(`/mail-tasks/show/${codeSend}/recipients/`));
  expect(addresses.some((url) => url.includes("ayse"))).toBe(false);
});

// The recipient's Kişi geçmişi now opens from their mail (Posta takibi, rewrite ticket 19): until that page is in, this waits.
test("a send's recipient opens Kişi geçmişi searched, the address never in the address bar", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { codeSend } = seed(skynotify);
  const addresses: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) addresses.push(frame.url());
  });

  // The recipient's row leads to their mail (Posta takibi), and Kişi geçmişi opens from there.
  await page.goto(`/mail-tasks/show/${codeSend}`);
  await page.getByRole("table", { name: "Alıcılar" }).getByRole("link", { name: "Ayşe Yılmaz" }).click();
  await expect(page).toHaveURL(new RegExp(`/mail-tasks/show/${codeSend}/recipients/`));
  const actions = page.getByRole("toolbar", { name: "Postanın işlemleri" });
  await actions.getByRole("button", { name: "Kişi geçmişi" }).click();

  await expect(page).toHaveURL("/people");
  await expect(box(page)).toHaveValue("ayse@ornek.com");
  await expect(list(page).getByRole("row")).toHaveCount(3);
  expect(historyReads(skynotify)).toHaveLength(1);
  expect(addresses.some((url) => url.includes("ayse"))).toBe(false);
});

const bounce = {
  id: "s1",
  address: "kayip@ornek.com",
  reason: "bounce",
  stream: "all",
  source: "dsn",
  reason_code: "5.1.1",
  count: 2,
  first_seen: "2026-11-20T09:00:00Z",
  last_seen: "2026-11-24T09:00:00Z",
  exempt_flagged_at: null,
};

async function mockSuppressions(page: Page) {
  await page.route(`${E2E_API_URL}/suppressions**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/suppressions/bounces")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ days: 30, sent: 0, hard: 0, soft: 0, delay: 0, hard_rate: 0, reader: [] }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "X-Total-Count": "1" }, body: JSON.stringify([bounce]) });
  });
}

test("an Engellenen adresler row opens Kişi geçmişi for a reader of the sends only", async ({ page, skynotify, signIn }) => {
  seed(skynotify);
  await signIn("bounceKeeper");
  await mockSuppressions(page);
  await page.goto("/suppressions");
  await expect(page.getByRole("button", { name: "kayip@ornek.com engelini kaldır" })).toBeVisible();
  await expect(page.getByRole("button", { name: "kayip@ornek.com: kişi geçmişi" })).toHaveCount(0);

  await signIn("bounceReader");
  await page.goto("/suppressions");
  await page.getByRole("button", { name: "kayip@ornek.com: kişi geçmişi" }).click();
  await expect(page).toHaveURL("/people");
  await expect(box(page)).toHaveValue("kayip@ornek.com");
  await expect(page.getByText("Bu adrese giden posta yok.")).toBeVisible();
  expect(historyReads(skynotify)).toHaveLength(1);
});
