/**
 * A send's page in one: each role's actions in the header and none it may not
 * use, the recipients' rows as links to each person's mail (Posta takibi) by
 * mouse and keyboard, the filter and the page kept on the way back, the
 * Tıkladı column only for a mail with buttons the backend names (B-2), a News
 * send's version, its record's sends and "Eksik kalanlara gönder", and axe. Every person here is made up.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import type { MockSkyNotify, TrackingFixture } from "./fixtures/mock-api";
import { EXTRA_SEND_ID, NEWS_SEND_ID, NewsSourceSend } from "./fixtures/news-source-send";
import { RETRY_SEND_ID, RetrySend } from "./fixtures/retry-send";

const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Gönderim eylemleri" });
const rows = (page: Page) => page.getByRole("table", { name: "Alıcılar" }).getByRole("row");
const columns = (page: Page) => page.getByRole("table", { name: "Alıcılar" }).getByRole("columnheader");

async function waitingSend(page: Page, change?: (fixture: RetrySend) => void) {
  const fixture = new RetrySend();
  fixture.waiting();
  fixture.contentAccess = "available";
  change?.(fixture);
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}`);
  await expect(page.getByRole("heading", { name: "Aralık bülteni" })).toBeVisible();
  return fixture;
}

test("YK pauses, resumes and cancels a send, the cancel asked first, and opens its first mail", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const fixture = await waitingSend(page);

  await expect(toolbar(page).getByRole("button")).toHaveText(["Postayı gör", "Başarısızları yeniden dene (2)", "Duraklat", "İptal et", "Çoğalt"]);
  await toolbar(page).getByRole("button", { name: "Duraklat" }).click();
  await expect(page.getByText(/tarihinde duraklatıldı\. Bekleyen alıcılara posta gitmiyor/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 }).locator("..").getByText("Duraklatıldı")).toBeVisible();
  await toolbar(page).getByRole("button", { name: "Sürdür" }).click();
  await expect(toolbar(page).getByRole("button", { name: "Duraklat" })).toBeVisible();

  await toolbar(page).getByRole("button", { name: "İptal et" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Gönderim iptal edilsin mi?" });
  await expect(confirm).toContainText("Bekleyen 3 alıcıya posta gitmeyecek.");
  await confirm.getByRole("button", { name: "Gönderimi iptal et" }).click();
  await expect(page.getByText(/tarihinde iptal edildi\. Bekleyen 3 alıcıya gönderilmedi\./)).toBeVisible();
  await expect(toolbar(page).getByRole("button", { name: /Duraklat|Sürdür|İptal et/ })).toHaveCount(0);
  // The rows are read again: the waiting ones were cancelled.
  await expect(rows(page).filter({ hasText: "Deneme İki" })).toContainText("Gönderilmedi");
  await expect(rows(page).filter({ hasText: "Sırada" })).toHaveCount(0);
  expect(fixture.controls).toEqual(["pause", "resume", "cancel"]);
});

test("ADMIN retries the failures but is offered no mails that may have gone out", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("adminGroup");
  await waitingSend(page);
  await toolbar(page).getByRole("button", { name: "Başarısızları yeniden dene (2)" }).click();
  const dialog = page.getByRole("dialog", { name: "Başarısızlar yeniden denensin mi?" });
  await expect(dialog).toContainText("2 alıcıya yeniden denenecek.");
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
});

test("mail that came back is among who was not reached, and its row says why", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const fixture = new RetrySend();
  fixture.comesBack(1, "mailbox_full");
  fixture.comesBack(2, "refused");
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}`);

  const row = (name: string) => rows(page).filter({ hasText: name });
  await expect(row("Deneme Bir")).toContainText("Ulaştı");
  await expect(row("Deneme İki")).toContainText("Ulaşmadı");
  await expect(row("Deneme İki")).toContainText("Posta kutusu dolu");
  await expect(page.getByRole("region", { name: "Teslim" })).toContainText("2 geri döndü");

  await page.getByRole("group", { name: "Gösterilen alıcılar" }).getByRole("button", { name: /^Ulaşmayan/ }).click();
  await expect(row("Deneme Bir")).toHaveCount(0);
  await expect(row("Deneme Üç")).toContainText("Alıcının sunucusu reddetti");
});

test("one who sends to lists controls their own send only", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("sender");
  await waitingSend(page);
  await expect(toolbar(page).getByRole("button")).toHaveText(["Postayı gör", "Başarısızları yeniden dene (2)", "Duraklat", "İptal et", "Çoğalt"]);

  await waitingSend(page, (fixture) => {
    fixture.sentBy = "0c9e4f6a-1b2d-4c3e-8f7a-9d0e1f2a3b4c";
  });
  await expect(toolbar(page).getByRole("button")).toHaveText(["Postayı gör", "Çoğalt"]);
  await expect(page.getByRole("button", { name: /Duraklat|İptal et|yeniden dene/ })).toHaveCount(0);
});

test("DK reads everything and has no action but the mail itself", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("dk");
  await waitingSend(page);
  await expect(toolbar(page).getByRole("button")).toHaveText(["Postayı gör"]);
  await expect(rows(page).filter({ hasText: "Deneme Sekiz" })).toContainText("Kalıcı ret");
  await expect(page.getByRole("region", { name: "Teslim" })).toContainText("1 gitmiş olabilir");
  await expect(page.getByRole("region", { name: "Geçmiş" }).getByRole("listitem")).toHaveCount(3);
});

test("a row leads to the person's mail by mouse and by keyboard, and the way back keeps the filter", async ({ page, skynotify, signIn, linkTo }) => {
  void skynotify;
  await signIn("yk");
  await waitingSend(page);

  await page.getByRole("group", { name: "Gösterilen alıcılar" }).getByRole("button", { name: /^Ulaşmayan/ }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${RETRY_SEND_ID}?status=failed`);
  await expect(rows(page)).toHaveCount(1 + 5);

  // The suppressed address was never tried: it has its own filter, and is no part of Ulaşmayan.
  const filters = page.getByRole("group", { name: "Gösterilen alıcılar" });
  await expect(filters.getByRole("button", { name: /^Ulaşmayan/ })).toContainText("5");
  await filters.getByRole("button", { name: /^Gönderilmeyen/ }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${RETRY_SEND_ID}?status=skipped`);
  await expect(rows(page)).toHaveCount(1 + 1);
  await expect(rows(page).filter({ hasText: "Deneme Dokuz" })).toContainText("Gönderilmedi");
  await filters.getByRole("button", { name: /^Ulaşmayan/ }).click();
  await expect(rows(page)).toHaveCount(1 + 5);

  const link = rows(page).filter({ hasText: "Deneme Beş" }).getByRole("link", { name: "Deneme Beş" });
  await expect(link).toHaveAttribute("href", linkTo(`/mail-tasks/show/${RETRY_SEND_ID}/recipients/${RETRY_SEND_ID}-4`));
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/mail-tasks/show/${RETRY_SEND_ID}/recipients/${RETRY_SEND_ID}-4`);

  await page.goBack();
  await expect(page).toHaveURL(`/mail-tasks/show/${RETRY_SEND_ID}?status=failed`);
  // Posta takibi's own way back keeps the filter too (this fixture's row has no B-1 answer: "Posta bulunamadı").
  await link.click();
  await page.getByRole("button", { name: "Gönderime dön" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${RETRY_SEND_ID}?status=failed`);
  await expect(page.getByRole("group", { name: "Gösterilen alıcılar" }).getByRole("button", { name: /^Ulaşmayan/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(1 + 5);

  // Sırada is a filter of its own; an older link's Gönderilen still filters.
  await page.getByRole("group", { name: "Gösterilen alıcılar" }).getByRole("button", { name: /^Sırada/ }).click();
  await expect(rows(page)).toHaveCount(1 + 3);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}?status=sent`);
  await expect(page.getByRole("group", { name: "Gösterilen alıcılar" }).getByRole("button", { name: /^Gönderilen/ })).toBeVisible();
  await expect(rows(page)).toHaveCount(1 + 1);
});

// ---------------------------------------------------------------------------
// Tıkladı: only for the mail's own buttons, named by the backend (B-2)

const NEWS = "https://yildizskylab.com/haber/eylul-bulteni";
const EVENT = "https://yildizskylab.com/etkinlik/gecekodu";
const FRAME = { url: "https://yildizskylab.com", label: "SKY LAB", label_source: "text", role: "system" };

function tracked(skynotify: MockSkyNotify, links: Record<string, unknown>[]): string {
  const { id: templateId } = skynotify.addTemplate({ name: "Eylül bülteni", subject: "Eylül", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>Eylül</p>", plainText: "Eylül" });
  const people = [
    { full_name: "Ali Can", email: "ali.can@example.test" },
    { full_name: "Ece Ak", email: "ece.ak@example.test" },
  ];
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: people });
  const id = skynotify.addSend({ templateId, listId });
  const fixture: TrackingFixture = {
    summary: {
      retained: false,
      report: {
        tracked_recipients: 2,
        untracked_by_reason: {},
        unique_opens: 1,
        unique_likely_human_opens: 1,
        automated_only_recipients: 0,
        unique_clickers: 1,
        clicks_by_link: links.map((link, index) => ({ id: 21 + index, position: index, clicks: 1, unique_clickers: 1, ...link })),
        series: [],
      },
    },
    recipients: people.map((person, index) => ({
      id: `q-${person.email}`,
      recipient_sub: null,
      recipient_full_name: person.full_name,
      recipient_email: person.email,
      tracked: true,
      tracking_skip_reason: null,
      first_open_at: index === 0 ? "2026-09-20T09:05:00Z" : null,
      first_likely_human_open_at: index === 0 ? "2026-09-20T09:05:00Z" : null,
      likely_human_open_source: index === 0 ? "open" : null,
      open_count: index === 0 ? 1 : 0,
      last_clicked_at: index === 0 ? "2026-09-20T09:10:00Z" : null,
      automated_only: false,
      source_classes: index === 0 ? ["browser"] : [],
      clicked_links: index === 0 ? links.map((_, at) => ({ link_id: 21 + at, clicks: 1, last_clicked_at: "2026-09-20T09:10:00Z" })) : [],
    })),
  };
  skynotify.trackSend(id, fixture);
  return id;
}

test("a mail with buttons the backend names has a Tıkladı column that says which, by their text", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = tracked(skynotify, [
    FRAME,
    { url: NEWS, label: "Haberi oku", label_source: "text", role: "content" },
    { url: EVENT, label: "Etkinlik sayfası", label_source: "text", role: "content" },
  ]);
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(columns(page)).toHaveText(["Kişi", "Durum", "Açtı", "Tıkladı"]);
  await expect(rows(page).filter({ hasText: "Ali Can" })).toContainText("Haberi oku, Etkinlik sayfası");
  await expect(rows(page).filter({ hasText: "Ali Can" })).not.toContainText("SKY LAB");
  await expect(page.getByRole("table", { name: "Alıcılar" })).not.toContainText(/\d+\. bağlantı|Bağlantı \d|Bilinmeyen bağlantı/);

  await expect(page.getByRole("heading", { name: "Eylül bülteni" })).toBeVisible();
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("iframe")
    .analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
});

test("a mail whose only links are the frame's has no Tıkladı column", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = tracked(skynotify, [FRAME]);
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(columns(page)).toHaveText(["Kişi", "Durum", "Açtı"]);
});

test("a backend that does not name the links (before B-2) gives no Tıkladı column either", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = tracked(skynotify, [{ url: NEWS }, { url: EVENT }]);
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(columns(page)).toHaveText(["Kişi", "Durum", "Açtı"]);
  await expect(page.getByRole("table", { name: "Alıcılar" })).not.toContainText(/\d+\. bağlantı/);
});

test("a send with failures passes axe's WCAG 2.2 AA checks, its actions and dialogs included", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await waitingSend(page);
  const analyze = () =>
    new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  const page1 = await analyze();
  expect(page1.violations, JSON.stringify(page1.violations, null, 2)).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toolbar(page).getByRole("button", { name: "Diğer eylemler" })).toBeVisible();
  const phone = await analyze();
  expect(phone.violations, JSON.stringify(phone.violations, null, 2)).toEqual([]);
});

// ---------------------------------------------------------------------------
// A News send: its record and version, the record's sends, Eksik kalanlara gönder

const details = (page: Page) => page.getByRole("region", { name: "Ayrıntılar" });
const newsSends = (page: Page) => page.getByRole("region", { name: "Haberin gönderimleri" });
const resend = (page: Page) => toolbar(page).getByRole("button", { name: "Eksik kalanlara gönder" });
const resendDialog = (page: Page) => page.getByRole("dialog", { name: "Eksik kalanlara gönderilsin mi?" });

async function newsSend(page: Page, change?: (fixture: NewsSourceSend) => void) {
  const fixture = new NewsSourceSend();
  change?.(fixture);
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${NEWS_SEND_ID}`);
  await expect(details(page)).toContainText("v3 gönderildi");
  return fixture;
}

test("a News send tells its record and version, and YK sends it to who missed it, landing on the extra send", async ({ page, skynotify, signIn, linkTo }) => {
  void skynotify;
  await signIn("yk");
  const fixture = await newsSend(page);

  await expect(details(page)).toContainText("Bahar kayıtları açıldı");
  await expect(details(page)).toContainText("v3 gönderildi · kayıt şimdi v4");
  // Who it was for, not the first recipient the API gives as its audience.
  await expect(details(page)).toContainText(/Kime\s*Kayıtlı herkes/);
  await expect(page.getByText("Deneme Bir")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Teslim" })).toContainText("2 kalıcı ret");
  // The record's only send: nothing to list.
  await expect(newsSends(page)).toHaveCount(0);

  await resend(page).click();
  await expect(resendDialog(page)).toContainText("Haberi hiç almamış olanlara gider.");
  await expect(resendDialog(page)).toContainText("Kayıt şimdi v4. Giden sürüm: v3.");
  await resendDialog(page).getByRole("button", { name: "Gönder" }).click();

  await expect(page).toHaveURL(`/mail-tasks/show/${EXTRA_SEND_ID}`);
  await expect(page.getByText("Eksik kalan 3 alıcı sıraya alındı.")).toBeVisible();
  await expect(resendDialog(page)).toHaveCount(0);
  expect(fixture.resends).toEqual([{ id: NEWS_SEND_ID, body: null }]);

  // The extra send is still going out: it leads to the first one, and offers no other.
  await expect(details(page).getByRole("link", { name: "İlk gönderime git" })).toHaveAttribute("href", linkTo(`/mail-tasks/show/${NEWS_SEND_ID}`));
  await expect(newsSends(page).getByRole("listitem")).toHaveCount(2);
  await expect(newsSends(page).getByRole("listitem").first()).toContainText("Ek");
  await expect(newsSends(page).getByRole("listitem").first()).toContainText("bu gönderim");
  await expect(resend(page)).toHaveCount(0);
  await expect(toolbar(page).getByRole("button", { name: "Duraklat" })).toBeVisible();

  await newsSends(page).getByRole("link", { name: "Kayıtlı herkes" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${NEWS_SEND_ID}`);
  await expect(resend(page)).toBeVisible();
});

test("ADMIN sends to who missed it too; who may not send News reads the same page without the action", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("adminGroup");
  await newsSend(page);
  await expect(resend(page)).toBeVisible();

  for (const profile of ["dk", "watcher", "newsPreparer", "sender", "approver"] as const) {
    await signIn(profile);
    await newsSend(page);
    await expect(details(page)).toContainText("v3 gönderildi · kayıt şimdi v4");
    await expect(page.getByText("Eksik kalanlara gönder")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Diğer eylemler" })).toHaveCount(0);
  }
});

test("a send still going out, paused or emptied of its content is not sent to who missed it; a cancelled one is", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const waiting = { pending: 5, processing: 0, sent: 35, failed: 2 };
  await newsSend(page, (fixture) => {
    fixture.first.counts = waiting;
  });
  await expect(toolbar(page).getByRole("button", { name: "Duraklat" })).toBeVisible();
  await expect(resend(page)).toHaveCount(0);

  await newsSend(page, (fixture) => {
    fixture.first.counts = waiting;
    fixture.first.paused = true;
  });
  await expect(toolbar(page).getByRole("button", { name: "Sürdür" })).toBeVisible();
  await expect(resend(page)).toHaveCount(0);

  await newsSend(page, (fixture) => {
    fixture.contentAccess = "expired";
  });
  await expect(details(page)).toContainText("bahar-kayitlari");
  await expect(page.getByText("Eksik kalanlara gönder")).toHaveCount(0);

  await newsSend(page, (fixture) => {
    fixture.first.cancelled = true;
  });
  await expect(page.getByRole("region", { name: "Teslim" })).toContainText("2 iptal");
  await expect(resend(page)).toBeVisible();
});

test("the dialog says what may surprise, and why the extra send was refused", async ({ page, skynotify, signIn, linkTo }) => {
  void skynotify;
  await signIn("yk");
  const fixture = await newsSend(page, (value) => {
    value.current = { version: null, state: "not_published" };
    value.retryable = 1;
    value.audience = { type: "teams", teams: ["/UYELER/YAZILIM/WEBLAB", "/UYELER/YAZILIM/AIRLAB"] };
  });
  await expect(details(page)).toContainText("v3 gönderildi · kayıt yayında değil");
  await expect(details(page)).toContainText(/Kime\s*WEBLAB, AIRLAB/);

  fixture.refusal = { status: 409, code: "news_send.resend_open", params: { task_id: EXTRA_SEND_ID } };
  await resend(page).click();
  await expect(resendDialog(page)).toContainText("Kayıt artık yayında değil. Giden sürüm: v3.");
  await expect(resendDialog(page)).toContainText("Başarısız 1 alıcı dahil değil; onları yeniden dene.");
  const confirm = resendDialog(page).getByRole("button", { name: "Gönder" });
  await confirm.click();
  await expect(resendDialog(page).getByRole("alert")).toContainText("Bu kitleye bir ek gönderim sürüyor.");
  await expect(resendDialog(page).getByRole("link", { name: "Ek gönderime git" })).toHaveAttribute("href", linkTo(`/mail-tasks/show/${EXTRA_SEND_ID}`));
  await expect(confirm).toBeDisabled();
  await resendDialog(page).getByRole("button", { name: "Vazgeç" }).click();

  fixture.refusal = { status: 422, code: "news_send.no_recipients", params: { counts: {} } };
  await resend(page).click();
  await confirm.click();
  await expect(resendDialog(page).getByRole("alert")).toHaveText("Eksik kalan alıcı yok.");
  await resendDialog(page).getByRole("button", { name: "Vazgeç" }).click();

  // The CMS or Keycloak did not answer: the same question may be asked again.
  fixture.refusal = { status: 503, code: "news_send.audience_unavailable" };
  await resend(page).click();
  await confirm.click();
  await expect(resendDialog(page).getByRole("alert")).toBeVisible();
  await expect(confirm).toBeEnabled();
});

test("the dialog opens and closes from the keyboard, and gives the focus back", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const fixture = await newsSend(page);
  await resend(page).focus();
  await page.keyboard.press("Enter");
  await expect(resendDialog(page)).toBeVisible();
  await expect(resendDialog(page).locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(resendDialog(page)).toHaveCount(0);
  await expect(resend(page)).toBeFocused();
  expect(fixture.resends).toEqual([]);

  await page.keyboard.press("Enter");
  await resendDialog(page).getByRole("button", { name: "Vazgeç" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/mail-tasks/show/${EXTRA_SEND_ID}`);
});

test("the record's sends that cannot be read say so, and are read again", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("watcher");
  const fixture = await newsSend(page, (value) => {
    value.addExtra();
    value.listFails = true;
  });
  await expect(newsSends(page)).toContainText("Haberin gönderimleri yüklenemedi");
  fixture.listFails = false;
  await newsSends(page).getByRole("button", { name: "Tekrar dene" }).click();
  await expect(newsSends(page).getByRole("listitem")).toHaveCount(2);
});

test("a News send passes axe's WCAG 2.2 AA checks, and on a 320 px phone nothing scrolls sideways", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await newsSend(page, (fixture) => fixture.addExtra());
  await expect(newsSends(page).getByRole("listitem")).toHaveCount(2);
  const violations = async () =>
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze()).violations;
  const wide = await violations();
  expect(wide, JSON.stringify(wide, null, 2)).toEqual([]);
  await resend(page).click();
  await expect(resendDialog(page)).toBeVisible();
  const asked = await violations();
  expect(asked, JSON.stringify(asked, null, 2)).toEqual([]);
  await resendDialog(page).getByRole("button", { name: "Vazgeç" }).click();

  await page.setViewportSize({ width: 320, height: 720 });
  await toolbar(page).getByRole("button", { name: "Diğer eylemler" }).click();
  await page.getByRole("menuitem", { name: "Eksik kalanlara gönder" }).click();
  await expect(resendDialog(page).getByRole("button", { name: "Gönder" })).toBeInViewport({ ratio: 1 });
  await resendDialog(page).getByRole("button", { name: "Vazgeç" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const phone = await violations();
  expect(phone, JSON.stringify(phone, null, 2)).toEqual([]);
});
