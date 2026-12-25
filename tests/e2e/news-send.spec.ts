/**
 * Haberden gönder: one step at a time, as the send form: Haber, Kitle, Biçim
 * ve konu, Gözden geçir, the server's own rendering of the mail beside it. A
 * direct sender (YK, ADMIN) sends; one who may only prepare (mails:write)
 * previews, counts and mails a test to themself, and has no send button.
 */
import type { Page } from "@playwright/test";
import { discardQuestion, expect, preview, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import { E2E_API_URL } from "./fixtures/env";

const SLUG = "bahar-kayitlari";
const SEND_ID = "b1c2d3e4-0000-4000-8000-0000000000e7";
const COUNTS = {
  members: 118,
  followers: 4,
  total: 122,
  already_received: 2,
  skipped: { not_member: 0, not_visible: 1, disabled: 0, no_email: 0, unverified: 0, opted_out: 3, duplicate_email: 0, no_unsubscribe_url: 0 },
};
const YEAR = { season_id: "5e0f0000-0000-4000-8000-000000000026", label: "2026–2027" };
const YEAR_COUNTS = { ...COUNTS, members: 90, followers: 0, without_account: 5, total: 95, already_received: 0, skipped: { ...COUNTS.skipped, no_account: 0 }, year: YEAR };
/** From a backend that does not write to members without an account. */
const OLDER_YEAR_COUNTS = { ...COUNTS, members: 90, followers: 0, total: 90, already_received: 0, skipped: { ...COUNTS.skipped, no_account: 5 }, year: YEAR };
const SOURCE = { ref: "inscribed:news:1", slug: SLUG, version: 3, kind: "haber" };

/** skynotify-backend's /news_sends routes, as the form reads them; what it posted, kept. */
async function newsBackend(page: Page, offers: { inbox_available?: boolean; schedule_available?: boolean } = {}, { year = false }: { year?: boolean } = {}) {
  const posted: { path: string; body: unknown }[] = [];
  // POST /news_sends itself has no trailing segment: a glob on news_sends/** would miss it.
  await page.route((url) => url.href.startsWith(`${E2E_API_URL}/news_sends`), async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/news_sends/, "");
    if (route.request().method() === "GET" && path === "/availability") return route.fulfill({ json: { available: true, read_more: "home", ...offers } });
    const body = route.request().postDataJSON();
    posted.push({ path, body });
    if (path === "/preview") {
      return route.fulfill({
        json: {
          subject: body.subject || "Bahar kayıtları açıldı",
          plain_text: "Bahar dönemi kayıtları açıldı.",
          html: '<p>Bahar dönemi kayıtları açıldı.</p><p><a href="https://yildizskylab.com/haberler/bahar-kayitlari">Haberi oku</a></p>',
        },
      });
    }
    // One before year_members refuses the audience it does not know; one with no year open says so (409): the form reads both the same.
    if (path === "/count" && body.audience.type === "year_members")
      return route.fulfill(year ? { json: { counts: YEAR_COUNTS, already_sent_task_id: null, source: SOURCE, inbox: null } } : { status: 400, json: { code: "validation.error", message: "x" } });
    if (path === "/count") return route.fulfill({ json: { counts: COUNTS, already_sent_task_id: null, source: SOURCE, inbox: body.channels?.includes("inbox") ? 118 : null } });
    if (path === "/test") return route.fulfill({ json: { id: "deneme-1" } });
    if (path === "/scheduled") return route.fulfill({ status: 201, json: { id: SEND_ID, status: "scheduled", scheduled_at: body.scheduled_at, source: SOURCE, counts: COUNTS } });
    return route.fulfill({ status: 201, json: { id: SEND_ID, source: SOURCE, queued: 120, failed: 0, counts: COUNTS } });
  });
  return posted;
}

const audiences = (page: Page) => page.getByRole("radiogroup", { name: "Kitle" });
const audience = (page: Page, name: string) => audiences(page).getByRole("radio", { name, exact: true });
const step = (page: Page) => page.locator('[aria-current="step"]');
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();

test("YK mails a News record step by step: the record, the audience with its count, the format and subject, then the read-back", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const posted = await newsBackend(page);
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);

  // Haber: which record, beside the server's rendering of it.
  await expect(step(page)).toHaveText(/Haber/);
  const news = page.getByRole("region", { name: "Haber", exact: true });
  await expect(news).toContainText("Bahar kayıtları açıldı");
  await expect(news).toContainText(SLUG);
  await expect(preview(page, "Haber postası önizlemesi")).toContainText("Bahar dönemi kayıtları açıldı.");
  await next(page);

  // Kitle: nobody until one is picked, then counted live; Ekipler without a team holds the form.
  await expect(step(page)).toHaveText(/Kitle/);
  await expect(audiences(page).getByRole("radio")).toHaveCount(2);
  await expect(audiences(page).getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByText(/kişiye gider/)).toHaveCount(0);
  await next(page);
  await expect(page.getByRole("region", { name: "Kitle", exact: true }).getByRole("alert")).toHaveText("Kitle seç.");
  await expect(step(page)).toHaveText(/Kitle/);
  await audience(page, "Kayıtlı herkes").click();
  await expect(page.getByText(/120\s*kişiye gider \(2 kişi zaten aldı, atlanacak\)\./)).toBeVisible();
  await page.getByRole("radio", { name: "Ekipler", exact: true }).click();
  await next(page);
  await expect(page.getByRole("region", { name: "Kitle", exact: true }).getByRole("alert")).toHaveText("En az bir ekip seç.");
  await expect(step(page)).toHaveText(/Kitle/);
  await audience(page, "Kayıtlı herkes").click();
  await next(page);

  // Biçim ve konu.
  await expect(step(page)).toHaveText(/Biçim ve konu/);
  await page.getByRole("radio", { name: "Özet + bağlantı", exact: true }).click();
  await page.getByLabel("Konu", { exact: true }).fill("Bahar kayıtları başladı");
  await page.getByLabel("Önizleme metni").fill("Son gün cuma.");
  await next(page);

  // Gözden geçir: the read-back, the links the mail carries, a test to oneself, the statement, then the send.
  await expect(step(page)).toHaveText(/Gözden geçir/);
  const review = page.getByRole("region", { name: "Gözden geçir" });
  await expect(review).toContainText(/Kitle\s*Kayıtlı herkes/);
  await expect(review).toContainText(/Alıcı\s*120 kişi \(2 kişi zaten aldı, atlanacak\)/);
  await expect(review).toContainText(/Tercihi kapalı:\s*3/);
  await expect(review).toContainText(/Önizleme metni\s*Son gün cuma\./);
  await expect(review).toContainText(/Konu\s*Bahar kayıtları başladı/);
  await expect(review).toContainText(/Biçim\s*Özet \+ bağlantı/);
  await expect(review).toContainText("https://yildizskylab.com/haberler/bahar-kayitlari");
  await review.getByRole("button", { name: "Kendime deneme gönder" }).click();
  await expect(review.getByText("Deneme postası sıraya alındı.", { exact: false })).toBeVisible();
  const send = review.getByRole("button", { name: "Haberden gönder" });
  await expect(send).toBeDisabled();
  await expect(review.getByRole("list", { name: "Olası yanlışlar" })).toContainText("Beyan kutusunu işaretle");
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("iframe").analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
  await review.getByRole("checkbox").check();

  // Back and forth keeps every value.
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await expect(page.getByLabel("Konu", { exact: true })).toHaveValue("Bahar kayıtları başladı");
  await next(page);

  await send.click();
  await expect(page).toHaveURL(`/mail-tasks/show/${SEND_ID}`);
  expect(posted.filter((request) => request.path === "/test")).toHaveLength(1);
  expect(posted.filter((request) => request.path === "")[0]?.body).toEqual({
    slug: SLUG,
    audience: { type: "members", teams: [] },
    format: "summary",
    subject: "Bahar kayıtları başladı",
    preheader: "Son gün cuma.",
    commercial_content_absent: true,
    tracking: false,
  });
});

test("one who may only prepare a News send previews, counts and tests it, and has no send button", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("sender");
  await newsBackend(page);
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);

  await next(page);
  await audience(page, "Kayıtlı herkes").click();
  await expect(page.getByText(/120\s*kişiye gider/)).toBeVisible();
  await next(page);
  await next(page);
  const review = page.getByRole("region", { name: "Gözden geçir" });
  await expect(review.getByRole("button", { name: "Kendime deneme gönder" })).toBeVisible();
  await expect(review.getByText("Haberi gönderme yetkin yok", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Haberden gönder" })).toHaveCount(0);
});

// /ROLLER/SKYNOTIFY-MAILS-WRITE without TEMPLATES-READ: the News form itself asks for the record (one who may compose gets Kime on Haber instead).
test("with no record in the address, Haber asks for its address and Devam opens it", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("mailsWriteOnly");
  await newsBackend(page);
  await page.goto("/mail-tasks/create?source=news");

  await expect(step(page)).toHaveText(/Haber/);
  await expect(page.getByRole("button", { name: "Devam", exact: true })).toBeDisabled();
  await page.getByLabel("Haberin adresi (slug)").fill(SLUG);
  await page.getByRole("button", { name: "Devam", exact: true }).click();
  await expect(page).toHaveURL(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await expect(page.getByRole("region", { name: "Haber", exact: true })).toContainText("Bahar kayıtları açıldı");
});

test("a record withdrawn while the form is filled in holds no link back: the panel asks, then goes", async ({ page, skynotify, signIn, place }) => {
  void skynotify;
  await signIn("yk");
  await newsBackend(page);
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await expect(preview(page, "Haber postası önizlemesi")).toContainText("Bahar dönemi kayıtları açıldı.");
  await next(page);
  await page.route(`${E2E_API_URL}/news_sends/preview`, (route) => route.fulfill({ status: 404, json: { code: "news.not_found", message: "Haber yayında değil." } }));
  await page.getByRole("radio", { name: "Ekipler", exact: true }).click();
  await expect(page.getByText("Haber bulunamadı", { exact: true })).toBeVisible();

  const away = page.getByRole("link", { name: /^Onaylar( \(|$)/ });
  await away.click();
  if (place === "panel") {
    await discardQuestion(page).getByRole("button", { name: "Vazgeç" }).click();
    await expect(discardQuestion(page)).toBeHidden();
    await expect(page.getByText("Haber bulunamadı", { exact: true })).toBeVisible();
    await away.click();
    await discardQuestion(page).getByRole("button", { name: "Değişiklikleri sil" }).click();
  }
  await expect(page).toHaveURL(/\/mail-approvals/);
});

test("a record goes to the inbox alone, at a later time; an empty inbox text is the record's own", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await page.clock.setFixedTime(new Date("2026-12-23T08:00:00Z"));
  const posted = await newsBackend(page, { inbox_available: true, schedule_available: true });
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await next(page);
  await next(page);
  await expect(page.getByRole("region", { name: "Kitle", exact: true }).getByRole("alert")).toHaveText("Kitle seç.");
  await audience(page, "Kayıtlı herkes").click();
  await next(page);
  const channels = page.getByRole("group", { name: "Kanallar" });
  await expect(channels.getByRole("checkbox", { name: "E-posta" })).toBeChecked();
  await channels.getByRole("checkbox", { name: "Uygulama içi kutu" }).click();
  await channels.getByRole("checkbox", { name: "E-posta" }).click();
  await expect(page.getByRole("textbox", { name: /^Konu/ })).toHaveCount(0);
  await expect(page.getByLabel("Kutu başlığı")).toBeVisible();
  await expect(page.getByText("Boş bırakılırsa haberin başlığı.")).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);
  await next(page);

  const review = page.getByRole("region", { name: "Gözden geçir" });
  await expect(review).toContainText("118 kişi");
  await expect(review.getByRole("button", { name: "Kendime deneme gönder" })).toHaveCount(0);
  await review.getByRole("checkbox").check();
  await review.getByRole("button", { name: "Zamanla…" }).click();
  const form = page.getByRole("dialog", { name: "Gönderimi zamanla" });
  await form.getByRole("button", { name: "Zamanla", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText("Gün ve saat seç.");
  await expect(form).toContainText("Haberin şimdiki hâli zamanlanır.");
  await expect(form).toContainText(/Kitle\s*Kayıtlı herkes/);
  await form.getByRole("button", { name: /^Gün/ }).click();
  await page.locator('[data-day="2026-12-24"]').getByRole("button").click();
  await form.getByRole("button", { name: /^Saat/ }).click();
  const picker = page.getByRole("dialog", { name: /^Saat/ });
  await picker.getByRole("listbox", { name: "Saat" }).getByRole("option", { name: "10", exact: true }).click();
  await picker.getByRole("listbox", { name: "Dakika" }).getByRole("option", { name: "00", exact: true }).click();
  await picker.getByRole("button", { name: "Seç", exact: true }).click();
  await form.getByRole("button", { name: "Zamanla", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/mail-tasks/show/${SEND_ID}`));

  const asked = posted.filter(({ path }) => path === "" || path === "/scheduled");
  expect(asked).toHaveLength(1);
  expect(asked[0]).toMatchObject({ path: "/scheduled", body: { slug: SLUG, audience: { type: "members", teams: [] }, channels: ["inbox"], inbox: { title: "", summary: "", link: "" }, scheduled_at: "2026-12-24T10:00:00+03:00" } });
});

test("the year's members are picked with the keyboard, counted with who has no account, and sent to by their year", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const posted = await newsBackend(page, {}, { year: true });
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await next(page);
  await expect(audience(page, "2026–2027 yılı üyeleri")).toBeVisible();
  await expect(audiences(page).getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByText("SKY LAB hesabı olanlar ve bu yılın üyeleri")).toBeVisible();
  await expect(page.getByText("Bu yılın ücretini ödeyenler")).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);

  await audience(page, "Kayıtlı herkes").focus();
  await page.keyboard.press("ArrowDown");
  await expect(audience(page, "2026–2027 yılı üyeleri")).toBeChecked();
  await expect(page.getByText("95 kişi: 90 hesabı olan, 5 hesabını açmamış üye.")).toBeVisible();
  await expect(page.getByText(/almayacak/)).toHaveCount(0);
  await next(page);
  await next(page);

  const review = page.getByRole("region", { name: "Gözden geçir" });
  await expect(review).toContainText(/Kitle\s*2026–2027 yılı üyeleri/);
  await expect(review).toContainText(/Alıcı\s*95 kişi: 90 hesabı olan, 5 hesabını açmamış üye/);
  await review.getByRole("checkbox").check();
  await review.getByRole("button", { name: "Haberden gönder" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${SEND_ID}`);
  expect(posted.filter(({ path }) => path === "")).toMatchObject([{ body: { audience: { type: "year_members", teams: [], season_id: YEAR.season_id } } }]);
});

test("an older server's count still says who is left out for having no account", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await newsBackend(page, {}, { year: true });
  await page.route(`${E2E_API_URL}/news_sends/count`, (route) =>
    route.request().postDataJSON().audience.type === "year_members" ? route.fulfill({ json: { counts: OLDER_YEAR_COUNTS, already_sent_task_id: null, source: SOURCE, inbox: null } }) : route.fallback());
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await next(page);
  await audience(page, "2026–2027 yılı üyeleri").click();
  await expect(page.getByText(/90\s*kişiye gider\./)).toBeVisible();
  await expect(page.getByText("5 üye hesabını açmadığı için almayacak.")).toBeVisible();
});

test("who got it already is taken off the count, and the audience's members without an account are told apart after it", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await newsBackend(page, {}, { year: true });
  await page.route(`${E2E_API_URL}/news_sends/count`, (route) =>
    route.request().postDataJSON().audience.type === "members" ? route.fulfill({ json: { counts: { ...YEAR_COUNTS, year: null, members: 412, total: 417, already_received: 185 }, already_sent_task_id: null, source: SOURCE, inbox: null } }) : route.fallback());
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await next(page);
  await audience(page, "Kayıtlı herkes").click();
  await expect(page.getByText(/232\s*kişiye gider \(185 kişi zaten aldı, atlanacak\)\. Kitle: 412 hesabı olan, 5 hesabını açmamış üye\./)).toBeVisible();
  await next(page);
  await next(page);
  await expect(page.getByRole("region", { name: "Gözden geçir" })).toContainText(/Alıcı\s*232 kişi \(185 kişi zaten aldı, atlanacak\)\. Kitle: 412 hesabı olan, 5 hesabını açmamış üye/);
});

test("a year that could not be read is said and asked again", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await newsBackend(page, {}, { year: true });
  let down = true;
  await page.route(`${E2E_API_URL}/news_sends/count`, (route) =>
    down && route.request().postDataJSON().audience.type === "year_members" ? route.fulfill({ status: 503, json: { code: "news_send.audience_unavailable", message: "x" } }) : route.fallback());
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await next(page);
  const said = page.getByText("Üyelik yılı okunamadı; yılın üyeleri şu an seçilemez.");
  await expect(said).toBeVisible();
  await expect(audiences(page).getByRole("radio")).toHaveCount(2);
  down = false;
  await page.getByRole("button", { name: "Yeniden dene" }).click();
  await expect(audience(page, "2026–2027 yılı üyeleri")).toBeVisible();
  await expect(said).toHaveCount(0);
});

test("a year that ended while the form was open sends nothing, and the audience is picked again", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  const posted = await newsBackend(page, { schedule_available: true }, { year: true });
  await page.goto(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await next(page);
  await audience(page, "2026–2027 yılı üyeleri").click();
  await next(page);
  await next(page);
  const review = page.getByRole("region", { name: "Gözden geçir" });
  await review.getByRole("checkbox").check();
  await page.route(`${E2E_API_URL}/news_sends`, (route) => route.fulfill({ status: 409, json: { code: "news_send.year_changed", message: "x" } }));
  const send = review.getByRole("button", { name: "Haberden gönder" });
  await send.click();
  await expect(review.getByRole("alert")).toHaveText("Üyelik yılı değişti; eski yılın üyelerine gönderilmez. Kitleyi yeniden seç.");
  await expect(review.getByRole("list", { name: "Olası yanlışlar" })).toContainText("Kitle seç.");
  await expect(send).toBeDisabled();
  await expect(review.getByRole("button", { name: "Zamanla…" })).toBeDisabled();
  await expect(review.getByRole("button", { name: "Kendime deneme gönder" })).toBeDisabled();
  expect(posted.filter(({ path }) => path === "" || path === "/scheduled")).toHaveLength(0);

  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await expect(audiences(page).getByRole("radio", { checked: true })).toHaveCount(0);
  await audience(page, "Kayıtlı herkes").click();
  await expect(page.getByRole("region", { name: "Kitle", exact: true }).getByRole("alert")).toHaveCount(0);
});
