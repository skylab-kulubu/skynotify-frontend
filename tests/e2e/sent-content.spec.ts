/**
 * A send's content (Yusuf, 2026-10-12): each recipient's mail as it went out —
 * subject, HTML and plain text — opens from the send's page. Mail that may
 * carry a code or a one-time link opens masked (2026-10-13): the server sends
 * every code and link as •••••• and the panel marks each. The HTML is shown in a
 * sandboxed frame that reaches nothing on the network until the operator asks
 * for images: a tracking pixel must not count the operator as the recipient.
 * The mock API decides who sees what as skynotify-backend does.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { VIEWER } from "./fixtures/session";

const PIXEL_HOST = "iz.example.test";

/** A recipient's row on the Alıcılar tab opens to their details; their mail opens from there. */
async function openMail(page: Page, name: string) {
  await page.getByRole("table", { name: "Alıcılar" }).getByRole("row", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: `${name}: içeriği gör` }).click();
}
const SOMEONE_ELSE = "0c9e4f6a-1b2d-4c3e-8f7a-9d0e1f2a3b4c";

function newsletter(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({
    name: "Bülten",
    subject: "{{.Heading}}",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: `<!DOCTYPE html><html><head><style>p{color:#222}</style></head><body><p>Merhaba {{.FullName}}, {{.Heading}}</p><img alt="logo" src="https://${PIXEL_HOST}/p.gif?to={{.Email}}"></body></html>`,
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

test("the sender opens a recipient's mail as sent, with remote images held back until asked for", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const pixel = watchPixel(page);
  const { id: templateId } = newsletter(skynotify);
  const listId = skynotify.addList({ name: "WebLab", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }, { full_name: "Ece Ak", email: "ece@ornek.com" }] });
  const sendId = skynotify.addSend({ templateId, listId, variables: { Heading: "Ekim buluşması" }, sentBy: SOMEONE_ELSE });

  await page.goto(`/mail-tasks/show/${sendId}?tab=icerik`);
  await expect(page.getByText(/Her alıcının postasını gönderildiği hâliyle açabilirsin\. İçerik .+ tarihine kadar saklanır\./)).toBeVisible();
  await page.getByRole("navigation", { name: "Gönderim bölümleri" }).getByRole("link", { name: /Alıcılar/ }).click();

  await openMail(page, "Ali Can");
  const dialog = page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Ekim buluşması", { exact: true })).toBeVisible();

  const frame = dialog.locator("iframe");
  await expect(frame).toHaveAttribute("sandbox", "");
  const srcdoc = await frame.getAttribute("srcdoc");
  expect(srcdoc).toMatch(/^<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;/);
  await expect(frame.contentFrame().getByText("Merhaba Ali Can, Ekim buluşması")).toBeVisible();
  await expect(dialog.getByText(/Resimler ve dış içerik engellendi/)).toBeVisible();
  // The frame tries the image and its policy stops it in the browser: nothing goes out.
  await expect.poll(() => pixel.blocked).toBeGreaterThan(0);
  expect(pixel.sent).toBe(0);

  await dialog.getByRole("button", { name: "Resimleri göster" }).click();
  await expect(frame).toHaveAttribute("srcdoc", /img-src data: https:/);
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

test("a mail with a code or a one-time link opens whole, its link masked and marked, never sent unmasked", async ({ page, skynotify, signIn }) => {
  await signIn("admin");
  const { id: templateId } = resetMail(skynotify);
  const sendId = skynotify.addSend({
    templateId,
    recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }],
    variables: { link: "https://sso.example.test/reset?key=secret", firstName: "Ali" },
  });
  const answers: string[] = [];
  page.on("response", async (response) => {
    if (response.url().includes("/content")) answers.push(await response.text());
  });

  await page.goto(`/mail-tasks/show/${sendId}?tab=icerik`);
  await expect(page.getByText(/kodlar ve tek kullanımlık bağlantılar güvenlik için gizlendi/)).toBeVisible();
  await expect(page.getByText(/içeriği gizli/)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Gönderim bölümleri" }).getByRole("link", { name: /Alıcılar/ }).click();

  await openMail(page, "Ali Can");
  const dialog = page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" });
  await expect(dialog.getByText(/Kodlar ve tek kullanımlık bağlantılar güvenlik için gizlendi/)).toBeVisible();
  await expect(dialog.getByText(/Gizlenen alanlar: link/)).toBeVisible();
  const frame = dialog.locator("iframe").contentFrame();
  await expect(frame.getByText(/Merhaba Ali/)).toBeVisible();
  await expect(frame.locator("mark[data-skynotify-masked]").first()).toHaveText("••••••");

  await dialog.getByRole("button", { name: "Düz metin" }).click();
  await expect(dialog.locator("pre")).toHaveText("Merhaba Ali, ••••••");
  await expect(dialog.locator("pre mark[data-skynotify-masked]")).toHaveText("••••••");

  expect(answers.length).toBeGreaterThan(0);
  for (const answer of answers) expect(answer).not.toContain("reset?key=secret");
  expect(await page.content()).not.toContain("reset?key=secret");
});

test("a mail with a code or a link emptied before such content was kept says it was not kept", async ({ page, skynotify, signIn }) => {
  await signIn("admin");
  const { id: templateId } = resetMail(skynotify);
  const sendId = skynotify.addSend({
    templateId,
    recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }],
    variables: { link: "https://sso.example.test/reset?key=secret", firstName: "Ali" },
    cleared: true,
  });
  await page.goto(`/mail-tasks/show/${sendId}?tab=icerik`);
  await expect(page.getByText(/Bu postanın içeriği saklanmadı/)).toBeVisible();
  await expect(page.getByText(/içeriği gizli/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /içeriği gör/ })).toHaveCount(0);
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

test("someone who sends to lists cannot open another's single mail, and an emptied send says why", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { welcome, old } = sends(skynotify);
  await page.goto(`/mail-tasks/show/${welcome}?tab=icerik`);
  await expect(page.getByText(/Bu gönderimin içeriğini göremezsin/)).toBeVisible();
  await expect(page.getByRole("button", { name: /içeriği gör/ })).toHaveCount(0);
  await page.goto(`/mail-tasks/show/${old}?tab=icerik`);
  await expect(page.getByText(/İçerik saklama süresi dolduğu için silindi/)).toBeVisible();
  await expect(page.getByRole("button", { name: /içeriği gör/ })).toHaveCount(0);
});

test("someone who only reads sends cannot open a list send's content", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { listSend } = sends(skynotify);
  await page.goto(`/mail-tasks/show/${listSend}?tab=icerik`);
  await expect(page.getByText(/Bu gönderimin içeriğini göremezsin/)).toBeVisible();
  await expect(page.getByRole("button", { name: /içeriği gör/ })).toHaveCount(0);
});

test("the administrator opens a single mail whose template may be shown", async ({ page, skynotify, signIn }) => {
  await signIn("admin");
  const { welcome } = sends(skynotify);
  await page.goto(`/mail-tasks/show/${welcome}`);
  await openMail(page, "Ali Can");
  const dialog = page.getByRole("dialog", { name: "Gönderilen posta · Ali Can" });
  await expect(dialog.getByText("SKY LAB ekosistemine hoş geldin", { exact: true })).toBeVisible();
  await expect(dialog.locator("iframe").contentFrame().getByText("Hoş geldin Ali Can")).toBeVisible();
});

test("a mail that starts with a byte-order mark is held back all the same", async ({ page, skynotify, signIn }) => {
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
  await expect(frame).toHaveAttribute("srcdoc", /^<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;[^"]*"><meta name="referrer" content="no-referrer">\uFEFF<!DOCTYPE html>/);
  await expect(frame.contentFrame().getByText("Merhaba Ali Can")).toBeVisible();
  await expect.poll(() => pixel.blocked).toBeGreaterThan(0);
  expect(pixel.sent).toBe(0);
});

test("the template editor's switch shows or hides a template's content, after asking; a credential template's stays off", async ({ page, skynotify, signIn }) => {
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
  const panel = page.getByRole("region", { name: "Gönderilen içerik" });
  const toggle = panel.getByRole("switch", { name: /İçerik panelde maskesiz görünsün/ });
  await expect(panel).toContainText("Ayarlanmadı");
  // Closed until asked for.
  await panel.locator("summary").click();
  await expect(toggle).not.toBeChecked();

  // Asked first; cancelling writes nothing.
  await toggle.click();
  const ask = page.getByRole("dialog", { name: "İçerik panelde maskesiz görünsün mü?" });
  await expect(ask).toContainText("kod ya da tek kullanımlık bağlantı varsa açma");
  await ask.getByRole("button", { name: "İptal" }).click();
  await expect(toggle).not.toBeChecked();
  expect(toggles()).toHaveLength(0);

  await toggle.click();
  await page.getByRole("dialog", { name: "İçerik panelde maskesiz görünsün mü?" }).getByRole("button", { name: "Maskesiz göster" }).click();
  await expect(toggle).toBeChecked();
  expect(toggles().map((request) => request.body)).toEqual([{ content_sensitive: false }]);

  await toggle.click();
  const hide = page.getByRole("dialog", { name: "İçerik maskelensin mi?" });
  await expect(hide).toContainText("kodlar ve tek kullanımlık bağlantılar gizlenir");
  await expect(hide).toContainText("gizlenen değerler geri gelmez");
  await hide.getByRole("button", { name: "Maskele" }).click();
  await expect(toggle).not.toBeChecked();
  expect(toggles().map((request) => request.body)).toEqual([{ content_sensitive: false }, { content_sensitive: true }]);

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
  const locked = page.getByRole("region", { name: "Gönderilen içerik" });
  await expect(locked).toContainText("her zaman maskeli açılır");
  await locked.locator("summary").click();
  await expect(locked.getByRole("switch", { name: /İçerik panelde maskesiz görünsün/ })).toBeDisabled();
});
