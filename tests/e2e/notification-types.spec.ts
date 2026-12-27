/**
 * The Notification types (skynotify-backend docs/notifications.md): the
 * template list shows a template's type beside it, and a type's own page
 * changes its channels and its inbox text, keeps its history and goes back in
 * it. A server from before types could be changed shows them only.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

const KEY = "event.ticket-created";
const TYPE_PAGE = `/templates/types/${KEY}`;
const INBOX = { title: "{{.EventName}} biletin hazır", summary: "", link: "/events/{{.EventId}}" };

function seedTicket(skynotify: MockSkyNotify) {
  skynotify.addTemplate({
    name: "Etkinlik · Bilet Oluşturuldu",
    subject: "{{.EventName}} biletin hazır",
    key: KEY,
    mainMode: "html",
    html: "<p>Biletin hazır</p>",
    htmlContent: "<p>Biletin hazır</p>",
    plainText: "Biletin hazır",
    labels: [{ name: "EventName", label: "Etkinlik adı", description: null, source: "seed" }],
  });
  skynotify.addNotificationType({ key: KEY, required: true, inbox: INBOX, sample_variables: { EventName: "GECEKODU 2026", EventId: "e1" } });
}

const field = (page: Page, name: "Başlık" | "Özet" | "Bağlantı") => page.getByRole("textbox", { name, exact: true });
const channel = (page: Page, name: RegExp) => page.getByRole("switch", { name });
const save = (page: Page) => page.getByRole("button", { name: "Kaydet", exact: true });
const card = (page: Page) => page.getByTestId("inbox-preview");
const revision = (page: Page, n: number) => page.getByRole("table", { name: "Türün sürümleri" }).getByRole("row").filter({ hasText: `#${n}` });

test("a template that is a Notification type says so in the list", async ({ page, skynotify, signIn }) => {
  await signIn("reader");
  skynotify.addTemplate({
    name: "Etkinlik · Bilet Oluşturuldu",
    subject: "{{.EventName}} biletin hazır",
    key: "event.ticket-created",
    mainMode: "html",
    html: "<p>Biletin hazır</p>",
    htmlContent: "<p>Biletin hazır</p>",
    plainText: "Biletin hazır",
  });
  skynotify.addTemplate({
    name: "Serbest Gönderim",
    subject: "{{.Subject}}",
    key: "free.basic",
    mainMode: "html",
    html: "<p>x</p>",
    htmlContent: "<p>x</p>",
    plainText: "x",
  });
  skynotify.notificationTypes = [{
    key: "event.ticket-created",
    category: null,
    required: true,
    default_channels: ["email", "inbox", "push"],
    lane: "system",
    archived_at: null,
    inbox: { title: "{{.EventName}} biletin hazır", summary: "", link: "/events/{{.EventId}}" },
  }];

  await page.goto("/templates");
  const ticket = page.getByRole("row").filter({ hasText: "Etkinlik · Bilet Oluşturuldu" });
  await expect(ticket).toContainText("Bildirim türü: Zorunlu · E-posta, Uygulama içi kutu, Anlık bildirim");
  await expect(page.getByRole("row").filter({ hasText: "Serbest Gönderim" })).not.toContainText("Bildirim türü");
});

test("the template's row leads to its type, and Bildirim türleri lists those without a template", async ({ page, skynotify, signIn }) => {
  await signIn("reader");
  seedTicket(skynotify);
  skynotify.addNotificationType({ key: "account.closed", category: "account", default_channels: ["inbox"], inbox: { title: "Hesabın kapandı", summary: "", link: "" } });

  await page.goto("/templates");
  await page.getByRole("button", { name: "“Etkinlik · Bilet Oluşturuldu” şablonunun işlemleri" }).click();
  await page.getByRole("menuitem", { name: "Bildirim türü" }).click();
  await expect(page).toHaveURL(new RegExp(`${TYPE_PAGE}$`));
  await expect(page.getByRole("heading", { name: "Etkinlik · Bilet Oluşturuldu", level: 1 })).toBeVisible();

  await page.goto("/templates");
  await page.getByRole("button", { name: "Bildirim türleri" }).click();
  await expect(page.getByRole("heading", { name: "Bildirim türleri", level: 1 })).toBeVisible();
  // Each under the name its own page has: the template's, or its inbox title without one.
  const listed = page.getByRole("row").filter({ hasText: KEY });
  await expect(listed.getByRole("link", { name: "Etkinlik · Bilet Oluşturuldu" })).toBeVisible();
  await expect(listed).toContainText("GECEKODU 2026 biletin hazır");
  await expect(page.getByText("{{")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Bildirim türü ara" }).fill("oluşturuldu");
  await expect(page.getByText("1 tür", { exact: true })).toBeVisible();
  await expect(listed).toBeVisible();
  await page.getByRole("searchbox", { name: "Bildirim türü ara" }).fill("kapandı");
  await expect(page.getByText("1 tür", { exact: true })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Hesabın kapandı" })).toContainText("account.closed");
  await page.getByRole("link", { name: "Hesabın kapandı" }).click();
  await expect(page.getByRole("heading", { name: "Hesabın kapandı", level: 1 })).toBeVisible();
  await expect(page.getByText("Şablonu yok")).toBeVisible();
});

test("a new title is previewed, saved, found in the history and taken back", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  await page.goto(TYPE_PAGE);

  await expect(card(page)).toContainText("GECEKODU 2026 biletin hazır");
  await expect(save(page)).toBeDisabled();

  await field(page, "Başlık").fill("Biletin hazır: ");
  await page.getByRole("button", { name: "Etkinlik adı" }).click();
  await expect(field(page, "Başlık")).toHaveValue("Biletin hazır: {{.EventName}}");
  await expect(field(page, "Başlık")).toBeFocused();
  await expect(card(page)).toContainText("Biletin hazır: GECEKODU 2026");
  // The rendered title is 28 characters, the written one 29.
  await expect(page.getByText("Görünen 28/200 · yazılan 29/1000 karakter")).toBeVisible();

  await save(page).click();
  await expect(page.getByText("Kaydedildi. Bundan sonraki bildirimler bunu kullanır.")).toBeVisible();
  await expect(page.getByText(/Depodaki sürüm bunun üzerine yazılmaz/)).toBeVisible();
  const sent = skynotify.requests.find((request) => request.method === "PATCH");
  expect(sent?.body).toEqual({ revision: 1, inbox: { ...INBOX, title: "Biletin hazır: {{.EventName}}" } });
  await expect(revision(page, 2)).toContainText("Şu anki");
  await expect(revision(page, 2)).toContainText("sen");
  await expect(revision(page, 1)).toContainText("Depodan");

  await page.getByRole("checkbox", { name: "Karşılaştırmak için seç: sürüm #1" }).check();
  await page.getByRole("checkbox", { name: "Karşılaştırmak için seç: sürüm #2" }).check();
  await page.getByRole("button", { name: "Seçilenleri karşılaştır" }).click();
  const facts = page.getByRole("table", { name: "Farklar" });
  await expect(facts.getByRole("row").filter({ hasText: "Başlık" })).toContainText("“Biletin hazır: {{.EventName}}”");
  await expect(facts.getByRole("row").filter({ hasText: "Kanallar" })).toContainText("Aynı");
  await page.getByRole("button", { name: "Kapat", exact: true }).first().click();

  await page.getByRole("button", { name: "Bu sürüme dön: #1" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Bu sürüme dön", exact: true }).click();
  await expect(page.getByText("#1 sürümüne dönüldü.")).toBeVisible();
  await expect(field(page, "Başlık")).toHaveValue(INBOX.title);
  await expect(revision(page, 3)).toContainText("Şu anki");
  expect(skynotify.requests.find((request) => request.path.endsWith("/revisions/1/restore"))?.body).toEqual({ revision: 2 });
});

test("a required type keeps its e-mail, the inbox closes and keeps its text", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  await page.goto(TYPE_PAGE);

  await expect(channel(page, /E-posta/)).toBeDisabled();
  await expect(page.getByText("Zorunlu türde e-posta kapatılamaz.")).toBeVisible();
  await channel(page, /Uygulama içi kutu/).click();
  await expect(page.getByText("Kutu kapalı; metin saklanır.")).toBeVisible();
  await save(page).click();
  await expect(page.getByText(/^Kaydedildi/)).toBeVisible();
  expect(skynotify.requests.find((request) => request.method === "PATCH")?.body).toEqual({ revision: 1, default_channels: ["email"] });
  await expect(field(page, "Başlık")).toHaveValue(INBOX.title);
});

test("push opens with the inbox and holds it open; a type that may not go by push has no switch", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  skynotify.addNotificationType({ key: "core.event-cancelled", required: true, inbox: { title: "{{.EventName}} iptal edildi", summary: "", link: "" }, sample_variables: { EventName: "GECEKODU 2026" } });
  await page.goto(TYPE_PAGE);

  await channel(page, /Uygulama içi kutu/).click();
  await expect(channel(page, /Anlık bildirim/)).toBeDisabled();
  await expect(page.getByText("Önce uygulama içi kutuyu aç.")).toBeVisible();
  await channel(page, /Uygulama içi kutu/).click();
  await channel(page, /Anlık bildirim/).click();
  await expect(channel(page, /Uygulama içi kutu/)).toBeDisabled();
  await expect(page.getByText("Anlık bildirim açıkken kapatılamaz.")).toBeVisible();
  await save(page).click();
  await expect(page.getByText(/^Kaydedildi/)).toBeVisible();
  expect(skynotify.requests.find((request) => request.method === "PATCH")?.body).toEqual({ revision: 1, default_channels: ["email", "inbox", "push"] });

  await page.goto("/templates/types/core.event-cancelled");
  await expect(channel(page, /Uygulama içi kutu/)).toBeVisible();
  await expect(channel(page, /Anlık bildirim/)).toHaveCount(0);
});

test("what may not stand on a lock screen is neither offered nor saved", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  // As a seed before the samples were narrowed left it: only the console says so.
  skynotify.addNotificationType({ key: KEY, required: true, default_channels: ["email", "inbox", "push"], inbox: INBOX, sample_variables: { EventName: "GECEKODU 2026", EventId: "e1", TicketCode: "K7M2-QX9F" } });
  await page.goto(TYPE_PAGE);

  const offered = page.getByRole("group", { name: "Değişken ekle" });
  await expect(offered.getByRole("button", { name: "Etkinlik adı" })).toBeVisible();
  await expect(offered.getByRole("button")).toHaveCount(2);
  await field(page, "Özet").fill("Kodun {{.TicketCode}}");
  await save(page).click();
  await expect(page.getByText("“TicketCode” kullanılamaz; bu metin telefonda da görünür.")).toBeVisible();
  await channel(page, /^Anlık bildirim/).click();
  await expect(page.getByText("“TicketCode” kullanılamaz. Anlık bildirim açılırsa bu metin telefonda da görünür.")).toBeVisible();
  expect(skynotify.requests.filter((request) => request.method === "PATCH")).toHaveLength(0);
});

test("opening push checks the stored text even when the template and the old sample are gone", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  skynotify.addNotificationType({
    key: KEY,
    inbox: { ...INBOX, summary: "Kodun {{.TicketCode}}" },
    sample_variables: { EventName: "GECEKODU 2026", EventId: "e1" },
  });
  await page.goto(TYPE_PAGE);
  await channel(page, /Anlık bildirim/).click();
  await save(page).click();
  await expect(page.getByText("“TicketCode” kullanılamaz; bu metin telefonda da görünür.")).toBeVisible();
  expect(skynotify.requests.filter((request) => request.method === "PATCH")).toHaveLength(0);
});

test("a type without a template cannot open e-mail, nor close its only channel", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  skynotify.addNotificationType({ key: "account.closed", default_channels: ["inbox"], inbox: { title: "Hesabın kapandı", summary: "", link: "" }, sample_variables: {} });
  await page.goto("/templates/types/account.closed");
  await expect(channel(page, /E-posta/)).toBeDisabled();
  await expect(page.getByText("Bu türün posta şablonu yok.")).toBeVisible();
  await expect(channel(page, /Uygulama içi kutu/)).toBeDisabled();
});

test("what is wrong with the text is said at its field, and nothing is saved", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  await page.goto(TYPE_PAGE);

  await expect(card(page)).toBeVisible();
  await field(page, "Özet").fill("{{.Salon}} salonunda");
  await field(page, "Bağlantı").fill("https://ornek.com/x");
  await expect(page.getByText("Bu türde “Salon” değişkeni yok.")).toBeVisible();
  await expect(page.getByText(/Tek \/ ile başlayan/)).toBeVisible();
  await save(page).click();
  await expect(page.getByText("Kaydedilmedi", { exact: true })).toBeVisible();
  await expect(page.getByText("Metin hatalı; son geçerli hâli görünüyor.")).toBeVisible();
  // What was typed stays.
  await expect(field(page, "Özet")).toHaveValue("{{.Salon}} salonunda");

  await field(page, "Başlık").fill("");
  await expect(page.getByText("Başlık boş olamaz.")).toBeVisible();
  await expect(page.getByText("Başlık yazınca burada görünür.")).toBeVisible();
  const patches = () => skynotify.requests.filter((request) => request.method === "PATCH").length;
  const before = patches();
  await save(page).click();
  await page.getByRole("button", { name: "Geri al", exact: true }).click();
  await expect(field(page, "Başlık")).toHaveValue(INBOX.title);
  expect(patches()).toBe(before);
});

test("a save the person has no permission for says so and keeps what was typed", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  await page.goto(TYPE_PAGE);
  await field(page, "Başlık").fill("Biletin geldi");
  // Taken away while the page was open.
  await page.route(
    (url) => url.pathname.endsWith(`/notification_types/${KEY}`),
    (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 403, contentType: "application/problem+json", body: JSON.stringify({ status: 403, code: "server.forbidden", title: "Forbidden" }) })
        : route.fallback(),
  );
  await save(page).click();
  await expect(page.getByText("Kaydedilmedi", { exact: true })).toBeVisible();
  await expect(page.getByText("Bu işlem için yetkin yok.")).toBeVisible();
  await expect(field(page, "Başlık")).toHaveValue("Biletin geldi");
  await expect(save(page)).toBeEnabled();
  await expect(revision(page, 2)).toHaveCount(0);
});

test("unsaved work is asked for before a link leaves the type", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  const question = page.getByRole("alertdialog", { name: "Kaydedilmemiş değişiklikler silinsin mi?" });
  const away = page.getByRole("link", { name: "Onaya sunduklarım" });
  await page.goto(TYPE_PAGE);
  await field(page, "Başlık").fill("Biletin geldi");

  await away.click();
  await question.getByRole("button", { name: "Vazgeç" }).click();
  await expect(question).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${TYPE_PAGE}$`));
  await expect(field(page, "Başlık")).toHaveValue("Biletin geldi");

  await away.click();
  await question.getByRole("button", { name: "Değişiklikleri sil" }).click();
  await expect(page).toHaveURL(/\/mail-approvals$/);
  expect(skynotify.requests.filter((request) => request.method === "PATCH")).toEqual([]);
});

test("a revision without an inbox text gives back the channels alone, and says so", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  skynotify.addNotificationType({ key: "event.old", default_channels: ["email"], inbox: null, sample_variables: {} });
  skynotify.addTemplate({ name: "Eski", key: "event.old", subject: "Eski", mainMode: "html", html: "<p>Eski</p>", htmlContent: "<p>Eski</p>", plainText: "Eski" });
  skynotify.changeNotificationType("event.old", { inbox: { title: "Yeni metin", summary: "", link: "" } });
  await page.goto("/templates/types/event.old");

  await page.getByRole("button", { name: "Bu sürüme dön: #1" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Kanallar o sürümdeki hâline döner, kutu metni değişmez\./)).toBeVisible();
  await dialog.getByRole("button", { name: "Bu sürüme dön", exact: true }).click();
  await expect(page.getByText("Kanallar zaten #1 sürümündeki gibi. Kutu metni değişmedi.")).toBeVisible();
  await expect(field(page, "Başlık")).toHaveValue("Yeni metin");
});

test("a change made from an old revision is refused, and the type is read again", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  seedTicket(skynotify);
  await page.goto(TYPE_PAGE);
  await field(page, "Başlık").fill("Benim başlığım");
  skynotify.changeNotificationType(KEY, { inbox: { ...INBOX, title: "Biletin geldi" } });

  await save(page).click();
  await expect(page.getByText(/Başka biri bu türü değiştirdi/)).toBeVisible();
  await expect(field(page, "Başlık")).toHaveValue("Benim başlığım");
  await page.getByRole("button", { name: "Yeniden yükle" }).click();
  await expect(field(page, "Başlık")).toHaveValue("Biletin geldi");
  await expect(page.getByText(/Son değişiklik: Zeynep Arslan/)).toBeVisible();
  await expect(revision(page, 2)).toContainText("Zeynep Arslan");
});

test("a type with no sample values is saved with its names unchecked", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  skynotify.addNotificationType({ key: "account.closed", default_channels: ["inbox"], inbox: { title: "Hesabın kapandı", summary: "", link: "" } });
  await page.goto("/templates/types/account.closed");
  await field(page, "Başlık").fill("{{.Name}} hesabı kapandı");
  await expect(card(page)).toContainText("«Name» hesabı kapandı");
  await save(page).click();
  await expect(page.getByText(/değişken adları denetlenemedi/)).toBeVisible();
});

test("the types a send made by hand writes have names of their own, and their unused text cannot be changed", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const inbox = { title: "{{.Title}}", summary: "{{.Summary}}", link: "" };
  skynotify.addNotificationType({ key: "operator.send", default_channels: ["inbox"], lane: "bulk", inbox, sample_variables: { Title: "Buluşma cuma günü", Summary: "Saat 18.00, Davutpaşa" } });
  skynotify.addNotificationType({ key: "news.sent", default_channels: ["inbox"], lane: "bulk", inbox, sample_variables: { Title: "Bahar kayıtları açıldı", Summary: "Başvurular açık" } });

  await page.goto("/templates/types");
  await expect(page.getByRole("link", { name: "Elle gönderim", exact: true })).toBeVisible();
  await expect(page.getByText(/Buluşma cuma günü|Bahar kayıtları açıldı/)).toHaveCount(0);
  for (const [name, key] of [["Elle gönderim", "operator.send"], ["Haber gönderimi", "news.sent"]]) {
    await page.goto("/templates/types");
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/templates/types/${key}$`));
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText("Metin gönderimde yazılır; buradaki metin kullanılmaz.")).toBeVisible();
    for (const label of ["Başlık", "Özet", "Bağlantı"] as const) await expect(field(page, label)).not.toBeEditable();
    await expect(channel(page, /Uygulama içi kutu/)).toBeDisabled();
    await expect(save(page)).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Değişken ekle" })).toHaveCount(0);
  }
});

test("a reader sees the type and changes nothing", async ({ page, skynotify, signIn }) => {
  await signIn("reader");
  seedTicket(skynotify);
  await page.goto(TYPE_PAGE);
  await expect(card(page)).toContainText("GECEKODU 2026 biletin hazır");
  await expect(field(page, "Başlık")).not.toBeEditable();
  await expect(channel(page, /Uygulama içi kutu/)).toBeDisabled();
  await expect(revision(page, 1)).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Bu sürüme dön/ })).toHaveCount(0);
});

test("a server from before types could be changed shows the type and asks nothing more of it", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  skynotify.notificationTypes = [
    { key: KEY, category: null, required: true, default_channels: ["email", "inbox"], lane: "system", archived_at: null, inbox: INBOX },
  ];
  await page.goto(TYPE_PAGE);
  await expect(field(page, "Başlık")).toHaveValue(INBOX.title);
  await expect(field(page, "Başlık")).not.toBeEditable();
  await expect(page.getByText("Bu tür şimdilik buradan değiştirilemiyor.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sürüm geçmişi" })).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  expect(skynotify.requests.filter((request) => /\/(revisions|inbox)/.test(request.path))).toEqual([]);
});

test("a key no type has says so and leads back", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("reader");
  await page.goto("/templates/types/yok.boyle-bir-tur");
  await expect(page.getByText("Bildirim türü bulunamadı")).toBeVisible();
  await page.getByRole("link", { name: "Bildirim türlerine dön" }).click();
  await expect(page).toHaveURL(/\/templates\/types$/);
});

test("the type and the list of types fit a 320 px screen", async ({ page, skynotify, signIn }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await signIn("writer");
  seedTicket(skynotify);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.goto(TYPE_PAGE);
  await expect(card(page)).toContainText("GECEKODU 2026");
  await expect(revision(page, 1)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  // Why going back waits is said beside it, on a phone too.
  skynotify.changeNotificationType(KEY, { inbox: { ...INBOX, title: "Biletin geldi" } });
  await page.goto(TYPE_PAGE);
  await expect(page.getByRole("button", { name: "Bu sürüme dön: #1" })).toBeEnabled();
  await field(page, "Başlık").fill("Benim başlığım");
  await expect(page.getByRole("button", { name: "Bu sürüme dön: #1" })).toBeDisabled();
  await expect(revision(page, 1).getByText("Önce kaydet.")).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto("/templates/types");
  await expect(page.getByText("1 tür", { exact: true })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
