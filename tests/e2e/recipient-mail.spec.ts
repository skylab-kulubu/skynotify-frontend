/**
 * Posta takibi: one recipient's mail of a send on its own page,
 * /mail-tasks/show/{id}/recipients/{row}. Left, what happened to it, oldest
 * first; right, its delivery, tracking, content and Message-ID. The mock
 * answers `GET /mail_tasks/{id}/queue/{itemId}` as skynotify-backend does. A
 * click shows only on one of the mail's own buttons, by its name: a click on
 * the frame's link, or one from a backend that does not name the buttons, is
 * not shown. Whatever the send's recipient row opened to before is on this
 * page.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify, TrackingFixture } from "./fixtures/mock-api";

const LIST = "GECEKODU katılımcıları";
const PEOPLE = [
  { full_name: "Ali Can", email: "ali.can@example.test" },
  { full_name: "Ayşe Yılmaz", email: "ayse@example.test" },
  { full_name: "Deniz Kaya", email: "deniz@example.test" },
];

const READ = { id: 11, position: 0, url: "https://yildizskylab.com/haber/eylul-bulteni", label: "Haberi oku", label_source: "text", role: "content" };
const READ_AGAIN = { id: 14, position: 3, url: "https://yildizskylab.com/haber/eylul-bulteni", label: "Haberi oku", label_source: "text", role: "content" };
const EVENT = { id: 12, position: 1, url: "https://yildizskylab.com/etkinlik/gecekodu?ref=bulten", label: "Etkinlik sayfası", label_source: "text", role: "content" };
const FRAME = { id: 13, position: 2, url: "https://yildizskylab.com/kvkk", label: "KVKK", label_source: "text", role: "system" };

const TRACKING: TrackingFixture = {
  summary: {
    retained: false,
    report: {
      tracked_recipients: 2,
      untracked_by_reason: { no_account: 1 },
      unique_opens: 1,
      unique_likely_human_opens: 1,
      automated_only_recipients: 0,
      unique_clickers: 1,
      clicks_by_link: [
        { ...READ, clicks: 1, unique_clickers: 1 },
        { ...EVENT, clicks: 1, unique_clickers: 1 },
        { ...FRAME, clicks: 1, unique_clickers: 1 },
        { ...READ_AGAIN, clicks: 0, unique_clickers: 0 },
      ],
    },
  },
  recipients: [],
};

function seed(skynotify: MockSkyNotify) {
  const template = skynotify.addTemplate({
    name: "Eylül bülteni",
    key: "news.bulletin",
    subject: "Eylül bülteni",
    mainMode: "html",
    html: "<p>Merhaba {{.FullName}}</p>",
    htmlContent: "<p>Merhaba {{.FullName}}</p>",
    plainText: "Merhaba {{.FullName}}",
  });
  const list = skynotify.addList({ name: LIST, recipients: PEOPLE });
  const send = skynotify.addSend({ templateId: template.id, listId: list, createdAt: "2026-09-20T09:15:00Z" });
  skynotify.trackSend(send, TRACKING);
  // Ali Can: opened (once automatically), clicked two buttons and the frame's KVKK link; a DK opened the content.
  skynotify.setRecipient(`${send}-0`, {
    sent_at: "2026-09-20T09:15:40Z",
    queued_at: "2026-09-20T09:15:01Z",
    content_expires_at: "2026-12-19T09:15:00Z",
    events: [
      { kind: "queued", at: "2026-09-20T09:15:01Z" },
      { kind: "sent", at: "2026-09-20T09:15:40Z" },
      { kind: "open", at: "2026-09-20T09:15:52Z", source_class: "apple_proxy_likely", automated_likely: true },
      { kind: "open", at: "2026-09-20T12:05:10Z", source_class: "browser", automated_likely: false },
      { kind: "click", at: "2026-09-20T12:06:02Z", source_class: "browser", automated_likely: false, link: READ },
      { kind: "click", at: "2026-09-20T12:06:40Z", source_class: "browser", automated_likely: false, link: FRAME },
      { kind: "click", at: "2026-09-20T12:07:30Z", source_class: "browser", automated_likely: false, link: EVENT },
      { kind: "open", at: "2026-09-21T08:40:00Z", source_class: "mail_client", automated_likely: false },
      { kind: "content_viewed", at: "2026-09-22T10:00:00Z", actor: { sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", name: "Zeynep Arslan" }, masked_by: "none" },
    ],
  });
  // Ayşe Yılmaz: the address does not exist; it bounced and was suppressed.
  skynotify.setRecipient(`${send}-1`, {
    attempts: 2,
    manual_retries: 1,
    sent_at: "2026-09-20T09:15:20Z",
    undelivered: true,
    tracked: true,
    events: [
      { kind: "queued", at: "2026-09-20T09:15:01Z" },
      { kind: "sent", at: "2026-09-20T09:15:20Z" },
      { kind: "bounced", at: "2026-09-20T09:16:05Z", bounce_kind: "hard", status: "5.1.1", smtp_code: 550, source: "dsn", recipient_matched: true },
      { kind: "suppressed", at: "2026-09-20T09:16:05Z", source: "dsn", reason_code: "5.1.1" },
    ],
  });
  // Deniz Kaya: no account, so not tracked.
  skynotify.setRecipient(`${send}-2`, { tracked: false, tracking_skip_reason: "no_account" });
  return { send, row: (index: number) => `${send}-${index}` };
}

const mailPath = (send: string, row: string) => `/mail-tasks/show/${send}/recipients/${row}`;
const events = (page: Page) => page.getByRole("region", { name: "Olaylar" });
const details = (page: Page) => page.getByRole("complementary", { name: "Postanın ayrıntıları" });

test.describe("Posta takibi", () => {
  test("YK reads an opened, clicked mail: its events, delivery, tracking, content and Message-ID", async ({ page, skynotify, signIn, linkTo }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    await page.goto(mailPath(send, row(0)));

    await expect(page.getByRole("heading", { name: "Ali Can", level: 1 })).toBeVisible();
    await expect(page.getByText("Ulaştı", { exact: true })).toBeVisible();
    await expect(page.getByText(/ali\.can@example\.test · /)).toBeVisible();
    await expect(page.getByRole("link", { name: "Eylül bülteni" })).toHaveAttribute("href", linkTo(`/mail-tasks/show/${send}`));
    await expect(page.getByText(LIST, { exact: false }).first()).toBeVisible();

    const timeline = events(page);
    // The mail has "Haberi oku" twice, to the same page: the send's button list tells them apart.
    for (const title of ["Sıraya alındı", "Gönderildi", "Otomatik açılma", "Tıkladı: Haberi oku · üstte", "Tıkladı: Etkinlik sayfası"]) {
      await expect(timeline.getByText(title, { exact: true })).toBeVisible();
    }
    await expect(timeline.getByText("Açıldı", { exact: true })).toHaveCount(2);
    await expect(timeline.getByText("Apple Mail gizlilik koruması")).toBeVisible();
    await expect(timeline.getByText("Tarayıcı", { exact: true })).toBeVisible();
    await expect(timeline.getByText("Posta uygulaması")).toBeVisible();
    await expect(timeline.getByText("yildizskylab.com/haber/eylul-bulteni")).toBeVisible();
    // The frame's KVKK link is no button: its click is not shown, nor is any placeholder.
    await expect(page.getByText(/KVKK|bağlantı \d|\d\. bağlantı|Bilinmeyen bağlantı/)).toHaveCount(0);
    // A YK holds no audit:read: the content's opener is not theirs to see.
    await expect(page.getByText(/İçeriği açtı/)).toHaveCount(0);

    const aside = details(page);
    await expect(aside.getByText("2 insan olası · 1 otomatik")).toBeVisible();
    await expect(aside.getByText("Haberi oku · üstte, Etkinlik sayfası")).toBeVisible();
    await expect(aside.getByText("Gönderildiği gibi saklanıyor, 19 Ara 2026 12:15 tarihinde silinir.")).toBeVisible();
    await expect(aside.getByText(`<${row(0)}@notify.example.test>`)).toBeVisible();
    await expect(aside.getByRole("button", { name: "İleti kimliğini kopyala" })).toBeVisible();
    await expect(aside.getByText("Sıraya alındı")).toBeVisible();
    await expect(aside.getByText("Deneme")).toBeVisible();

    // Postayı gör: the mail as it went out.
    await page.getByRole("button", { name: "Postayı gör" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");

    const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
    expect(accessibility.violations.map((violation) => violation.id)).toEqual([]);
  });

  test("YK reads a bounced mail: the bounce with its codes and the suppression", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    await page.goto(mailPath(send, row(1)));

    await expect(page.getByRole("heading", { name: "Ayşe Yılmaz", level: 1 })).toBeVisible();
    await expect(page.getByText("Ulaşmadı", { exact: true })).toBeVisible();
    await expect(page.getByText("Geri döndü", { exact: true })).toBeVisible();
    const timeline = events(page);
    await expect(timeline.getByText("Geri döndü: adres yok")).toBeVisible();
    await expect(timeline.getByText("5.1.1 · SMTP 550")).toBeVisible();
    await expect(timeline.getByText("Adres engellendi")).toBeVisible();
    const aside = details(page);
    await expect(aside.getByText("2 · 1 kez elle")).toBeVisible();
    await expect(aside.getByText("Gönderildi, ama geri döndü: adres yok.")).toBeVisible();
    await expect(aside.getByText("Görülmedi", { exact: true })).toBeVisible();
  });

  test("a mail the recipient's server refused for a full mailbox did not reach them, and says so", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    skynotify.setRecipient(row(1), {
      sent_at: "2026-09-20T09:15:20Z",
      undelivered: true,
      undelivered_reason: "mailbox_full",
      events: [
        { kind: "queued", at: "2026-09-20T09:15:01Z" },
        { kind: "sent", at: "2026-09-20T09:15:20Z" },
        { kind: "bounced", at: "2026-09-20T09:16:05Z", bounce_kind: "soft", status: "5.2.2", smtp_code: 552, source: "dsn", recipient_matched: true },
      ],
    });
    await page.goto(mailPath(send, row(1)));

    await expect(page.getByText("Ulaşmadı", { exact: true })).toBeVisible();
    await expect(events(page).getByText("Posta sunucumuzdan çıktı.")).toBeVisible();
    await expect(events(page).getByText("Geri döndü: posta kutusu dolu")).toBeVisible();
    await expect(details(page).getByText("Gönderildi, ama geri döndü: posta kutusu dolu.")).toBeVisible();
  });

  test("a mail refused while it was being sent never went: it did not come back", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    skynotify.setRecipient(row(1), {
      status: "failed",
      failure_class: "permanent",
      error: "550 5.1.1 <ayse@example.test>: Recipient address rejected: User unknown",
      sent_at: null,
      // The API's own word for both
      undelivered: true,
      events: [
        { kind: "queued", at: "2026-09-20T09:15:01Z" },
        { kind: "bounced", at: "2026-09-20T09:15:20Z", bounce_kind: "hard", status: "5.1.1", smtp_code: 550, source: "smtp", recipient_matched: true },
        { kind: "suppressed", at: "2026-09-20T09:15:20Z", source: "smtp", reason_code: "5.1.1" },
      ],
    });
    await page.goto(mailPath(send, row(1)));

    await expect(page.getByText("Ulaşmadı", { exact: true })).toBeVisible();
    await expect(events(page).getByText("Gönderilirken reddedildi", { exact: true })).toBeVisible();
    const aside = details(page);
    await expect(aside.getByText("Kalıcı ret")).toBeVisible();
    await expect(aside.getByText(/550 5\.1\.1 <ayse@example\.test>: Recipient address rejected/)).toBeVisible();
    await expect(page.getByText(/eri döndü/)).toHaveCount(0);
  });

  test("an untracked recipient's mail says why, with no open or click line", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    await page.goto(mailPath(send, row(2)));

    await expect(page.getByRole("heading", { name: "Deniz Kaya", level: 1 })).toBeVisible();
    await expect(details(page).getByText("Takip edilmedi: Hesabı yok")).toBeVisible();
    await expect(page.getByText(/^Açılma$|^Tıkladığı$|Açıldı|Tıkladı/)).toHaveCount(0);
  });

  test("a mail whose content was deleted says so and has no Postayı gör", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    skynotify.setRecipient(row(2), { tracked: false, tracking_skip_reason: "no_account", content: "expired", content_expires_at: null });
    await page.goto(mailPath(send, row(2)));

    await expect(details(page).getByText("İçerik silindi: saklama süresi doldu.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Postayı gör" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Kişi geçmişi" })).toBeVisible();
  });

  test("a code mail of the time content was not kept says so", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const template = skynotify.addTemplate({ name: "Giriş kodu", key: "auth.login-code", subject: "Kod", mainMode: "html", html: "<p>x</p>", htmlContent: "<p>x</p>", plainText: "x" });
    const send = skynotify.addSend({ templateId: template.id, recipients: [PEOPLE[0]], cleared: true });
    await page.goto(mailPath(send, `${send}-0`));

    await expect(details(page).getByText(/^İçerik saklanmadı/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Postayı gör" })).toHaveCount(0);
  });

  test("a backend without the route shows one card and no made-up event", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    // skynotify-backend before B-1 (or with it taken back): Fiber's own 404 for the route.
    await page.route(new RegExp(`^${E2E_API_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/mail_tasks/[^/]+/queue/[^/]+$`), (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ code: "server.not_found", message: "The requested resource was not found.", params: { original_code: 404, original_message: `Cannot GET /v1/mail_tasks/${send}/queue/${row(0)}` } }),
      }),
    );
    await page.goto(mailPath(send, row(0)));

    await expect(page.getByRole("heading", { name: "Postanın olayları okunamadı" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tekrar dene" })).toBeVisible();
    await expect(page.getByText(/Sıraya alındı|Gönderildi|Açıldı|Tıkladı/)).toHaveCount(0);
    await page.getByRole("button", { name: "Gönderime dön" }).click();
    await expect(page).toHaveURL(new RegExp(`/mail-tasks/show/${send}$`));
  });

  test("a row not in the send is Posta bulunamadı", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send } = seed(skynotify);
    await page.goto(mailPath(send, `${send}-9`));
    await expect(page.getByRole("heading", { name: "Posta bulunamadı" })).toBeVisible();
  });

  test("DK reads the mail and also who opened its content", async ({ page, skynotify, signIn }) => {
    await signIn("dk");
    const { send, row } = seed(skynotify);
    await page.goto(mailPath(send, row(0)));

    await expect(events(page).getByText("İçeriği açtı: Zeynep Arslan")).toBeVisible();
    await expect(events(page).getByText("Tıkladı: Haberi oku · üstte")).toBeVisible();
  });

  test("Kişi geçmişi opens the recipient's history, the address kept off the link", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(mailPath(send, row(0)));
    await page.getByRole("toolbar", { name: "Postanın işlemleri" }).getByRole("button", { name: "Kişi geçmişi" }).click();
    await expect(page).toHaveURL("/people");
    expect(page.url()).not.toContain("example.test");
    await expect(page.getByRole("searchbox", { name: "E-posta adresi" })).toHaveValue("ali.can@example.test");
  });

  test("the way back to the send keeps its filter and page", async ({ page, skynotify, signIn, linkTo }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    await page.goto(`/mail-tasks/show/${send}?status=failed`);
    await page.goto(mailPath(send, row(1)));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/mail-tasks/show/${send}\\?status=failed$`));

    // The send's page keeps where its reader is (once its recipients are drawn); the page's link goes back there.
    await expect(page.getByRole("table", { name: "Alıcılar" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("skynotify:send-view"))).toBe(`/mail-tasks/show/${send}?status=failed`);
    await page.evaluate((href) => sessionStorage.setItem("skynotify:send-view", href), `/mail-tasks/show/${send}?status=failed&page=2`);
    await page.goto(mailPath(send, row(1)));
    await expect(page.getByRole("link", { name: "Eylül bülteni" })).toHaveAttribute("href", linkTo(`/mail-tasks/show/${send}?status=failed&page=2`));
  });

  for (const profile of ["leader", "individual"] as const) {
    test(`a sender without mails:read (${profile}) does not open the page, nor ask the API`, async ({ page, skynotify, signIn }) => {
      await signIn(profile);
      const { send, row } = seed(skynotify);
      await page.goto(mailPath(send, row(0)));
      await expect(page.getByRole("heading", { name: "Bu sayfayı görme yetkin yok" })).toBeVisible();
      await expect(page.getByText("Olaylar")).toHaveCount(0);
      expect(skynotify.requests.filter((request) => /^\/mail_tasks\/[^/]+\/queue\//.test(request.path))).toEqual([]);
    });
  }

  test("on a phone the events come first, the details under them, with no sideways scroll", async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    const { send, row } = seed(skynotify);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(mailPath(send, row(0)));

    const eventsTop = (await page.getByRole("heading", { name: "Olaylar" }).boundingBox())!.y;
    const deliveryTop = (await page.getByRole("heading", { name: "Teslim" }).boundingBox())!.y;
    expect(eventsTop).toBeLessThan(deliveryTop);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // An action that does not fit goes under "⋯" (how many fit depends on the font's width): Kişi geçmişi is a press or two away.
    const actions = page.getByRole("toolbar", { name: "Postanın işlemleri" });
    const button = actions.getByRole("button", { name: "Kişi geçmişi" });
    const more = actions.getByRole("button", { name: "Diğer eylemler" });
    await expect(button.or(more).first()).toBeVisible();
    // The row measures its buttons once the fonts are in: decide the path after that, not before a late font refolds it.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    if (await button.isVisible()) await button.click();
    else {
      await more.click();
      await page.getByRole("menuitem", { name: "Kişi geçmişi" }).click();
    }
    await expect(page).toHaveURL("/people");
  });
});
