/**
 * A send's content: each recipient's mail as it went out —
 * subject, HTML and plain text — opens from the send's page. Whoever reads
 * sends (skynotify:mails:read) opens every send's content as sent, a mail
 * with a code or a one-time link included; nothing is masked (B8).
 * Mail an older release masked opens as it was kept. The HTML is
 * shown in a sandboxed frame that reaches nothing on the network until the
 * operator asks for images: a tracking pixel must not count the operator as
 * the recipient. The mock API answers as skynotify-backend does.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { VIEWER } from "./fixtures/session";

const PIXEL_HOST = "iz.example.test";

/** The send's header opens its first recipient's mail (each recipient's own opens on their Posta takibi). */
async function openMail(page: Page, name: string) {
  await expect(page.getByRole("table", { name: "Alıcılar" }).getByRole("row", { name: new RegExp(name) }).first()).toBeVisible();
  await page.getByRole("toolbar", { name: "Gönderim eylemleri" }).getByRole("button", { name: "Postayı gör" }).click();
}

const facts = (page: Page) => page.getByRole("region", { name: "Ayrıntılar" });
const SOMEONE_ELSE = "0c9e4f6a-1b2d-4c3e-8f7a-9d0e1f2a3b4c";

function newsletter(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({
    name: "Bülten",
    subject: "{{.Heading}}",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: `<!DOCTYPE html><html><head><style>p{color:#222}</style></head><body><p>Merhaba {{.FullName}}, {{.Heading}}</p><img alt="logo" src="https://${PIXEL_HOST}/p.gif?to={{.Email}}"><script>document.body.dataset.ran = "1"</script></body></html>`,
    plainText: "Merhaba {{.FullName}}, {{.Heading}}",
  });
}

/**
 * The page's requests to the pixel's host: those the frame's content policy
 * stopped in the browser and those that went out (a .test name never
 * resolves, so none gets anywhere). Chromium reports a stopped one as a
 * request failed with "csp", or, when it stops it before any request exists
 * (as it does under the console's own policy, which the frame inherits), only
 * as the policy's console message naming the image.
 */
function watchPixel(page: Page) {
  const seen = { blocked: 0, sent: 0 };
  const isPixel = (url: string) => new URL(url).hostname === PIXEL_HOST;
  page.context().on("requestfailed", (request) => {
    if (!isPixel(request.url())) return;
    if (request.failure()?.errorText === "csp") seen.blocked += 1;
    else seen.sent += 1;
  });
  page.on("console", (message) => {
    const text = message.text();
    if (/Content Security Policy/.test(text) && text.includes(`https://${PIXEL_HOST}/`)) seen.blocked += 1;
  });
  page.context().on("requestfinished", (request) => {
    if (isPixel(request.url())) seen.sent += 1;
  });
  return seen;
}

test("the sender opens a recipient's mail as sent, with remote images held back until asked for", async ({ page, skynotify, signIn, place }) => {
  await signIn("sender");
  const pixel = watchPixel(page);
  const { id: templateId } = newsletter(skynotify);
  const listId = skynotify.addList({ name: "WebLab", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }, { full_name: "Ece Ak", email: "ece@ornek.com" }] });
  const sendId = skynotify.addSend({ templateId, listId, variables: { Heading: "Ekim buluşması" }, sentBy: SOMEONE_ELSE });

  await page.goto(`/mail-tasks/show/${sendId}?tab=icerik`);
  await expect(facts(page).getByText(/Her alıcının postasını gönderildiği hâliyle açabilirsin\. İçerik .+ tarihine kadar saklanır\./)).toBeVisible();

  await openMail(page, "Ali Can");
  const dialog = page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Ekim buluşması", { exact: true })).toBeVisible();

  const frame = dialog.locator("iframe");
  // In the panel the mail is written into the module's own page (module/public/mail-frame.html), which keeps it as still
  await expect(frame).toHaveAttribute("sandbox", place === "site" ? "" : "allow-scripts");
  if (place === "site") await expect(frame).toHaveAttribute("srcdoc", /^<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;/);
  await expect(frame.contentFrame().getByText("Merhaba Ali Can, Ekim buluşması")).toBeVisible();
  // Nothing written in the mail runs
  await expect(frame.contentFrame().locator("body")).not.toHaveAttribute("data-ran");
  await expect(dialog.getByText(/Resimler ve dış içerik engellendi/)).toBeVisible();
  // The frame tries the image and its policy stops it in the browser: nothing goes out.
  await expect.poll(() => pixel.blocked).toBeGreaterThan(0);
  expect(pixel.sent).toBe(0);

  await dialog.getByRole("button", { name: "Resimleri göster" }).click();
  if (place === "site") await expect(frame).toHaveAttribute("srcdoc", /img-src data: https:/);
  await expect.poll(() => pixel.sent).toBeGreaterThan(0);
  await expect(dialog.getByRole("button", { name: "Resimleri gizle" })).toBeVisible();

  await dialog.getByRole("button", { name: "Düz metin" }).click();
  await expect(dialog.locator("pre")).toHaveText("Merhaba Ali Can, Ekim buluşması");
});

function resetMail(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({
    name: "Keycloak · Parola Sıfırlama",
    key: "keycloak.reset-password",
    system: true,
    contentSensitive: true,
    subject: "SKY LAB parola sıfırlama isteği",
    mainMode: "html",
    htmlContent: '<p>Merhaba {{.firstName}}, <a href="{{.link}}">sıfırla</a>: {{.link}}</p>',
    plainText: "Merhaba {{.firstName}}, {{.link}}",
  });
}

test("someone who only reads sends opens a mail with a one-time link as sent, and sees its recipients", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { id: templateId } = resetMail(skynotify);
  const sendId = skynotify.addSend({
    templateId,
    recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }],
    variables: { link: "https://sso.example.test/reset?key=deneme", firstName: "Ali" },
    sentBy: SOMEONE_ELSE,
  });

  await page.goto(`/mail-tasks/show/${sendId}?tab=icerik`);
  await expect(facts(page).getByText(/Her alıcının postasını gönderildiği hâliyle açabilirsin\./)).toBeVisible();
  await expect(page.getByRole("table", { name: "Alıcılar" }).getByRole("row", { name: /Ali Can/ })).toBeVisible();

  await openMail(page, "Ali Can");
  const dialog = page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" });
  await expect(dialog.getByText("SKY LAB parola sıfırlama isteği", { exact: true })).toBeVisible();
  await expect(dialog.locator("iframe").contentFrame().getByText(/reset\?key=deneme/)).toBeVisible();
  await dialog.getByRole("button", { name: "Düz metin" }).click();
  await expect(dialog.locator("pre")).toHaveText("Merhaba Ali, https://sso.example.test/reset?key=deneme");
  await expect(dialog.getByText(/gizlendi|maske/i)).toHaveCount(0);
});

test("a mail an older release masked opens as it was kept, with one line saying its codes and links do not come back", async ({ page, skynotify, signIn }) => {
  await signIn("admin");
  const { id: templateId } = resetMail(skynotify);
  const sendId = skynotify.addSend({
    templateId,
    recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }],
    variables: { link: "https://sso.example.test/reset?key=deneme", firstName: "Ali" },
    masked: true,
  });

  await page.goto(`/mail-tasks/show/${sendId}?tab=icerik`);
  await expect(facts(page)).toContainText(/İçerik\s*Kodlar ve bağlantılar eski sürümde gizlenmişti; geri gelmez\./);

  await openMail(page, "Ali Can");
  const dialog = page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" });
  await dialog.getByRole("button", { name: "Düz metin" }).click();
  await expect(dialog.locator("pre")).toHaveText("Merhaba Ali, ••••••");
  await expect(dialog.getByText("Kodlar ve bağlantılar eski sürümde gizlenmişti; geri gelmez.")).toBeVisible();
  await expect(dialog.getByText(/gizlendi|maske/i)).toHaveCount(0);
  expect(await page.content()).not.toContain("reset?key=deneme");
});

test("a mail with a code or a link emptied before such content was kept says in one line it is gone", async ({ page, skynotify, signIn }) => {
  await signIn("admin");
  const { id: templateId } = resetMail(skynotify);
  const sendId = skynotify.addSend({
    templateId,
    recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }],
    variables: { link: "https://sso.example.test/reset?key=deneme", firstName: "Ali" },
    cleared: true,
  });
  await page.goto(`/mail-tasks/show/${sendId}?tab=icerik`);
  await expect(facts(page).getByText(/^Silindi: kod ya da tek kullanımlık bağlantı/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Postayı gör" })).toHaveCount(0);
});

/** A welcome mail (single, shown) and a newsletter to a list, both sent by someone else, and an old newsletter of the viewer's the sweep emptied. */
function sends(skynotify: MockSkyNotify) {
  const { id: welcomeId } = skynotify.addTemplate({
    name: "Hoş Geldin",
    key: "core.welcome",
    system: true,
    contentSensitive: false,
    subject: "SKY LAB ekosistemine hoş geldin",
    mainMode: "html",
    htmlContent: "<p>Hoş geldin {{.FullName}}</p>",
    plainText: "Hoş geldin {{.FullName}}",
  });
  const welcome = skynotify.addSend({ templateId: welcomeId, recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }], sentBy: SOMEONE_ELSE });
  const { id: newsletterId } = newsletter(skynotify);
  const listId = skynotify.addList({ name: "WebLab", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }] });
  const listSend = skynotify.addSend({ templateId: newsletterId, listId, variables: { Heading: "Duyuru" }, sentBy: SOMEONE_ELSE });
  const old = skynotify.addSend({ templateId: newsletterId, listId, variables: { Heading: "Eski" }, sentBy: VIEWER.sub, cleared: true });
  return { welcome, listSend, old };
}

test("someone who only reads sends opens another's single mail and a list send, and an emptied send says why", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { welcome, listSend, old } = sends(skynotify);
  await page.goto(`/mail-tasks/show/${welcome}`);
  await openMail(page, "Ali Can");
  await expect(page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" }).locator("iframe").contentFrame().getByText("Hoş geldin Ali Can")).toBeVisible();

  await page.goto(`/mail-tasks/show/${listSend}`);
  await openMail(page, "Ece Ak");
  await expect(page.getByRole("dialog", { name: "Gönderilen posta · Ece Ak" }).getByText("Duyuru", { exact: true })).toBeVisible();

  await page.goto(`/mail-tasks/show/${old}?tab=icerik`);
  await expect(facts(page).getByText("Silindi: saklama süresi doldu.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Postayı gör" })).toHaveCount(0);
  await expect(page.getByText(/göremezsin/)).toHaveCount(0);
});

test("a mail that starts with a byte-order mark is held back all the same", async ({ page, skynotify, signIn, place }) => {
  await signIn("sender");
  const pixel = watchPixel(page);
  const { id: templateId } = skynotify.addTemplate({
    name: "Bülten",
    subject: "Duyuru",
    mainMode: "html",
    htmlContent: `\uFEFF<!DOCTYPE html><html><body><p>Merhaba {{.FullName}}</p><img alt="logo" src="https://${PIXEL_HOST}/bom.gif"></body></html>`,
    plainText: "Merhaba {{.FullName}}",
  });
  const listId = skynotify.addList({ name: "WebLab", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  const sendId = skynotify.addSend({ templateId, listId, sentBy: SOMEONE_ELSE });

  await page.goto(`/mail-tasks/show/${sendId}`);
  await openMail(page, "Ali Can");
  const frame = page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" }).locator("iframe");
  if (place === "site") await expect(frame).toHaveAttribute("srcdoc", /^<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;[^"]*"><meta name="referrer" content="no-referrer">\uFEFF<!DOCTYPE html>/);
  await expect(frame.contentFrame().getByText("Merhaba Ali Can")).toBeVisible();
  await expect.poll(() => pixel.blocked).toBeGreaterThan(0);
  expect(pixel.sent).toBe(0);
});

test("the template editor's switch records who opens a template's content, after asking; a credential template's stays on", async ({ page, skynotify, signIn, place }) => {
  test.skip(place === "panel", "the module has no templates yet");
  await signIn("writer");
  const { id: welcomeId } = skynotify.addTemplate({
    name: "Hoş Geldin",
    key: "core.welcome",
    system: true,
    contentSensitive: null,
    subject: "Hoş geldin",
    mainMode: "html",
    html: "<p>Hoş geldin {{.FullName}}</p>",
    htmlContent: "<p>Hoş geldin {{.FullName}}</p>",
    plainText: "Hoş geldin {{.FullName}}",
  });
  const toggles = () => skynotify.requests.filter((request) => request.method === "PUT" && request.path === `/templates/${welcomeId}/content-sensitive`);

  await page.goto(`/templates/edit/${welcomeId}`);
  const tab = page.getByRole("tab", { name: /^Gönderilen içerik/ });
  await expect(tab).not.toContainText("hassas");
  await tab.click();
  const panel = page.getByRole("region", { name: "Gönderilen içerik" });
  const toggle = panel.getByRole("switch", { name: /İçeriği açanları kaydet/ });
  await expect(panel).toContainText("Ayarlanmadı");
  await expect(toggle).not.toBeChecked();
  await expect(panel).toContainText("Bu ayar hiç değiştirilmedi.");

  // Asked first; cancelling writes nothing.
  await toggle.click();
  const record = page.getByRole("dialog", { name: "İçeriği açanlar kaydedilsin mi?" });
  await expect(record).toContainText("eskiler dahil, içeriğini panelde açan herkes kaydedilir");
  await expect(record).toContainText("bağlantı tıklamaları sayılmaz");
  await record.getByRole("button", { name: "İptal" }).click();
  await expect(toggle).not.toBeChecked();
  expect(toggles()).toHaveLength(0);

  await toggle.click();
  await page.getByRole("dialog", { name: "İçeriği açanlar kaydedilsin mi?" }).getByRole("button", { name: "Kaydı aç", exact: true }).click();
  await expect(toggle).toBeChecked();
  await expect(tab).toContainText("hassas");
  expect(toggles().map((request) => request.body)).toEqual([{ content_sensitive: true }]);

  await toggle.click();
  const stop = page.getByRole("dialog", { name: "İçeriği açanlar kaydedilmesin mi?" });
  await expect(stop).toContainText("kod ya da tek kullanımlık bağlantı varsa kapatma");
  await stop.getByRole("button", { name: "Kaydı kapat", exact: true }).click();
  await expect(toggle).not.toBeChecked();
  expect(toggles().map((request) => request.body)).toEqual([{ content_sensitive: true }, { content_sensitive: false }]);
  await expect(panel.getByText(/mask/i)).toHaveCount(0);
  // Who changed it and when, newest first (skynotify-backend ListContentSensitiveEvents).
  await expect(panel.getByRole("list", { name: "Değişiklikler" }).getByRole("listitem")).toHaveText([
    /^Sen: Kaydedilir → Kaydedilmez · /,
    /^Sen: Ayarlanmadı → Kaydedilir · /,
  ]);

  const { id: resetId } = skynotify.addTemplate({
    name: "Keycloak · Parola Sıfırlama",
    key: "keycloak.reset-password",
    system: true,
    contentSensitive: true,
    subject: "SKY LAB parola sıfırlama isteği",
    mainMode: "html",
    html: "<p>{{.link}}</p>",
    htmlContent: "<p>{{.link}}</p>",
    plainText: "{{.link}}",
  });
  await page.goto(`/templates/edit/${resetId}`);
  await expect(tab).toContainText("hassas");
  await tab.click();
  const locked = page.getByRole("region", { name: "Gönderilen içerik" });
  await expect(locked).toContainText("Açanlar kaydedilir");
  const lockedToggle = locked.getByRole("switch", { name: /İçeriği açanları kaydet/ });
  await expect(lockedToggle).toBeChecked();
  await expect(lockedToggle).toBeDisabled();
});

test("a reader sees the content switch and its changes on the read-only page, and cannot change it", async ({ page, skynotify, signIn, place }) => {
  test.skip(place === "panel", "the module has no templates yet");
  await signIn("reader");
  const { id } = skynotify.addTemplate({
    name: "Hoş geldin",
    key: "account.welcome",
    contentSensitive: true,
    subject: "Hoş geldin",
    mainMode: "html",
    html: "<p>Hoş geldin {{.FullName}}</p>",
    htmlContent: "<p>Hoş geldin {{.FullName}}</p>",
    plainText: "Hoş geldin {{.FullName}}",
  });
  skynotify.contentSensitiveEvents.set(id, [
    { id: "e1", actor: { kind: "operator", sub: "1b7e2d94-3c5a-4f08-8e61-2d9c4a7b3f10", name: "Mehmet Kaya" }, old_value: null, new_value: true, created_at: "2026-12-03T11:00:00Z" },
  ]);

  await page.goto(`/templates/show/${id}`);
  await page.getByRole("tab", { name: /^Gönderilen içerik/ }).click();
  const panel = page.getByRole("region", { name: "Gönderilen içerik" });
  await expect(panel.getByRole("switch", { name: /İçeriği açanları kaydet/ })).toBeDisabled();
  await expect(panel.getByRole("list", { name: "Değişiklikler" }).getByRole("listitem")).toHaveText([/^Mehmet Kaya: Ayarlanmadı → Kaydedilir · /]);
  expect(skynotify.requests.filter((request) => request.method === "PUT")).toEqual([]);
});
