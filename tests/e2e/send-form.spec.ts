/**
 * The send form (ticket 16): a Mail template or a free announcement, to a
 * mailing list or to people one by one, in three steps: Kime, İçerik,
 * Gözden geçir (Notify yeni gönderim, 2026-12-01). superadmin links an
 * Event's list to /mail-tasks/create?mail_list_id=<id>, so that list is
 * preselected and the form opens on İçerik. A free
 * announcement's body is written in the Visual editor and goes out as
 * markup the server's allow-list keeps. People are sent to one by one, and
 * one who fails does not stop the others. A send that may already be open is
 * never sent again without a confirmation that says it may mail someone twice.
 */
import type { Page } from "@playwright/test";
import { TEAMS } from "./ekran/veri";
import { asksFirst, discardQuestion, expect, preview, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";

/** free.basic as the Template seed publishes it, trimmed to what the form reads. */
function freeBasic(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "jsx",
    jsx: "export default () => null;",
    htmlContent:
      '<!DOCTYPE html><html><body style="font-family:sans-serif"><p style="display:none">{{.Subject}}</p>' +
      '{{if .Heading}}<h1>{{.Heading}}</h1>{{end}}<div class="t-body">{{safeHTML .BodyHtml}}</div>' +
      '{{if .CtaUrl}}<a href="{{.CtaUrl}}">{{if .CtaLabel}}{{.CtaLabel}}{{end}}</a>{{end}}' +
      "<p>Bu e-postayı SKY LAB üyesi olduğun için alıyorsun.</p></body></html>",
    plainText: "{{safeHTML .BodyHtml}}",
  });
}

function reminder(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({
    name: "Etkinlik hatırlatması",
    key: "event.reminder",
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: '<p>Merhaba {{.FullName}}, {{.EventName}} yarın.</p><p><a href="{{.DetailsUrl}}">Ayrıntılar</a></p>',
    plainText: "Merhaba {{.FullName}}, {{.EventName}} yarın.",
  });
}

const PARTICIPANTS = [
  { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
  { full_name: "Ali Can", email: "ali@ornek.com" },
  { full_name: "Zeynep Kaya", email: "zeynep@ornek.com" },
];

const SERVER_ERROR = { status: 500, body: { code: "server.internal_server_error", message: "boom" } };

const listRadio = (page: Page, name: string) =>
  page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: new RegExp(name) });

const body = (page: Page) => page.getByRole("textbox", { name: "Gövde" });
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Görsel düzenleyici araçları" });
const send = (page: Page) => page.getByRole("button", { name: "Gönder…", exact: true });
const dialog = (page: Page, name = "Şimdi gönder (onaysız)") => page.getByRole("dialog", { name });
const step = (page: Page) => page.locator('[aria-current="step"]');
/** Devam: on to the next step. */
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();
/** From İçerik back to Kime. */
const changeAudience = (page: Page) => page.getByRole("button", { name: "Değiştir", exact: true }).click();
const review = (page: Page) => page.getByRole("region", { name: "Gözden geçir" });

async function typeWith(page: Page, mark: "Kalın" | "İtalik", text: string) {
  await toolbar(page).getByRole("button", { name: mark }).click();
  await page.keyboard.type(text);
  await toolbar(page).getByRole("button", { name: mark }).click();
}

async function pickReminder(page: Page) {
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: /Etkinlik hatırlatması/ }).check();
}

test("superadmin's link preselects the list, and so does the list's own Yeni gönderim", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  freeBasic(skynotify);
  skynotify.addList({ name: "Beta kullanıcıları", recipients: PARTICIPANTS.slice(0, 1) });
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  const weblab = skynotify.addList({ name: "WEBLAB", source: "keycloak", groupPath: "/UYELER/ARGE/WEBLAB", recipients: PARTICIPANTS.slice(0, 2) });

  // The list is settled: the form opens on İçerik, the list named above it.
  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await expect(step(page)).toHaveText(/İçerik/);
  await expect(page.getByText(/^Kime:\s*GECEKODU katılımcıları\s*3 kişi$/)).toBeVisible();
  await changeAudience(page);
  await expect(step(page)).toHaveText(/Kime/);
  await expect(listRadio(page, "GECEKODU katılımcıları")).toBeChecked();
  await expect(listRadio(page, "Beta kullanıcıları")).not.toBeChecked();
  await expect(page.getByText("3 kişi", { exact: true })).toBeVisible();

  // A Keycloak group is sent to as its members, from its own page too.
  await page.goto(`/mailing-lists/show/${weblab}`);
  await page.getByRole("main").getByRole("button", { name: "Bu listeye gönder" }).click();
  await expect(page).toHaveURL(`/mail-tasks/create?mail_list_id=${weblab}`);
  await changeAudience(page);
  await expect(listRadio(page, "WEBLAB")).toBeChecked();
  await expect(page.getByText("2 üye", { exact: true })).toBeVisible();

  // A list that is gone is said to be, and nothing is picked for the sender: the form opens on Kime.
  await page.goto("/mail-tasks/create?mail_list_id=3f0c1a52-0000-4000-8000-00000000dead");
  await expect(step(page)).toHaveText(/Kime/);
  await expect(page.getByText("Bağlantıdaki liste bulunamadı")).toBeVisible();
  await expect(page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { checked: true })).toHaveCount(0);
});

test("a list is picked by its name, a club group said to be one; then a template by its name, a System one tagged", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  skynotify.addTemplate({
    name: "Sandbox testi",
    key: "sandbox.test",
    subject: "Sandbox",
    mainMode: "html",
    html: "<p>Sandbox gövdesi</p>",
    htmlContent: "<p>Sandbox gövdesi</p>",
    plainText: "Sandbox gövdesi",
  });
  skynotify.addTemplate({
    name: "Onay sonucu",
    key: "mail.approval-resolved",
    system: true,
    subject: "Onay",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: "<p>Onaylandı.</p>",
    plainText: "Onaylandı.",
  });
  skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  skynotify.addList({ name: "WEBLAB", source: "keycloak", groupPath: "/UYELER/ARGE/WEBLAB", recipients: PARTICIPANTS.slice(0, 2) });

  // Kime: nothing picked holds the form there.
  await page.goto("/mail-tasks/create");
  await expect(step(page)).toHaveText(/Kime/);
  await next(page);
  await expect(page.getByText("Gönderilecek listeyi seç.")).toBeVisible();
  await expect(step(page)).toHaveText(/Kime/);

  const lists = page.getByRole("group", { name: "Liste", exact: true });
  const weblab = lists.getByRole("radio", { name: "WEBLAB", exact: true });
  await weblab.check();
  await expect(weblab).toBeChecked();
  await expect(weblab).toHaveAccessibleDescription("Kulüp grubu");
  await expect(lists).not.toContainText("/UYELER/ARGE/WEBLAB");
  await expect(page.getByText("2 üye", { exact: true })).toBeVisible();
  await expect(lists.getByRole("radio", { name: "GECEKODU katılımcıları", exact: true })).toHaveAccessibleDescription("");
  await next(page);

  await expect(step(page)).toHaveText(/İçerik/);
  await expect(page.getByText(/^Kime:\s*WEBLAB\s*2 kişi$/)).toBeVisible();
  const templates = page.getByRole("group", { name: "Şablon", exact: true });
  const sandbox = templates.getByRole("radio", { name: "Sandbox testi", exact: true });
  await sandbox.check();
  await expect(sandbox).toBeChecked();
  // A template's key is the template screens' business: the picker says the name alone.
  await expect(sandbox).toHaveAccessibleDescription("");
  await expect(templates).not.toContainText("sandbox.test");
  await expect(preview(page, "Gönderim önizlemesi")).toContainText("Sandbox gövdesi");
  await expect(templates.getByRole("radio", { name: "Onay sonucu", exact: true })).toHaveAccessibleDescription("Sistem");

  // Back and forth keeps what was picked.
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await expect(weblab).toBeChecked();
  await next(page);
  await expect(sandbox).toBeChecked();
});

test("a free announcement written in the Visual editor goes to a list as the allow-listed markup", async ({ page, skynotify, signIn }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn("sender");
  const free = freeBasic(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });

  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await expect(page.getByRole("radio", { name: /^Serbest duyuru/ })).toBeChecked();
  // The fields say what they are, not the template's variables; the heading and the button wait until asked for.
  await expect(page.getByText(/\{\{\./)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Başlık", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Buton bağlantısı")).toHaveCount(0);
  await page.getByLabel("Konu").fill("GECEKODU başvuruları açıldı");

  // Only what the server keeps is offered: no variables, sections, images, rules or house buttons.
  await body(page).click();
  // The editor's own <style> passes the page's content policy
  await expect(body(page)).toHaveCSS("white-space", "break-spaces");
  for (const missing of ["Değişken ekle", "Görsel ekle", "Ayraç ekle", "Koşullu bölüm ekle", "Buton ekle"]) {
    await expect(toolbar(page).getByRole("button", { name: missing })).toHaveCount(0);
  }

  await toolbar(page).getByRole("radio", { name: "Başlık", exact: true }).click();
  await page.keyboard.type("Başvurular açıldı");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Davutpaşa'da, son gün ");
  await typeWith(page, "Kalın", "5 Nisan");
  await page.keyboard.type(". Ayrıntılar burada");
  for (let step = 0; step < "burada".length; step += 1) await page.keyboard.press("Shift+ArrowLeft");
  await toolbar(page).getByRole("button", { name: "Bağlantı" }).click();
  await page.getByLabel("Bağlantı adresi").fill("https://skyl.app/gecekodu?kaynak=mail&tur='duyuru'");
  await page.getByRole("button", { name: "Bağlantıyı uygula" }).click();
  await expect(body(page)).toBeFocused();
  // Typing on after a link follows it: the link's text stays as it was.
  await page.keyboard.type(".");
  await expect(body(page).getByRole("link", { name: "burada", exact: true })).toBeVisible();
  // A line break inside the paragraph, then a bulleted list.
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Kontenjan sınırlı.");
  await page.keyboard.press("Enter");
  await toolbar(page).getByRole("button", { name: "Madde listesi" }).click();
  await page.keyboard.type("24 saat");
  await page.keyboard.press("Enter");
  await page.keyboard.type("3–5 kişilik takımlar");
  // An empty item ends the list; then a sub-heading and a quote.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await toolbar(page).getByRole("radio", { name: "Alt başlık" }).click();
  await expect(toolbar(page).getByRole("radio", { name: "Alt başlık" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.type("Program");
  await page.keyboard.press("Enter");
  await toolbar(page).getByRole("button", { name: "Alıntı" }).click();
  await page.keyboard.type("Bir gecede bir ürün.");

  // The preview is the published free.basic with exactly this body.
  await expect(page.getByText(/^Konu\s*GECEKODU başvuruları açıldı$/)).toBeVisible();
  const mail = preview(page, "Gönderim önizlemesi");
  await expect(mail.locator("h2")).toHaveText("Başvurular açıldı");
  await expect(mail.locator("li")).toHaveText(["24 saat", "3–5 kişilik takımlar"]);
  await expect(mail.locator("h3")).toHaveText("Program");
  await expect(mail.locator("blockquote")).toHaveText("Bir gecede bir ürün.");
  await expect(mail.getByRole("link", { name: "burada" })).toBeVisible();

  // Gözden geçir reads the send back; the dialog only asks.
  await next(page);
  await expect(review(page)).toContainText("GECEKODU katılımcıları · 3 kişi");
  await expect(review(page)).toContainText("GECEKODU başvuruları açıldı");
  await expect(review(page)).not.toContainText("Göndermeden önce bak");
  await send(page).click();
  await expect(dialog(page)).toContainText("Serbest duyuru “GECEKODU başvuruları açıldı”");
  await expect(dialog(page)).toContainText("“GECEKODU katılımcıları” listesi (3 kişi)");
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();

  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  await expect(page.getByRole("status").filter({ hasText: "Gönderime alındı" })).toHaveText(
    "Gönderime alındı: Serbest duyuru “GECEKODU başvuruları açıldı”, “GECEKODU katılımcıları” listesine.",
  );

  const sends = skynotify.sendRequests();
  expect(sends.map((request) => request.path)).toEqual(["/mail_tasks"]);
  expect(sends[0].body).toEqual({
    template_id: free.id,
    mail_list_id: gecekodu,
    body_variables: {
      Subject: "GECEKODU başvuruları açıldı",
      Heading: "",
      BodyHtml:
        "<h2>Başvurular açıldı</h2>" +
        "<p>Davutpaşa&#39;da, son gün <strong>5 Nisan</strong>. Ayrıntılar " +
        '<a href="https://skyl.app/gecekodu?kaynak=mail&amp;tur=%27duyuru%27">burada</a>.<br>Kontenjan sınırlı.</p>' +
        "<ul><li>24 saat</li><li>3–5 kişilik takımlar</li></ul>" +
        "<h3>Program</h3>" +
        "<blockquote>Bir gecede bir ürün.</blockquote>",
      CtaUrl: "",
      CtaLabel: "",
    },
  });
  expect(errors).toEqual([]);
});

// A free announcement greets each recipient by name. The mailer fills the tag
// per recipient; the preview fills it with the sample recipient's name.
test("a free announcement greets each recipient by name, in its subject and in its body", async ({ page, skynotify, signIn }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn("sender");
  const free = freeBasic(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });

  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await page.getByLabel("Konu").fill("Sayın ");
  // The subject's own button; the body's toolbar has one too.
  const subject = page.locator("div", { has: page.getByLabel("Konu") }).last();
  await subject.getByRole("button", { name: "Alıcının adını ekle" }).click();
  await page.getByLabel("Adı olmayan alıcıya").fill('kat"ılımcı');
  await expect(page.getByText("Bu metin ad yerine yazılamaz.")).toBeVisible();
  await page.getByLabel("Adı olmayan alıcıya").fill("katılımcı");
  await page.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(page.getByLabel("Konu")).toHaveValue('Sayın {{or .FullName "katılımcı"}}');

  // The body's editor offers the recipient's name and no other variable.
  await body(page).click();
  await expect(toolbar(page).getByRole("button", { name: "Değişken ekle" })).toHaveCount(0);
  await page.keyboard.type("Merhaba ");
  await toolbar(page).getByRole("button", { name: "Alıcının adını ekle" }).click();
  await page.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(body(page).getByLabel("Alıcının adı", { exact: true })).toBeVisible();
  await body(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(", kaydın alındı.");

  // The preview reads as the sample recipient gets it.
  await expect(page.getByText(/^Konu\s*Sayın Ayşe Yılmaz$/)).toBeVisible();
  const mail = preview(page, "Gönderim önizlemesi");
  await expect(mail.locator(".t-body p")).toHaveText("Merhaba Ayşe Yılmaz, kaydın alındı.");

  await next(page);
  await expect(review(page)).toContainText("Sayın Ayşe Yılmaz");
  await send(page).click();
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  const sends = skynotify.sendRequests();
  expect(sends[0].body).toMatchObject({
    template_id: free.id,
    body_variables: { Subject: 'Sayın {{or .FullName "katılımcı"}}', BodyHtml: "<p>Merhaba {{.FullName}}, kaydın alındı.</p>" },
  });
  expect(errors).toEqual([]);
});

test("a free announcement's heading and button wait behind their own buttons, and go once added", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const free = freeBasic(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });

  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await page.getByLabel("Konu").fill("Başvurular açıldı");
  await body(page).click();
  await page.keyboard.type("Merhaba.");
  await page.getByRole("button", { name: "Başlık ekle" }).click();
  await expect(page.getByRole("textbox", { name: "Başlık", exact: true })).toBeFocused();
  await page.getByRole("textbox", { name: "Başlık", exact: true }).fill("GECEKODU 2026");
  await page.getByRole("button", { name: "Buton ekle" }).click();
  await expect(page.getByLabel("Buton bağlantısı")).toBeFocused();
  await page.getByLabel("Buton bağlantısı").fill("https://skyl.app/gecekodu");
  await page.getByLabel("Buton yazısı").fill("Başvur");
  await expect(page.getByRole("button", { name: /ekle$/ }).filter({ hasText: /Başlık|Buton/ })).toHaveCount(0);
  await expect(preview(page, "Gönderim önizlemesi").locator("h1")).toHaveText("GECEKODU 2026");

  // Filled, they stay in view when the sender comes back.
  await next(page);
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await expect(page.getByLabel("Buton yazısı")).toHaveValue("Başvur");
  await next(page);
  await send(page).click();
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  expect(skynotify.sendRequests()[0].body).toEqual({
    template_id: free.id,
    mail_list_id: gecekodu,
    body_variables: {
      Subject: "Başvurular açıldı",
      Heading: "GECEKODU 2026",
      BodyHtml: "<p>Merhaba.</p>",
      CtaUrl: "https://skyl.app/gecekodu",
      CtaLabel: "Başvur",
    },
  });
});

test("the statement a send needs stays in view; its category and tracking wait under Diğer seçenekler and are read back", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const free = freeBasic(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  // A backend that takes a purpose and tracks a send when asked.
  await page.route(`${E2E_API_URL}/mail_tasks/tracking-mode`, (route) =>
    route.fulfill({ json: { tracking_available: true, tracking_always: false, purpose_available: true, list_consent_available: true } }),
  );

  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await page.getByLabel("Konu").fill("Başvurular açıldı");
  await body(page).click();
  await page.keyboard.type("Merhaba.");
  await next(page);

  await expect(review(page)).toContainText(/Amaç\s*Duyuru/);
  await expect(review(page)).toContainText(/Kategori\s*Kulüp geneli · Duyuru/);
  await expect(review(page)).toContainText("Takip edilmez");
  // The guests a duyuru skips are said in view, not under the closed options.
  const guests = page.getByText("Hesabı olmayan ve geçerli duyuru izni bulunmayan alıcılar atlanır.");
  await expect(guests).toBeVisible();
  await expect(page.getByRole("button", { name: "Kulüp geneli" })).toBeHidden();
  await expect(page.getByLabel("Açılma ve tıklama takibi")).toBeHidden();
  const statement = page.getByLabel("Postanın asıl amacı tanıtım değildir. Kısa sponsor teşekkürü ve logo serbesttir.");
  await expect(statement).toBeVisible();
  await expect(page.getByRole("button", { name: "Onaya sun…" })).toBeDisabled();
  await expect(page.getByText("Tanıtım beyanını işaretle.")).toBeVisible();
  await statement.check();

  await page.getByText("Diğer seçenekler").click();
  await page.getByRole("button", { name: "Haber", exact: true }).click();
  await page.getByLabel("Açılma ve tıklama takibi").check();
  await expect(review(page)).toContainText(/Kategori\s*Kulüp geneli · Haber/);
  // Every recipient is tracked, with an account or not: no one is said to be left out.
  await expect(review(page)).toContainText("Takip edilir");
  await expect(review(page)).not.toContainText(/takip edilmez/i);
  // The own event statement lifts the guests' consent: the read-back says so, and no guest is skipped.
  await page.getByLabel("Bu posta listenin oluşturulduğu etkinlik ya da çalışmayla ilgili (oturum saati, yer değişikliği, iptal).").check();
  await expect(review(page)).toContainText(/Beyan\s*Listenin etkinliği ya da çalışmasıyla ilgili; duyuru izni olmayan misafirlere de gider\./);
  await expect(guests).toHaveCount(0);

  await page.getByRole("button", { name: "Onaya sun…" }).click();
  await dialog(page, "Onaya sun").getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  expect(skynotify.requests.filter((request) => request.method === "POST" && request.path === "/mail_approvals").map((request) => request.body)).toEqual([
    {
      template_id: free.id,
      mail_list_id: gecekodu,
      body_variables: { Subject: "Başvurular açıldı", Heading: "", BodyHtml: "<p>Merhaba.</p>", CtaUrl: "", CtaLabel: "" },
      tracking: true,
      purpose: "duyuru",
      category: "club:haber",
      commercial_content_absent: true,
      own_event_statement: true,
    },
  ]);
});

/** From Kime to Gözden geçir with Etkinlik hatırlatması, to one person: to people it counts as sensitive, as it says nothing of its content. */
async function reminderToOnePerson(page: Page) {
  await page.goto("/mail-tasks/create");
  await page.getByRole("radio", { name: "Kişiler", exact: true }).click();
  await page.getByLabel("1. kişinin adı soyadı").fill("Ayşe Yılmaz");
  await page.getByLabel("1. kişinin e-posta adresi").fill("ayse@ornek.com");
  await next(page);
  await pickReminder(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await page.getByLabel("Details url").fill("https://skyl.app/gecekodu");
  await next(page);
}

test("a sensitive mail to one person may be tracked: opens only, and it may wait in the bulk lane", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  freeBasic(skynotify);
  reminder(skynotify);
  skynotify.openTracking();
  await page.setViewportSize({ width: 375, height: 812 });
  await reminderToOnePerson(page);

  await expect(review(page)).toContainText("Takip edilmez");
  await expect(review(page)).not.toContainText("Yalnız açılma sayılır");
  // By the keyboard: the options open, and the box is ticked.
  await page.locator("summary", { hasText: "Diğer seçenekler" }).press("Enter");
  const box = page.getByRole("checkbox", { name: "Açılma takibi", exact: true });
  await box.press("Space");
  await expect(box).toBeChecked();
  await expect(review(page)).toContainText("Takip edilir");
  await expect(review(page)).not.toContainText(/takip edilmez/i);
  await expect(review(page)).toContainText("Yalnız açılma sayılır, bağlantılar sayılmaz.");
  await expect(review(page)).toContainText("Takip edilen posta toplu sırada bekleyebilir.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await send(page).click();
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect.poll(() => skynotify.requests.filter((request) => request.method === "POST" && request.path === "/mail_tasks/single").map((request) => (request.body as { tracking?: boolean }).tracking)).toEqual([true]);
});

test("while every send is tracked there is no box, and nothing is said of waiting", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  freeBasic(skynotify);
  reminder(skynotify);
  skynotify.openTracking({ always: true });
  await reminderToOnePerson(page);

  await expect(review(page)).toContainText("Takip edilir");
  await expect(review(page)).not.toContainText(/takip edilmez/i);
  await expect(review(page)).toContainText("Yalnız açılma sayılır, bağlantılar sayılmaz.");
  await expect(review(page)).not.toContainText("toplu sırada");
  await expect(page.getByText("Diğer seçenekler")).toHaveCount(0);
});

test("a list send that may already be open is held back until a re-send is confirmed", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  freeBasic(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  skynotify.refuseListSend(SERVER_ERROR);

  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await page.getByLabel("Konu").fill("Duyuru");
  await body(page).click();
  await page.keyboard.type("Merhaba.");
  await next(page);
  await send(page).click();
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();

  const held = page.getByRole("status").filter({ hasText: "Bu listeye gönderim açılmış olabilir." });
  await expect(held).toContainText("Sunucu bir hatayla yanıt verdi (HTTP 500). Gönderim açılmış olabilir.");
  await expect(held).toContainText("Gönderimler listesine bak");
  await expect(send(page)).toBeDisabled();
  expect(skynotify.sendRequests()).toHaveLength(1);

  await held.getByRole("button", { name: "Yine de yeniden gönder…" }).click();
  const again = dialog(page, "Listeye yeniden gönder");
  await expect(again).toContainText("Yeniden göndermek listedeki herkese aynı postayı ikinci kez gönderebilir.");
  await expect(again).toContainText("“GECEKODU katılımcıları” listesi (3 kişi)");
  await again.getByRole("button", { name: "Yine de yeniden gönder" }).click();

  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  expect(skynotify.sendRequests().map((request) => request.path)).toEqual(["/mail_tasks", "/mail_tasks"]);
});

test("people are sent to one by one; one whose send may be open is said so, and sent again only when confirmed", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  freeBasic(skynotify);
  const { id } = reminder(skynotify);
  skynotify.refuseSingle("ali@ornek.com", SERVER_ERROR);

  await page.goto("/mail-tasks/create");
  await page.getByRole("radio", { name: "Kişiler", exact: true }).click();

  // An address that is not one holds Kime, and the focus goes to it; Enter goes on as Devam does.
  await page.getByLabel("1. kişinin e-posta adresi").fill("ayse@ornek.com");
  await page.getByRole("button", { name: "Kişi ekle" }).click();
  await page.getByLabel("2. kişinin adı soyadı").fill("Ali Can");
  await page.getByLabel("2. kişinin e-posta adresi").fill("ali@");
  await page.getByLabel("2. kişinin e-posta adresi").press("Enter");
  await expect(page.getByText("Geçerli bir e-posta adresi gir.")).toBeVisible();
  await expect(page.getByLabel("2. kişinin e-posta adresi")).toBeFocused();
  await expect(step(page)).toHaveText(/Kime/);

  await page.getByLabel("2. kişinin e-posta adresi").fill("ali@ornek.com");
  await page.getByRole("button", { name: "Kişi ekle" }).click();
  await page.getByLabel("3. kişinin adı soyadı").fill("Zeynep Kaya");
  await page.getByLabel("3. kişinin e-posta adresi").fill("zeynep@ornek.com");
  await next(page);

  // An empty field holds İçerik only when it is a Required variable; then the review points out the missing name.
  await expect(page.getByText(/^Kime:\s*Kişiler\s*3 kişi$/)).toBeVisible();
  await pickReminder(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await page.getByLabel("Details url").fill("https://skyl.app/gecekodu");
  await next(page);
  await expect(review(page)).toContainText("Göndermeden önce bak");
  await expect(review(page)).toContainText("1. kişi (ayse@ornek.com): Bu posta alıcıyı adıyla anıyor");
  await expect(dialog(page)).toHaveCount(0);

  // The name is added where the person is: back on Kime, where the row says so too.
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await changeAudience(page);
  await expect(page.getByText("Bu posta alıcıyı adıyla anıyor; adı boş giderse selamlama eksik kalır.")).toBeVisible();
  await page.getByLabel("1. kişinin adı soyadı").fill("Ayşe Yılmaz");
  await next(page);
  await expect(page.getByLabel("Etkinlik adı")).toHaveValue("GECEKODU");
  await expect(preview(page, "Gönderim önizlemesi")).toContainText("Merhaba Ayşe Yılmaz, GECEKODU yarın.");
  await next(page);
  await expect(review(page)).not.toContainText("Göndermeden önce bak");

  await send(page).click();
  await expect(dialog(page)).toContainText("3 kişi, her biri ayrı bir gönderim");
  await expect(dialog(page)).toContainText("Ayşe Yılmaz, Ali Can, Zeynep Kaya");
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();

  const summary = page.getByRole("region", { name: "Gönderim sonucu" });
  await expect(summary).toContainText("3 kişiden 2 kişiye gönderim açıldı; 1 kişiye açılıp açılmadığı belli değil.");
  const people = summary.getByRole("list", { name: "Kişiler" }).getByRole("listitem");
  await expect(people.nth(0)).toContainText("Gönderime alındı");
  await expect(people.nth(1)).toContainText("Açılmış olabilir");
  await expect(people.nth(1)).toContainText("Sunucu bir hatayla yanıt verdi (HTTP 500). Bu kişiye gönderim açılmış olabilir.");
  await expect(people.nth(2).getByRole("link", { name: "Gönderimi gör" })).toHaveAttribute("href", /\/mail-tasks\/show\/b1c2d3e4-/);

  const sends = skynotify.sendRequests();
  expect(sends.map((request) => (request.body as { recipient_email: string }).recipient_email)).toEqual([
    "ayse@ornek.com",
    "ali@ornek.com",
    "zeynep@ornek.com",
  ]);
  expect(sends[0].body).toEqual({
    template_id: id,
    recipient_email: "ayse@ornek.com",
    recipient_full_name: "Ayşe Yılmaz",
    body_variables: { EventName: "GECEKODU", DetailsUrl: "https://skyl.app/gecekodu" },
  });

  // Sending again takes a confirmation that names who may get the mail twice, and goes only to them.
  await summary.getByRole("button", { name: "Yeniden gönder…" }).click();
  const again = dialog(page, "Kişilere yeniden gönder");
  await expect(again).toContainText("aynı postayı ikinci kez gönderebilir");
  await expect(again).toContainText("Ali Can <ali@ornek.com>");
  expect(skynotify.sendRequests()).toHaveLength(3);
  await again.getByRole("button", { name: "Yine de yeniden gönder" }).click();
  await expect(summary).toContainText("3 kişinin hepsine gönderim açıldı.");
  expect(skynotify.sendRequests().map((request) => (request.body as { recipient_email: string }).recipient_email)).toEqual([
    "ayse@ornek.com",
    "ali@ornek.com",
    "zeynep@ornek.com",
    "ali@ornek.com",
  ]);
});

test("a template archived since the page opened is refused, said to be, and not offered again", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { id } = reminder(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });

  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  // Without free.basic, the form starts on a Mail template.
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: /Etkinlik hatırlatması/ }).check();
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await send(page).click();
  skynotify.archiveTemplate(id);
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Gönderim açılmadı." })).toContainText(
    "Bu şablon arşivlenmiş; arşivlenmiş bir şablon gönderilmez. Başka bir şablon seç ya da şablonu geri getir.",
  );
  await expect(page.getByRole("button", { name: "Yine de yeniden gönder…" })).toHaveCount(0);
  await expect(page).toHaveURL(`/mail-tasks/create?mail_list_id=${gecekodu}`);
});

test("who may send what: people only with mails:send, who is told to ask about a send that may be open; the rest goes for approval", async ({ page, skynotify, signIn, context }) => {
  freeBasic(skynotify);
  reminder(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  skynotify.refuseSingle("ayse@ornek.com", { status: 502, body: { code: "server.service_unavailable", message: "x" } });

  await signIn("individual");
  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await expect(page.getByText("Bu bağlantı bir listeye gönderim için; listeleri göremediğin için kişileri aşağıya ekle.")).toBeVisible();
  await expect(page.getByText("Listeleri göremezsin; kişilere gönderebilirsin.")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Liste", exact: true })).toHaveCount(0);
  expect(skynotify.requests.some((request) => request.path.startsWith("/mailing_lists"))).toBe(false);

  await page.getByLabel("1. kişinin adı soyadı").fill("Ayşe Yılmaz");
  await page.getByLabel("1. kişinin e-posta adresi").fill("ayse@ornek.com");
  await next(page);
  await pickReminder(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await send(page).click();
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page.getByRole("region", { name: "Gönderim sonucu" })).toContainText(
    "Gönderimleri görme yetkin yok: yeniden göndermeden önce bu yetkisi olan birine gönderimin açılıp açılmadığını sor.",
  );
  await expect(page.getByRole("button", { name: "Gönderimlere git" })).toHaveCount(0);

  // Sending nothing, the watcher submits for approval (ticket 20).
  await context.clearCookies();
  await signIn("watcher");
  await page.goto("/mail-tasks/create");
  await expect(page.getByText("Doğrudan gönderme yetkin yok; bir onaycı onaylayınca")).toBeVisible();
  await page.getByLabel("1. kişinin e-posta adresi").fill("ayse@ornek.com");
  await next(page);
  await page.getByLabel("Konu").fill("Duyuru");
  await next(page);
  await expect(page.getByRole("button", { name: "Onaya sun…" })).toBeVisible();
  await expect(send(page)).toHaveCount(0);
  await page.goto("/mail-tasks");
  await expect(page.getByRole("heading", { name: "Gönderimler", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Yeni gönderim" }).first()).toBeVisible();
});

test("someone who sends to people and reads lists starts on people, sent at once; a list goes for approval", async ({ page, skynotify, signIn }) => {
  await signIn("personSender");
  reminder(skynotify);
  skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });

  await page.goto("/mail-tasks/create");
  await expect(page.getByRole("radio", { name: "Kişiler", exact: true })).toBeChecked();
  await page.getByLabel("1. kişinin adı soyadı").fill("Ayşe Yılmaz");
  await page.getByLabel("1. kişinin e-posta adresi").fill("ayse@ornek.com");
  await next(page);
  await pickReminder(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  // Enter goes on, as Devam does.
  await page.getByLabel("Etkinlik adı").press("Enter");
  await expect(step(page)).toHaveText(/Gözden geçir/);
  await send(page).click();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole("button", { name: "İptal" }).click();

  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await changeAudience(page);
  await page.getByRole("radio", { name: "Liste", exact: true }).click();
  await expect(page.getByText("Bu listeye doğrudan gönderme yetkin yok")).toBeVisible();
  await listRadio(page, "GECEKODU katılımcıları").check();
  await next(page);
  await next(page);
  await expect(page.getByText("Bu listeye doğrudan gönderme yetkin yok")).toBeVisible();
  await expect(send(page)).toHaveCount(0);
  expect(skynotify.sendRequests()).toEqual([]);
});

test("where the page goes to the sign-in by itself, a filled form and people being sent to are asked for first", async ({ page, skynotify, signIn, place }) => {
  // The panel does once the session ends; the site says it in a dialog and stays
  const goesByItself = place === "panel";
  await signIn("individual");
  reminder(skynotify);
  await page.goto("/mail-tasks/create");
  const address = page.getByLabel("1. kişinin e-posta adresi");
  await expect(address).toBeVisible();
  expect(await asksFirst(page)).toBe(false);
  await address.fill("ayse@ornek.com");
  await expect.poll(() => asksFirst(page)).toBe(goesByItself);

  await next(page);
  await pickReminder(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await send(page).click();
  const sending = skynotify.hold("POST", "/mail_tasks/single", "answer");
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await sending.reached;
  expect(await asksFirst(page)).toBe(goesByItself);
  sending.release();
  await expect(page.getByRole("region", { name: "Gönderim sonucu" })).toBeVisible();
  await expect.poll(() => asksFirst(page)).toBe(false);
});

test("the menu asks before it takes a filled form, in the panel", async ({ page, skynotify, signIn, place }) => {
  await signIn("individual");
  reminder(skynotify);
  await page.goto("/mail-tasks/create");
  const address = page.getByLabel("1. kişinin e-posta adresi");
  const away = page.getByRole("link", { name: "Onaya sunduklarım" });
  await address.fill("ayse@ornek.com");
  await away.click();
  if (place === "panel") {
    await discardQuestion(page).getByRole("button", { name: "Vazgeç" }).click();
    await expect(discardQuestion(page)).toBeHidden();
    await expect(address).toHaveValue("ayse@ornek.com");
    await away.click();
    await discardQuestion(page).getByRole("button", { name: "Değişiklikleri sil" }).click();
  }
  await expect(page).toHaveURL("/mail-approvals");

  // Nothing written, nothing asked
  await page.goto("/mail-tasks/create");
  await expect(address).toBeVisible();
  await away.click();
  await expect(page).toHaveURL("/mail-approvals");
});

test("while someone may be sent to again, the summary that names them is asked for first", async ({ page, skynotify, signIn, place }) => {
  await signIn("individual");
  reminder(skynotify);
  skynotify.refuseSingle("ayse@ornek.com", SERVER_ERROR);
  await page.goto("/mail-tasks/create");
  await page.getByLabel("1. kişinin e-posta adresi").fill("ayse@ornek.com");
  await next(page);
  await pickReminder(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await send(page).click();
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();

  const summary = page.getByRole("region", { name: "Gönderim sonucu" });
  await expect(summary).toContainText("Açılmış olabilir");
  await expect.poll(() => asksFirst(page)).toBe(place === "panel");
  if (place === "panel") {
    await page.getByRole("link", { name: "Onaya sunduklarım" }).click();
    const question = page.getByRole("alertdialog", { name: "Sayfadan çıkılsın mı?" });
    await expect(question).toContainText("Yeniden gönderebileceğin kişiler yalnız bu sayfada yazıyor.");
    await question.getByRole("button", { name: "Vazgeç" }).click();
  }
  await summary.getByRole("button", { name: "Yeniden gönder…" }).click();
  await dialog(page, "Kişilere yeniden gönder").getByRole("button", { name: "Yine de yeniden gönder" }).click();
  await expect(summary).toContainText("1 kişinin hepsine gönderim açıldı.");
  await expect.poll(() => asksFirst(page)).toBe(false);
});

test.describe("Çoğalt", () => {
  const LISTED = { EventName: "GECEKODU", DetailsUrl: "https://example.test/gecekodu" };

  test("a send fills a new form: its list counted again, nothing sent until it is confirmed", async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const template = reminder(skynotify);
    const list = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
    const old = skynotify.addSend({ templateId: template.id, listId: list, variables: LISTED });
    // Whoever left the list since is not sent to.
    skynotify.leaveList(list, "zeynep@ornek.com");

    await page.goto(`/mail-tasks/show/${old}`);
    await page.getByRole("toolbar", { name: "Gönderim eylemleri" }).getByRole("button", { name: "Çoğalt" }).press("Enter");
    await expect(page).toHaveURL(`/mail-tasks/create?from_send=${old}`);
    await expect(page.getByText(/^“Etkinlik hatırlatması” gönderiminden dolduruldu \(.+\)\.$/)).toBeVisible();
    await expect(page.getByText(/^Kime:\s*GECEKODU katılımcıları\s*2 kişi$/)).toBeVisible();
    await expect(page.getByLabel("Etkinlik adı")).toHaveValue("GECEKODU");
    // Nothing was written: nothing to ask on the way out, no draft kept.
    await expect.poll(() => asksFirst(page)).toBe(false);

    await page.getByLabel("Etkinlik adı").fill("ARTLAB");
    await next(page);
    await expect(review(page)).toContainText("GECEKODU katılımcıları · 2 kişi");
    expect(skynotify.sendRequests()).toEqual([]);
    await send(page).click();
    await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
    await expect(page).toHaveURL(/\/mail-tasks\/show\/(?!.*from_send)/);
    expect(skynotify.sendRequests().map((request) => request.body)).toEqual([
      expect.objectContaining({ template_id: template.id, mail_list_id: list, body_variables: { ...LISTED, EventName: "ARTLAB" } }),
    ]);
  });

  test("a template and a list that are gone are said to be, and the text waits for the next template", async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const template = reminder(skynotify);
    skynotify.addTemplate({
      name: "Kısa hatırlatma",
      key: "event.short",
      subject: "{{.EventName}}",
      mainMode: "html",
      html: "<p>…</p>",
      htmlContent: "<p>{{.EventName}}</p>",
      plainText: "{{.EventName}}",
    });
    const list = skynotify.addList({ name: "Eski liste", recipients: PARTICIPANTS });
    const old = skynotify.addSend({ templateId: template.id, listId: list, variables: LISTED });
    skynotify.archiveTemplate(template.id);
    skynotify.archiveList(list);

    await page.goto(`/mail-tasks/create?from_send=${old}`);
    await expect(page.getByText("Şablonu (“Etkinlik hatırlatması”) artık yok ya da arşivlenmiş. Bir şablon seç.")).toBeVisible();
    await expect(page.getByText("Listesi (“Eski liste”) artık yok ya da arşivlenmiş. Bir liste seç.")).toBeVisible();
    await expect(step(page)).toHaveText(/Kime/);
    await next(page);
    await expect(page.getByText("Gönderilecek listeyi seç.")).toBeVisible();

    skynotify.addList({ name: "Yeni liste", recipients: PARTICIPANTS });
    await page.reload();
    await page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: "Yeni liste" }).check();
    await next(page);
    await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: /Kısa hatırlatma/ }).check();
    await expect(page.getByLabel("Etkinlik adı")).toHaveValue("GECEKODU");
    expect(skynotify.sendRequests()).toEqual([]);
  });

  test("the person a send went to is not brought along", async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const template = skynotify.addTemplate({
      name: "Etkinlik hatırlatması",
      key: "event.reminder",
      subject: "{{.EventName}} yarın",
      mainMode: "html",
      html: "<p>…</p>",
      htmlContent: "<p>{{.EventName}}</p>",
      plainText: "{{.EventName}}",
      contentSensitive: false,
    });
    const old = skynotify.addSend({ templateId: template.id, recipients: PARTICIPANTS.slice(0, 1), variables: { EventName: "GECEKODU" } });
    await page.goto(`/mail-tasks/create?from_send=${old}`);
    await expect(page.getByText("Alıcı taşınmadı. Kişiyi yeniden ekle.")).toBeVisible();
    await expect(page.getByLabel("1. kişinin e-posta adresi")).toHaveValue("");
    await expect(page.getByRole("main")).not.toContainText("Ayşe");
  });

  test("Team mail is copied as Team mail, and a form's respondents as nobody: Kime is asked", async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const template = reminder(skynotify);
    const [algolab] = TEAMS;
    skynotify.setTeamAudiences([algolab]);
    const group = skynotify.addList({ name: "ALGOLAB", source: "keycloak", groupPath: "/UYELER/ARGE/ALGOLAB", recipients: PARTICIPANTS });
    const mail = skynotify.addSend({ templateId: template.id, listId: group, variables: LISTED });
    skynotify.setDelivery(mail, { team_mail: true });
    // One the viewer does not lead: no list is picked in its place.
    await page.goto(`/mail-tasks/create?from_send=${mail}`);
    await expect(page.getByText("“ALGOLAB” ekibine giden bir ekip postasıydı; bu ekibin lideri görünmüyorsun. Başka bir kitle seç.")).toBeVisible();
    await expect(step(page)).toHaveText(/Kime/);

    skynotify.setTeamAudiences([{ ...algolab, id: group }]);
    await page.reload();
    await expect(step(page)).toHaveText(/İçerik/);
    await expect(page.getByText(/^Kime:\s*AlgoLab/)).toBeVisible();
    await expect(page.getByText(/ekip postasıydı/)).toHaveCount(0);

    const form = { form_source_id: "3f0c1a52-0000-4000-8000-0000000000f1", form_id: "3f0c1a52-0000-4000-8000-0000000000f2", name: "Başvuru", recipient_count: 3, prepared_at: "2026-09-01T09:00:00Z" };
    const answered = skynotify.addSend({ templateId: template.id, recipients: PARTICIPANTS, variables: LISTED, form });
    await page.goto(`/mail-tasks/create?from_send=${answered}`);
    await expect(page.getByText(/^“Başvuru” formunun yanıtlayanları taşınmadı\./)).toBeVisible();
    await expect(step(page)).toHaveText(/Kime/);
    await expect(page.getByRole("radio", { name: /^Liste/ })).toBeChecked();
    expect(skynotify.sendRequests()).toEqual([]);
  });

  test("is offered to no one who only reads sends, and its address opens no form to them", async ({ page, skynotify, signIn }) => {
    const template = reminder(skynotify);
    const list = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
    const old = skynotify.addSend({ templateId: template.id, listId: list, variables: LISTED });
    await signIn("dk");
    await page.goto(`/mail-tasks/show/${old}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Postayı gör" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Çoğalt" })).toHaveCount(0);
    await page.goto(`/mail-tasks/create?from_send=${old}`);
    await expect(page.getByRole("main")).toContainText(/yetki/i);
    await expect(page.getByLabel("Etkinlik adı")).toHaveCount(0);

    // Who may write a send but reads none gets the API's refusal, not the send.
    await signIn("personSender");
    await page.goto(`/mail-tasks/create?from_send=${old}`);
    await expect(page.getByLabel("Etkinlik adı")).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("GECEKODU");
  });

  test("a send that is gone, and one whose content is one person's, open no form", async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const template = reminder(skynotify);
    await page.goto("/mail-tasks/create?from_send=3f0c1a52-0000-4000-8000-00000000dead");
    await expect(page.getByText("Gönderim bulunamadı")).toBeVisible();
    // The mock reads a one-person send as sensitive.
    const code = skynotify.addSend({ templateId: template.id, recipients: PARTICIPANTS.slice(0, 1), variables: LISTED });
    await page.goto(`/mail-tasks/create?from_send=${code}`);
    await expect(page.getByText("Bu gönderim çoğaltılamaz")).toBeVisible();
    await page.goto(`/mail-tasks/show/${code}`);
    await expect(page.getByRole("button", { name: "Postayı gör" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Çoğalt" })).toHaveCount(0);
  });

  test("the form fits a phone", async ({ page, skynotify, signIn }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn("sender");
    const template = reminder(skynotify);
    const list = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
    const old = skynotify.addSend({ templateId: template.id, listId: list, variables: LISTED });
    await page.goto(`/mail-tasks/show/${old}`);
    await page.getByRole("button", { name: "Diğer eylemler" }).click();
    await page.getByRole("menuitem", { name: "Çoğalt" }).click();
    await expect(page.getByLabel("Etkinlik adı")).toHaveValue("GECEKODU");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});
