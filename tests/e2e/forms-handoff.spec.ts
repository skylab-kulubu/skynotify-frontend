/**
 * Forms' "Yanıtlayanlara mail gönder" (forms-handoff.ts): Forms opens the send
 * form with a nonce, the form and an expiry; the form says it is ready to the
 * window that opened it, on Forms' own origin; Forms answers with a prepared
 * source (or, the legacy transfer, the people themselves); the form takes it
 * once, says so, and shows the audience as a card that does not change. A
 * handshake out of time, or a source the API does not vouch for, sends the
 * sender back to Forms to prepare it again. Until now only unit tests held
 * this. The send form's page keeps the window that opened it (next.config.ts):
 * under same-origin COOP the browser cut it off and the handshake never began.
 */
import type { BrowserContext, Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL, E2E_BASE_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER, VIEWER } from "./fixtures/session";

/** Forms as production's runtime config names it (environment.ts LINKS.production). */
const FORMS_ORIGIN = "https://forms.yildizskylab.com";
const FORM_ID = "3c4d5e6f-0000-4000-8000-0000000000f1";
const SOURCE_ID = "3c4d5e6f-0000-4000-8000-0000000000a1";
const NONCE = "3c4d5e6f-0000-4000-8000-0000000000b1";

type Payload = Record<string, unknown>;

/**
 * A page on Forms' origin with one button that opens the send form as Forms
 * does, and answers its "ready" with `payload`; it records what the send form
 * says back.
 */
/**
 * The send form opens in a window the fixtures did not route: the mock answers
 * there too, and nothing else leaves the machine. Routes added after this one
 * are asked first (Playwright), so a test's own answer goes after it.
 */
async function mockEverywhere(context: BrowserContext, skynotify: MockSkyNotify) {
  await context.route((url) => !url.href.startsWith(E2E_BASE_URL) && !url.href.startsWith(FORMS_ORIGIN) && /^https?:/.test(url.protocol), (route) => route.abort());
  await context.route(`${E2E_API_URL}/**`, (route: Route) => (skynotify as unknown as { handle(route: Route): Promise<void> }).handle(route));
}

async function formsPage(context: BrowserContext, payload: (binding: Payload) => Payload, expires: number) {
  const binding = { nonce: NONCE, formId: FORM_ID, expires };
  const target = `${E2E_BASE_URL}/mail-tasks/create?source=forms&forms_handoff=${NONCE}&form_id=${FORM_ID}&expires=${expires}`;
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"></head><body><button id="open">Yanıtlayanlara mail gönder</button><script>
    window.said = [];
    const payload = ${JSON.stringify(payload(binding))};
    let notify = null;
    document.getElementById('open').onclick = () => { notify = window.open(${JSON.stringify(target)}, 'notify'); };
    window.addEventListener('message', (event) => {
      if (event.origin !== ${JSON.stringify(E2E_BASE_URL)} || event.source !== notify) return;
      window.said.push(event.data.type);
      if (event.data.type === 'skyforms:mail:ready') notify.postMessage(payload, ${JSON.stringify(E2E_BASE_URL)});
    });
  </script></body></html>`;
  await context.route(`${FORMS_ORIGIN}/**`, (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  const forms = await context.newPage();
  await forms.goto(`${FORMS_ORIGIN}/admin/forms/${FORM_ID}/responses`);
  const popup = forms.waitForEvent("popup");
  await forms.getByRole("button", { name: "Yanıtlayanlara mail gönder" }).click();
  return { forms, notify: await popup };
}

const said = (forms: Page) => forms.evaluate(() => (window as unknown as { said: string[] }).said);
/** What the send form said back to Forms, once it has said it: the answers cross windows asynchronously. */
const saidBack = (forms: Page, expected: string[]) => expect.poll(() => said(forms)).toEqual(expected);

function seed(skynotify: MockSkyNotify) {
  skynotify.addTemplate({ name: "Serbest Gönderim", key: "free.basic", subject: "{{.Subject}}", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>{{.Body}}</p>", plainText: "{{.Body}}" });
}

/** Its only field is its subject, so the way to Gözden geçir is short. */
function seedSubjectOnly(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({ name: "Serbest Gönderim", key: "free.basic", subject: "{{.Subject}}", mainMode: "html", html: "<p>Merhaba.</p>", htmlContent: "<p>Merhaba.</p>", plainText: "Merhaba." });
}

async function toReview(notify: Page) {
  await notify.getByLabel("Konu").fill("Atölye saati");
  await notify.getByRole("button", { name: "Devam", exact: true }).click();
  return notify.getByRole("region", { name: "Gözden geçir" });
}

test("a prepared Forms source comes in once, as a card of the form's respondents", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  await mockEverywhere(context, skynotify);
  const now = Date.now();
  await context.route(`${E2E_API_URL}/form_mail_sources/${SOURCE_ID}`, (route) =>
    route.fulfill({
      json: {
        id: SOURCE_ID,
        form_id: FORM_ID,
        form_title: "Bahar kayıt formu",
        owner_sub: VIEWER.sub,
        recipient_count: 12,
        unnamed_count: 2,
        response_count: 14,
        skipped_count: 1,
        duplicate_count: 1,
        prepared_at: new Date(now - 60_000).toISOString(),
        expires_at: new Date(now + 3600_000).toISOString(),
      },
    }),
  );
  const { forms, notify } = await formsPage(
    context,
    (binding) => ({ type: "skyforms:mail:source", ...binding, sourceId: SOURCE_ID, preparedByUserId: VIEWER.sub }),
    now + 4 * 60_000,
  );

  // The audience is settled: the form opens on İçerik with the respondents' card, and no way to change them.
  await expect(notify.locator('[aria-current="step"]')).toHaveText(/İçerik/);
  await expect(notify.getByRole("button", { name: "Değiştir", exact: true })).toHaveCount(0);
  const card = notify.getByRole("region", { name: "Forms kitlesi" });
  await expect(card).toContainText("Bahar kayıt formu");
  await expect(card).toContainText("12 yanıtlayan · 2 adsız");
  await expect(card).toContainText("Hazırlandı:");
  await expect(card.getByRole("link", { name: "Forms'ta yeniden hazırla" })).toHaveAttribute("href", `${FORMS_ORIGIN}/admin/forms/${FORM_ID}/responses`);
  await expect(notify.getByText("Forms kaynağı doğrulandı.")).toBeVisible();
  await expect(notify.getByText("Kullanılabilir e-postası olmayan 1 yanıt atlandı.", { exact: false })).toBeVisible();
  await saidBack(forms, ["skyforms:mail:ready", "skyforms:mail:accepted"]);
});

test("the legacy transfer brings the people themselves into Kişiler", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  await mockEverywhere(context, skynotify);
  const { forms, notify } = await formsPage(
    context,
    (binding) => ({
      type: "skyforms:mail:recipients",
      ...binding,
      preparedByUserId: VIEWER.sub,
      formTitle: "Atölye formu",
      recipients: [
        { name: "Ali Can", email: "ali@ornek.com" },
        { name: "", email: "ece@ornek.com" },
      ],
      responseCount: 3,
      skippedCount: 1,
      duplicateCount: 0,
    }),
    Date.now() + 4 * 60_000,
  );

  await expect(notify.getByText(/Eski aktarım: “Atölye formu” formundan 2 kişi eklendi/)).toBeVisible();
  // The people are settled: İçerik first; Kime holds them, one by one.
  await expect(notify.locator('[aria-current="step"]')).toHaveText(/İçerik/);
  await notify.getByRole("button", { name: "Değiştir", exact: true }).click();
  await expect(notify.getByRole("radio", { name: "Kişiler", exact: true })).toBeChecked();
  await expect(notify.getByLabel("1. kişinin e-posta adresi")).toHaveValue("ali@ornek.com");
  await expect(notify.getByLabel("2. kişinin e-posta adresi")).toHaveValue("ece@ornek.com");
  await saidBack(forms, ["skyforms:mail:ready", "skyforms:mail:accepted"]);
});

// The backend asks nothing of a list's guests here (no list_consent_available): a Forms source's respondents are asked for their consent all the same.
test("a duyuru to a Forms source says who it skips; one about the application skips no one", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seedSubjectOnly(skynotify);
  skynotify.openTracking({ purposes: true });
  await mockEverywhere(context, skynotify);
  const now = Date.now();
  await context.route(`${E2E_API_URL}/form_mail_sources/${SOURCE_ID}`, (route) =>
    route.fulfill({
      json: {
        id: SOURCE_ID,
        form_id: FORM_ID,
        form_title: "Bahar kayıt formu",
        owner_sub: VIEWER.sub,
        recipient_count: 12,
        unnamed_count: 0,
        response_count: 12,
        skipped_count: 0,
        duplicate_count: 0,
        prepared_at: new Date(now - 60_000).toISOString(),
        expires_at: new Date(now + 3600_000).toISOString(),
      },
    }),
  );
  const { notify } = await formsPage(
    context,
    (binding) => ({ type: "skyforms:mail:source", ...binding, sourceId: SOURCE_ID, preparedByUserId: VIEWER.sub }),
    now + 4 * 60_000,
  );

  const review = await toReview(notify);
  await expect(review).toContainText(/Amaç\s*Duyuru/);
  const skipped = notify.getByText("Ekiplerde, yönetimde ya da bu yılın üyeleri arasında olmayan ve geçerli duyuru izni bulunmayan alıcılar atlanır. Posta başvuruyla ilgiliyse “Başvuruyla ilgili bilgi”yi seçin.");
  await expect(skipped).toBeVisible();
  await notify.getByRole("button", { name: "Başvuruyla ilgili bilgi", exact: true }).click();
  await expect(skipped).toHaveCount(0);
});

test("a send to a Forms source's inbox alone says so, and who gets nothing, before it goes", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seedSubjectOnly(skynotify);
  skynotify.openTracking({ purposes: true });
  skynotify.openApprovalChannels();
  await mockEverywhere(context, skynotify);
  const now = Date.now();
  await context.route(`${E2E_API_URL}/form_mail_sources/${SOURCE_ID}`, (route) =>
    route.fulfill({
      json: {
        id: SOURCE_ID,
        form_id: FORM_ID,
        form_title: "Bahar kayıt formu",
        owner_sub: VIEWER.sub,
        recipient_count: 12,
        unnamed_count: 2,
        response_count: 12,
        skipped_count: 0,
        duplicate_count: 0,
        prepared_at: new Date(now - 60_000).toISOString(),
        expires_at: new Date(now + 3600_000).toISOString(),
      },
    }),
  );
  const { notify } = await formsPage(
    context,
    (binding) => ({ type: "skyforms:mail:source", ...binding, sourceId: SOURCE_ID, preparedByUserId: VIEWER.sub }),
    now + 4 * 60_000,
  );

  const channels = notify.getByRole("group", { name: "Kanallar" });
  await channels.getByRole("checkbox", { name: /^Uygulama içi kutu/ }).click();
  await channels.getByRole("checkbox", { name: /^E-posta/ }).click();
  await notify.getByLabel("Kutu başlığı").fill("Bahar şenliği");
  await notify.getByRole("button", { name: "Devam", exact: true }).click();
  const review = notify.getByRole("region", { name: "Gözden geçir", exact: true });
  const nothing = "E-posta gitmez; hesabı olmayan yanıtlayanlar hiçbir şey almaz.";
  await expect(review).toContainText(/Kanallar\s*Kutu/);
  await expect(review).toContainText("Yalnız hesabı olan ve duyuruyu alabilen yanıtlayanlara yazılır.");
  await expect(review).toContainText(nothing);
  await expect(notify.getByText("Bildirim başvuruyla ilgiliyse “Başvuruyla ilgili bilgi”yi seçin.", { exact: false })).toBeVisible();
  await expect(notify.getByLabel(/^Bildirimin asıl amacı tanıtım değildir/)).toBeVisible();

  await notify.getByRole("button", { name: "Başvuruyla ilgili bilgi", exact: true }).click();
  await notify.getByLabel(/^Bu bildirim alıcının kendi başvurusu ya da işlemi hakkında/).check();
  await notify.getByRole("button", { name: "Gönder…", exact: true }).click();
  const dialog = notify.getByRole("dialog");
  await expect(dialog).toContainText("“Bahar kayıt formu” formunun 12 yanıtlayanı");
  await expect(dialog).toContainText(/Kanallar\s*Kutu/);
  await expect(dialog).toContainText("Yalnız hesabı olan yanıtlayanlara yazılır.");
  await expect(dialog).toContainText(nothing);
});

test("the people of a legacy transfer get a mail about their application only", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seedSubjectOnly(skynotify);
  skynotify.openTracking({ purposes: true });
  await mockEverywhere(context, skynotify);
  const { notify } = await formsPage(
    context,
    (binding) => ({
      type: "skyforms:mail:recipients",
      ...binding,
      preparedByUserId: VIEWER.sub,
      formTitle: "Atölye formu",
      recipients: [{ name: "Ali Can", email: "ali@ornek.com" }],
      responseCount: 1,
      skippedCount: 0,
      duplicateCount: 0,
    }),
    Date.now() + 4 * 60_000,
  );

  const review = await toReview(notify);
  await expect(review).toContainText(/Amaç\s*Başvuruyla ilgili bilgi/);
  await expect(notify.getByRole("button", { name: "Duyuru", exact: true })).toHaveCount(0);
  const go = notify.getByRole("button", { name: "Gönder…", exact: true });
  await expect(go).toBeDisabled();
  await notify.getByLabel(/^Bu posta alıcının kendi başvurusu ya da işlemi hakkında/).check();
  await go.click();
  await notify.getByRole("dialog").getByRole("button", { name: "Gönder", exact: true }).click();
  await expect.poll(() => skynotify.sendRequests().map((request) => request.body)).toMatchObject([
    { recipient_email: "ali@ornek.com", purpose: "islem", transactional_statement: true },
  ]);

  // Started over, the form is nobody's transfer: people written by hand may get a duyuru.
  await notify.getByRole("main").getByRole("button", { name: "Yeni gönderim", exact: true }).click();
  await expect(notify.getByText(/^Eski aktarım:/)).toHaveCount(0);
  await notify.getByLabel("1. kişinin adı soyadı").fill("Ada Yıldız");
  await notify.getByLabel("1. kişinin e-posta adresi").fill("ada@ornek.com");
  await notify.getByRole("button", { name: "Devam", exact: true }).click();
  await toReview(notify);
  await notify.getByRole("button", { name: "Başvuruyla ilgili bilgi", exact: true }).click();
  await expect(notify.getByLabel(/^Bu posta alıcının kendi başvurusu ya da işlemi hakkında/)).not.toBeChecked();
  await expect(go).toBeDisabled();
  await notify.getByRole("button", { name: "Duyuru", exact: true }).click();
  await expect(review).toContainText(/Amaç\s*Duyuru/);
});

// A send that names no purpose is a duyuru to the backend: the transfer's names its own though the mode was never read.
test("a legacy transfer is sent as about the application when the mode cannot be read", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seedSubjectOnly(skynotify);
  skynotify.openTracking({ purposes: true });
  await mockEverywhere(context, skynotify);
  let refused = 0;
  await context.route(/\/mail_tasks\/(tracking-mode|summary)(\?|$)/, (route) => {
    refused += 1;
    return route.fulfill({ status: 500, json: {} });
  });
  const { notify } = await formsPage(
    context,
    (binding) => ({
      type: "skyforms:mail:recipients",
      ...binding,
      preparedByUserId: VIEWER.sub,
      formTitle: "Atölye formu",
      recipients: [{ name: "Ali Can", email: "ali@ornek.com" }],
      responseCount: 1,
      skippedCount: 0,
      duplicateCount: 0,
    }),
    Date.now() + 4 * 60_000,
  );

  await expect(await toReview(notify)).toContainText(/Amaç\s*Başvuruyla ilgili bilgi/);
  expect(refused).toBeGreaterThan(0);
  const go = notify.getByRole("button", { name: "Gönder…", exact: true });
  await expect(go).toBeDisabled();
  await notify.getByLabel(/^Bu posta alıcının kendi başvurusu ya da işlemi hakkında/).check();
  await go.click();
  await notify.getByRole("dialog").getByRole("button", { name: "Gönder", exact: true }).click();
  await expect.poll(() => skynotify.sendRequests().map((request) => request.body)).toMatchObject([
    { recipient_email: "ali@ornek.com", purpose: "islem", transactional_statement: true },
  ]);
});

test("a source the API does not vouch for sends the sender back to Forms", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  await mockEverywhere(context, skynotify);
  let asked = 0;
  await context.route(`${E2E_API_URL}/form_mail_sources/${SOURCE_ID}`, (route) => {
    asked += 1;
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ status: 404, code: "server.not_found", title: "Not found" }) });
  });
  const { forms, notify } = await formsPage(
    context,
    (binding) => ({ type: "skyforms:mail:source", ...binding, sourceId: SOURCE_ID, preparedByUserId: VIEWER.sub }),
    Date.now() + 4 * 60_000,
  );

  await expect(notify.getByText("Alıcılar aktarılamadı")).toBeVisible();
  await expect(notify.getByText(/Forms kaynağı doğrulanamadı\..*Forms'tan yeniden hazırla\./)).toBeVisible();
  expect(asked).toBe(1);
  await saidBack(forms, ["skyforms:mail:ready"]);
});

// Same-origin COOP would cut the Forms window off at the first response (next.config.ts): a handoff's way in lets its opener stay.
test("a handoff's way in keeps the window that opened it, signed in or not; every other page stays same-origin", async ({ page, request, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  const handoff = `/mail-tasks/create?source=forms&forms_handoff=${NONCE}&form_id=${FORM_ID}&expires=${Date.now() + 60_000}`;
  const coop = (response: { headers(): Record<string, string> }) => response.headers()["cross-origin-opener-policy"];
  expect(coop(await page.request.get(handoff))).toBe("unsafe-none");
  expect(coop(await page.request.get("/mail-tasks/create"))).toBe("same-origin");
  expect(coop(await page.request.get("/mail-tasks"))).toBe("same-origin");

  // Without a session: the redirect to sign-in, the sign-in page and Keycloak's way back keep it too.
  const redirect = await request.get(handoff, { maxRedirects: 0 });
  expect([302, 303, 307]).toContain(redirect.status());
  expect(coop(redirect) ?? "unsafe-none").toBe("unsafe-none");
  const login = new URL(redirect.headers().location, E2E_BASE_URL);
  expect(login.pathname).toBe("/login");
  expect(coop(await request.get(`${login.pathname}${login.search}`, { maxRedirects: 0 }))).toBe("unsafe-none");
  expect(coop(await request.get("/api/auth/callback/keycloak", { maxRedirects: 0 }))).toBe("unsafe-none");
  expect(coop(await request.get("/login", { maxRedirects: 0 }))).toBe("same-origin");
});

test("a handshake out of time is refused before anything is asked", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  const expired = Date.now() - 1000;
  await page.goto(`/mail-tasks/create?source=forms&forms_handoff=${NONCE}&form_id=${FORM_ID}&expires=${expired}`);

  await expect(page.getByText("Alıcılar aktarılamadı")).toBeVisible();
  await expect(page.getByText("Aktarım adresi geçersiz veya süresi dolmuş. Forms sayfasından yeniden başlat.")).toBeVisible();
  expect(skynotify.requests.filter((request) => request.path.startsWith("/form_mail_sources"))).toHaveLength(0);
});

// The request says where its people came from (from_form), and the form filled from it says so again.
test("a request a legacy transfer made stays about the application when it is copied or sent in again", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const free = seedSubjectOnly(skynotify);
  skynotify.openTracking({ purposes: true });
  const people = [{ full_name: "Ali Can", email: "ali@ornek.com" }];
  const id = skynotify.addApproval({
    templateId: free.id,
    recipients: people,
    variables: { Subject: "Atölye" },
    submitter: MEMBER,
    state: "rejected",
    decided: { kind: "rejected", actor: APPROVER, note: "Saat eksik." },
  });
  const approvals = skynotify as unknown as { approvalView(record: unknown, whole: boolean): Payload };
  await page.route(`${E2E_API_URL}/mail_approvals/${id}`, (route) =>
    route.fulfill({ json: { ...approvals.approvalView(skynotify.approval(id), true), from_form: true } }),
  );

  for (const [form, submit, path] of [
    [`/mail-tasks/create?from_approval=${id}`, "Onaya sun", "/mail_approvals"],
    [`/mail-approvals/edit/${id}`, "Yeniden onaya sun", `/mail_approvals/${id}/resubmit`],
  ]) {
    await page.goto(form);
    await expect(await toReview(page)).toContainText(/Amaç\s*Başvuruyla ilgili bilgi/);
    await expect(page.getByRole("button", { name: "Duyuru", exact: true })).toHaveCount(0);
    await page.getByLabel(/^Bu posta alıcının kendi başvurusu ya da işlemi hakkında/).check();
    await page.getByRole("button", { name: `${submit}…`, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: submit, exact: true }).click();
    await expect.poll(() => skynotify.approvalRequests().at(-1)).toMatchObject({
      path,
      body: { recipients: people, from_form: true, purpose: "islem", transactional_statement: true },
    });
  }
});
