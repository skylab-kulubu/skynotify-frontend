/**
 * Haberden gönder (hub spec skynotify-frontend-rewrite §8.5, ticket 07): one
 * step at a time, as the send form: Haber, Kitle, Biçim ve konu, Gözden geçir,
 * the server's own rendering of the mail beside it. A direct sender (YK,
 * ADMIN) sends; one who may only prepare (mails:write) previews, counts and
 * mails a test to themself, and has no send button.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { encode } from "next-auth/jwt";
import { E2E_API_URL, E2E_AUTH_SECRET, E2E_BASE_URL } from "./fixtures/env";
import { SESSION_COOKIE, VIEWER, accessToken as profileToken, type Profile } from "./fixtures/session";

const SLUG = "bahar-kayitlari";
const SEND_ID = "b1c2d3e4-0000-4000-8000-0000000000e7";
const COUNTS = {
  members: 118,
  followers: 4,
  total: 122,
  already_received: 2,
  skipped: { not_member: 0, not_visible: 1, disabled: 0, no_email: 0, unverified: 0, opted_out: 3, duplicate_email: 0, no_unsubscribe_url: 0 },
};
const SOURCE = { ref: "inscribed:news:1", slug: SLUG, version: 3, kind: "haber" };

/** skynotify-backend's /news_sends routes, as the form reads them; what it posted, kept. */
async function newsBackend(page: Page) {
  const posted: { path: string; body: unknown }[] = [];
  // POST /news_sends itself has no trailing segment: a glob on news_sends/** would miss it.
  await page.route((url) => url.href.startsWith(`${E2E_API_URL}/news_sends`), async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/news_sends/, "");
    if (route.request().method() === "GET" && path === "/availability") return route.fulfill({ json: { available: true, read_more: "home" } });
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
    if (path === "/count") return route.fulfill({ json: { counts: COUNTS, already_sent_task_id: null, source: SOURCE } });
    if (path === "/test") return route.fulfill({ json: { id: "deneme-1" } });
    return route.fulfill({ status: 201, json: { id: SEND_ID, source: SOURCE, queued: 120, failed: 0, counts: COUNTS } });
  });
  return posted;
}

/** A session with roles no profile has; the mock API knows the profiles' tokens only, so its requests go on as `api`'s. */
async function signInWith(page: Page, roles: readonly string[], api: Profile) {
  const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const accessToken = `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ sub: VIEWER.sub, resource_access: { skynotify: { roles } } })}.`;
  const value = await encode({
    secret: E2E_AUTH_SECRET,
    salt: SESSION_COOKIE,
    token: { accessToken, refreshToken: "not-a-refresh-token", expiresAt: Date.now() + 24 * 3600_000, roles: [...roles], subject: VIEWER.sub, user: { name: VIEWER.name, email: VIEWER.email } },
  });
  await page.context().addCookies([{ name: SESSION_COOKIE, value, url: E2E_BASE_URL, httpOnly: true, sameSite: "Lax" }]);
  await page.route(`${E2E_API_URL}/**`, (route) => route.fallback({ headers: { ...route.request().headers(), authorization: `Bearer ${profileToken(api)}` } }));
}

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
  await expect(page.frameLocator('iframe[title="Haber postası önizlemesi"]').locator("body")).toContainText("Bahar dönemi kayıtları açıldı.");
  await next(page);

  // Kitle: every member by default, counted live; Ekipler without a team holds the form.
  await expect(step(page)).toHaveText(/Kitle/);
  await expect(page.getByRole("radio", { name: "Tüm üyeler", exact: true })).toBeChecked();
  await expect(page.getByText(/120\s*kişiye gider \(2 kişi zaten aldı, atlanacak\)\./)).toBeVisible();
  await page.getByRole("radio", { name: "Ekipler", exact: true }).click();
  await next(page);
  await expect(page.getByRole("region", { name: "Kitle", exact: true }).getByRole("alert")).toHaveText("En az bir ekip seç.");
  await expect(step(page)).toHaveText(/Kitle/);
  await page.getByRole("radio", { name: "Tüm üyeler", exact: true }).click();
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
  await expect(review).toContainText(/Kitle\s*Tüm üyeler/);
  await expect(review).toContainText(/Alıcı\s*120 kişi \(2 kişi zaten aldı, atlanacak\)/);
  await expect(review).toContainText(/Tercihi kapalı:\s*3/);
  await expect(review).toContainText(/Önizleme metni\s*Son gün cuma\./);
  await expect(review).toContainText(/Konu\s*Bahar kayıtları başladı/);
  await expect(review).toContainText(/Biçim\s*Özet \+ bağlantı/);
  await expect(review).toContainText("https://yildizskylab.com/haberler/bahar-kayitlari");
  await review.getByRole("button", { name: "Kendime deneme gönder" }).click();
  await expect(review.getByText("Deneme postası kendi adresine gönderildi.", { exact: false })).toBeVisible();
  const send = review.getByRole("button", { name: "Haberden gönder" });
  await expect(send).toBeDisabled();
  await expect(review.getByRole("list", { name: "Olası yanlışlar" })).toContainText("Beyan kutusunu işaretle");
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude('iframe[sandbox=""]').analyze();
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
  await expect(page.getByText(/120\s*kişiye gider/)).toBeVisible();
  await next(page);
  await next(page);
  const review = page.getByRole("region", { name: "Gözden geçir" });
  await expect(review.getByRole("button", { name: "Kendime deneme gönder" })).toBeVisible();
  await expect(review.getByText("Haberi gönderme yetkin yok", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Haberden gönder" })).toHaveCount(0);
});

// /ROLLER/SKYNOTIFY-MAILS-WRITE without TEMPLATES-READ: the News form itself asks for the record (one who may compose gets Kime on Haber instead).
test("with no record in the address, Haber asks for its address and Devam opens it", async ({ page, skynotify }) => {
  void skynotify;
  await signInWith(page, ["skynotify:access", "skynotify:mails:write"], "sender");
  await newsBackend(page);
  await page.goto("/mail-tasks/create?source=news");

  await expect(step(page)).toHaveText(/Haber/);
  await expect(page.getByRole("button", { name: "Devam", exact: true })).toBeDisabled();
  await page.getByLabel("Haberin adresi (slug)").fill(SLUG);
  await page.getByRole("button", { name: "Devam", exact: true }).click();
  await expect(page).toHaveURL(`/mail-tasks/create?source=news&slug=${SLUG}`);
  await expect(page.getByRole("region", { name: "Haber", exact: true })).toContainText("Bahar kayıtları açıldı");
});
