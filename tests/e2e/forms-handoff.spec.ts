/**
 * Forms' "Yanıtlayanlara mail gönder" (forms-handoff.ts): Forms opens the send
 * form with a nonce, the form and an expiry; the form says it is ready to the
 * window that opened it, on Forms' own origin; Forms answers with a prepared
 * source (or, the legacy transfer, the people themselves); the form takes it
 * once, says so, and shows the audience as a card that does not change. A
 * handshake out of time, or a source the API does not vouch for, sends the
 * sender back to Forms to prepare it again. Until now only unit tests held
 * this (hub spec skynotify-frontend-rewrite, ticket 06).
 */
import type { BrowserContext, Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL, E2E_BASE_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { VIEWER } from "./fixtures/session";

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
async function formsPage(context: BrowserContext, skynotify: MockSkyNotify, payload: (binding: Payload) => Payload, expires: number) {
  // The send form opens in a window the fixtures did not route: the mock answers there too.
  await context.route(`${E2E_API_URL}/**`, (route: Route) => (skynotify as unknown as { handle(route: Route): Promise<void> }).handle(route));
  const binding = { nonce: NONCE, formId: FORM_ID, expires };
  const target = `${E2E_BASE_URL}/mail-tasks/create?source=forms&forms_handoff=${NONCE}&form_id=${FORM_ID}&expires=${expires}`;
  const html = `<!doctype html><html lang="tr"><body><button id="open">Yanıtlayanlara mail gönder</button><script>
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
  await context.route(`${FORMS_ORIGIN}/**`, (route) => route.fulfill({ contentType: "text/html", body: html }));
  const forms = await context.newPage();
  await forms.goto(`${FORMS_ORIGIN}/admin/forms/${FORM_ID}/responses`);
  const popup = forms.waitForEvent("popup");
  await forms.getByRole("button", { name: "Yanıtlayanlara mail gönder" }).click();
  return { forms, notify: await popup };
}

const said = (forms: Page) => forms.evaluate(() => (window as unknown as { said: string[] }).said);

function seed(skynotify: MockSkyNotify) {
  skynotify.addTemplate({ name: "Serbest Gönderim", key: "free.basic", subject: "{{.Subject}}", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>{{.Body}}</p>", plainText: "{{.Body}}" });
}

test("a prepared Forms source comes in once, as a card of the form's respondents", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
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
    skynotify,
    (binding) => ({ type: "skyforms:mail:source", ...binding, sourceId: SOURCE_ID, preparedByUserId: VIEWER.sub }),
    now + 4 * 60_000,
  );

  const card = notify.getByRole("region", { name: "Forms kitlesi" });
  await expect(card).toContainText("Bahar kayıt formu");
  await expect(card).toContainText("12 yanıtlayan · 2 adsız");
  await expect(card).toContainText("Hazırlandı:");
  await expect(card.getByRole("link", { name: "Forms'ta yeniden hazırla" })).toHaveAttribute("href", `${FORMS_ORIGIN}/admin/forms/${FORM_ID}/responses`);
  await expect(notify.getByText("Forms kaynağı doğrulandı.")).toBeVisible();
  await expect(notify.getByText("Kullanılabilir e-postası olmayan 1 yanıt atlandı.", { exact: false })).toBeVisible();
  expect(await said(forms)).toEqual(["skyforms:mail:ready", "skyforms:mail:accepted"]);
  // Kime has no other audience to pick while the respondents are fixed.
  await expect(notify.getByRole("radiogroup", { name: "Kime gidecek" })).toHaveCount(0);
});

test("the legacy transfer brings the people themselves into Kişiler", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  const { forms, notify } = await formsPage(
    context,
    skynotify,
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
  await expect(notify.getByRole("radio", { name: /^Kişiler/ })).toBeChecked();
  await expect(notify.getByRole("textbox", { name: /E-posta/ }).first()).toHaveValue("ali@ornek.com");
  expect(await said(forms)).toEqual(["skyforms:mail:ready", "skyforms:mail:accepted"]);
});

test("a source the API does not vouch for sends the sender back to Forms", async ({ context, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  await context.route(`${E2E_API_URL}/form_mail_sources/${SOURCE_ID}`, (route) =>
    route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ status: 404, code: "server.not_found", title: "Not found" }) }),
  );
  const { forms, notify } = await formsPage(
    context,
    skynotify,
    (binding) => ({ type: "skyforms:mail:source", ...binding, sourceId: SOURCE_ID, preparedByUserId: VIEWER.sub }),
    Date.now() + 4 * 60_000,
  );

  await expect(notify.getByText("Alıcılar aktarılamadı")).toBeVisible();
  await expect(notify.getByText(/Forms kaynağı doğrulanamadı\..*Forms'tan yeniden hazırla\./)).toBeVisible();
  expect(await said(forms)).toEqual(["skyforms:mail:ready"]);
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
