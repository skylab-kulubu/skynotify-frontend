/**
 * Zamanla: a send written now that goes out later (skynotify-backend
 * docs/zamanlanmis-gonderim.md). What these tests hold is that nothing asked
 * for later is ever sent now: "Zamanla" asks the scheduling endpoints and no
 * other, whatever is wrong with the time or the answer. The browser is in New
 * York: the time picked is Istanbul's wherever the sender is.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { asksFirst, expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";
import type { Answer, MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, VIEWER, type Profile } from "./fixtures/session";

test.use({ timezoneId: "America/New_York" });

/** 11:00 in Istanbul, 03:00 in New York. */
const NOW = "2026-12-23T08:00:00Z";
const LIST = "GECEKODU katılımcıları";
const TEMPLATE = "Etkinlik hatırlatması";
const PEOPLE = [
  { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
  { full_name: "Ali Can", email: "ali@ornek.com" },
];
const SERVER_ERROR: Answer = { status: 500, body: { code: "server.internal_server_error", message: "x" } };

/** A template, a list, and a SkyNotify that can schedule, unless told otherwise. */
function seed(skynotify: MockSkyNotify, { schedules = true, notice = true, sensitive = false }: { schedules?: boolean; notice?: boolean; sensitive?: boolean } = {}) {
  const template = skynotify.addTemplate({
    name: TEMPLATE,
    key: "event.reminder",
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: "<p>Merhaba {{.FullName}}, {{.EventName}} yarın.</p>",
    plainText: "Merhaba {{.FullName}}, {{.EventName}} yarın.",
    // A mail to one person is sensitive unless its template says otherwise, and then its values are not shown.
    contentSensitive: sensitive,
  }).id;
  // The mail that tells a sender their scheduled send did not go out: Zamanla waits for its seed.
  if (notice) {
    skynotify.addTemplate({
      name: "Mail · Zamanlanan Gönderim Gitmedi",
      key: "mail.schedule-failed",
      system: true,
      subject: "Zamanladığın gönderim gitmedi",
      mainMode: "html",
      html: "<p>…</p>",
      htmlContent: "<p>{{.ReasonText}}</p>",
      plainText: "{{.ReasonText}}",
    });
  }
  if (schedules) skynotify.openSchedules(NOW);
  return { template, list: skynotify.addList({ name: LIST, recipients: PEOPLE }) };
}

const step = (page: Page) => page.locator('[aria-current="step"]');
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();
const zamanla = (page: Page) => page.getByRole("button", { name: "Zamanla…", exact: true });
const gonder = (page: Page) => page.getByRole("button", { name: "Gönder…", exact: true });
const dialog = (page: Page, name = "Gönderimi zamanla") => page.getByRole("dialog", { name });
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Gönderim eylemleri" });
const paths = (skynotify: MockSkyNotify) => skynotify.sendRequests().map((request) => request.path);

async function writeMail(page: Page) {
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: new RegExp(TEMPLATE) }).check();
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await expect(step(page)).toHaveText(/Gözden geçir/);
}

/** The form, filled in for the list, on its last step. */
async function toList(page: Page, list: string) {
  await page.goto(`/mail-tasks/create?mail_list_id=${list}`);
  await writeMail(page);
}

/** The form, filled in for both people, on its last step. */
async function toPeople(page: Page) {
  await page.goto("/mail-tasks/create");
  const chosen = page.getByRole("radio", { name: "Kişiler", exact: true });
  // Who sends to people only is asked no audience.
  await expect(page.getByLabel("1. kişinin e-posta adresi").or(chosen).first()).toBeVisible();
  if (await chosen.isVisible()) await chosen.click();
  for (const [index, { full_name, email }] of PEOPLE.entries()) {
    if (index > 0) await page.getByRole("button", { name: "Kişi ekle" }).click();
    await page.getByLabel(`${index + 1}. kişinin adı soyadı`).fill(full_name);
    await page.getByLabel(`${index + 1}. kişinin e-posta adresi`).fill(email);
  }
  await next(page);
  await writeMail(page);
}

async function pickDay(page: Page, form: Locator, day: string) {
  await form.getByRole("button", { name: /^Gün/ }).click();
  await page.locator(`[data-day="${day}"]`).getByRole("button").click();
}

async function pickTime(page: Page, form: Locator, time: string) {
  const [hour, minute] = time.split(":");
  await form.getByRole("button", { name: /^Saat/ }).click();
  const picker = page.getByRole("dialog", { name: /^Saat/ });
  await picker.getByRole("listbox", { name: "Saat" }).getByRole("option", { name: hour, exact: true }).click();
  await picker.getByRole("listbox", { name: "Dakika" }).getByRole("option", { name: minute, exact: true }).click();
  await picker.getByRole("button", { name: "Seç", exact: true }).click();
  await expect(form.getByRole("button", { name: `Saat: ${time}` })).toBeVisible();
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW));
});

test("a send to a list is scheduled in Istanbul's time, found in the list, moved to another time and cancelled", async ({ page, skynotify, signIn, place }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  await toList(page, list);

  await zamanla(page).click();
  const form = dialog(page);
  await expect(form).toContainText(`“${LIST}” listesi (2 kişi)`);
  await expect(form).toContainText("İstanbul saati. En erken 10 dakika, en geç 30 gün sonrası.");
  await expect(form).toContainText("Alıcılar gidiş saatinde listeden okunur.");
  await pickDay(page, form, "2026-12-24");
  await pickTime(page, form, "10:30");
  await axe(page);
  await form.getByRole("button", { name: "Zamanla", exact: true }).click();

  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  await expect(page.getByRole("status").filter({ hasText: `“${LIST}” listesine 24 Ara 2026 10:30 (İstanbul saati) gidecek.` })).toBeVisible();
  expect(skynotify.sendRequests().map(({ path, body }) => ({ path, body }))).toEqual([
    {
      path: "/mail_tasks/scheduled/list",
      body: { template_id: template, mail_list_id: list, body_variables: { EventName: "GECEKODU" }, scheduled_at: "2026-12-24T10:30:00+03:00" },
    },
  ]);

  // Its page: nobody has it yet; it is changed and cancelled, not paused.
  await expect(page.getByText("Gidiş: 24 Ara 2026 10:30 (İstanbul saati)").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Alıcılar" })).toContainText("Daha gitmedi");
  await expect(toolbar(page).getByRole("button", { name: "Düzenle" })).toBeEnabled();
  await expect(toolbar(page).getByRole("button", { name: "İptal et" })).toBeEnabled();
  await expect(toolbar(page).getByRole("button", { name: "Duraklat" })).toHaveCount(0);
  await axe(page);

  // Only the time was changed, so only it is sent.
  await toolbar(page).getByRole("button", { name: "Düzenle" }).click();
  const edit = page.getByRole("region", { name: "Düzenle" });
  await expect(edit.getByRole("button", { name: "Saat: 10:30" })).toBeVisible();
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(edit).toContainText("Hiçbir şeyi değiştirmedin.");
  await pickTime(page, edit, "14:00");
  // In the panel, what is not saved is asked about before it goes.
  await expect.poll(() => asksFirst(page)).toBe(place === "panel");
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText("Değişiklik kaydedildi. Gidiş: 24 Ara 2026 14:00 (İstanbul saati).")).toBeVisible();
  await expect(edit).toHaveCount(0);
  expect(skynotify.writes().filter((write) => write.method === "PATCH").map((write) => write.body)).toEqual([{ scheduled_at: "2026-12-24T14:00:00+03:00", revision: 1 }]);

  // In the list, under its own filter, with its time.
  await page.goto("/mail-tasks");
  await page.getByRole("group", { name: "Durum" }).getByRole("button", { name: "Zamanlandı" }).click();
  await expect(page).toHaveURL("/mail-tasks?status=scheduled");
  const row = page.getByRole("row").filter({ hasText: LIST });
  await expect(row).toContainText("Zamanlandı");
  await expect(row).toContainText("Gidiş 24 Ara");
  await row.getByRole("link").first().click();

  await toolbar(page).getByRole("button", { name: "İptal et" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Gönderim iptal edilsin mi?" });
  await expect(confirm).toContainText("Kimseye posta gitmeyecek.");
  await confirm.getByRole("button", { name: "Gönderimi iptal et" }).click();
  await expect(page.getByText(/gitmeden iptal edildi\. Kimseye posta gitmedi\./)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 }).locator("..").getByText("İptal edildi")).toBeVisible();
  await expect(toolbar(page).getByRole("button", { name: /Düzenle|İptal et/ })).toHaveCount(0);
  expect(paths(skynotify)).toEqual(["/mail_tasks/scheduled/list", expect.stringMatching(/\/cancel$/)]);

  // It is not a send with a problem.
  await page.goto("/mail-tasks?status=cancelled");
  await expect(page.getByRole("row").filter({ hasText: LIST })).toContainText("İptal edildi");
  await page.getByRole("group", { name: "Durum" }).getByRole("button", { name: "Sorunlu" }).click();
  await expect(page).toHaveURL("/mail-tasks?status=failed");
  await expect(page.getByRole("row").filter({ hasText: LIST })).toHaveCount(0);
});

test("without a time, or with one that passed, nothing is asked; one the server will not take keeps the window open", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { list } = seed(skynotify);
  await toList(page, list);
  await zamanla(page).click();
  const form = dialog(page);
  const press = () => form.getByRole("button", { name: "Zamanla", exact: true }).click();
  const problem = form.getByRole("alert");

  await press();
  await expect(problem).toHaveText("Gün ve saat seç.");
  await pickDay(page, form, "2026-12-23");
  await press();
  await expect(problem).toHaveText("Saat seç.");
  // 10:55 in Istanbul was 5 minutes ago; in New York it is still to come.
  await pickTime(page, form, "10:55");
  await press();
  await expect(problem).toHaveText("Bu saat geçti; ileri bir saat seç.");
  expect(paths(skynotify)).toEqual([]);

  // 5 minutes from now: the server says from when.
  await pickTime(page, form, "11:05");
  await press();
  await expect(problem).toHaveText("En erken 23 Ara 2026 11:10 (İstanbul saati) seçilebilir.");
  expect(paths(skynotify)).toEqual(["/mail_tasks/scheduled/list"]);

  // Closed and opened again it has what was picked, and a time that is taken goes.
  await form.getByRole("button", { name: "İptal", exact: true }).click();
  await expect(form).toHaveCount(0);
  await zamanla(page).click();
  await expect(form.getByRole("button", { name: "Saat: 11:05" })).toBeVisible();
  await pickTime(page, form, "11:10");
  await press();
  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  expect(paths(skynotify)).toEqual(["/mail_tasks/scheduled/list", "/mail_tasks/scheduled/list"]);
});

const REFUSED: { name: string; refuse: (skynotify: MockSkyNotify) => void }[] = [
  { name: "a server that was rolled back to one that cannot schedule (404)", refuse: (skynotify) => skynotify.closeSchedules() },
  {
    name: "schedule.wrong_endpoint (422)",
    refuse: (skynotify) => skynotify.refuseSchedule({ status: 422, body: { code: "schedule.wrong_endpoint", message: "x", params: { endpoint: "/v1/mail_tasks/scheduled/list" } } }),
  },
];

for (const { name, refuse } of REFUSED) {
  test(`refused by ${name}, nothing is sent now, to the list or to people, however often it is asked`, async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const { list } = seed(skynotify);
    const refused = page.getByRole("alert").or(page.getByRole("status")).filter({ hasText: "Gönderim zamanlanmadı." });

    await toList(page, list);
    await zamanla(page).click();
    await pickDay(page, dialog(page), "2026-12-24");
    await pickTime(page, dialog(page), "10:30");
    for (let time = 1; time <= 2; time += 1) {
      refuse(skynotify);
      if (time > 1) await zamanla(page).click();
      await dialog(page).getByRole("button", { name: "Zamanla", exact: true }).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(refused).toContainText("Zamanlama şu an kullanılamıyor; hiçbir şey gönderilmedi ve zamanlanmadı.");
      await expect.poll(() => paths(skynotify)).toEqual(Array(time).fill("/mail_tasks/scheduled/list"));
    }

    // To people: the first is refused, and the others are not asked for.
    skynotify.openSchedules(NOW);
    skynotify.requests.length = 0;
    await toPeople(page);
    await zamanla(page).click();
    await pickDay(page, dialog(page), "2026-12-24");
    await pickTime(page, dialog(page), "10:30");
    refuse(skynotify);
    await dialog(page).getByRole("button", { name: "Zamanla", exact: true }).click();
    await expect(refused).toContainText("Zamanlama şu an kullanılamıyor; hiçbir şey gönderilmedi ve zamanlanmadı.");
    expect(paths(skynotify)).toEqual(["/mail_tasks/scheduled/single"]);
  });
}

test("a schedule with no answer, or a server error, is held back until it is asked for again, and is only ever scheduled", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { list } = seed(skynotify);
  await toList(page, list);
  await page.route(`${E2E_API_URL}/mail_tasks/scheduled/list`, (route) => route.abort("connectionreset"), { times: 1 });

  await zamanla(page).click();
  await pickDay(page, dialog(page), "2026-12-24");
  await pickTime(page, dialog(page), "10:30");
  await dialog(page).getByRole("button", { name: "Zamanla", exact: true }).click();

  const held = page.getByRole("status").filter({ hasText: "Bu listeye gönderim zamanlanmış olabilir." });
  await expect(held).toContainText("Sunucudan yanıt gelmedi.");
  await expect(zamanla(page)).toBeDisabled();
  await expect(gonder(page)).toBeDisabled();

  const again = async () => {
    await held.getByRole("button", { name: "Yine de yeniden zamanla…" }).click();
    await expect(dialog(page)).toContainText("Yeniden zamanlamak listedeki herkese aynı postayı ikinci kez gönderebilir.");
    // What was picked is still there.
    await expect(dialog(page).getByRole("button", { name: "Saat: 10:30" })).toBeVisible();
    await dialog(page).getByRole("button", { name: "Yine de yeniden zamanla", exact: true }).click();
  };
  skynotify.refuseSchedule(SERVER_ERROR);
  await again();
  await expect(held).toContainText("Sunucu bir hatayla yanıt verdi (HTTP 500).");
  await expect(gonder(page)).toBeDisabled();

  await again();
  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  // The first never reached the server.
  expect(paths(skynotify)).toEqual(["/mail_tasks/scheduled/list", "/mail_tasks/scheduled/list"]);
});

test("two presses at once schedule once", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { list } = seed(skynotify);
  await toList(page, list);
  await zamanla(page).click();
  await pickDay(page, dialog(page), "2026-12-24");
  await pickTime(page, dialog(page), "10:30");

  const held = skynotify.hold("POST", "/mail_tasks/scheduled/list", "answer");
  await dialog(page)
    .getByRole("button", { name: "Zamanla", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await held.reached;
  // While it is on its way the window stays, and takes no other press.
  await expect(dialog(page).getByRole("button", { name: "Zamanlanıyor…" })).toBeDisabled();
  await expect(dialog(page).getByRole("button", { name: /^Gün/ })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  held.release();
  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  expect(paths(skynotify)).toEqual(["/mail_tasks/scheduled/list"]);
});

test("people are scheduled one by one; one who may be scheduled already is said so, and scheduled again only when confirmed", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template } = seed(skynotify);
  await toPeople(page);
  await zamanla(page).click();
  await expect(dialog(page)).toContainText("Ayşe Yılmaz, Ali Can");
  await expect(dialog(page)).toContainText("2 kişi için 2 ayrı gönderim açılır; gidene kadar her biri kendi sayfasından değiştirilir ya da iptal edilir.");
  await pickDay(page, dialog(page), "2026-12-24");
  await pickTime(page, dialog(page), "10:30");
  skynotify.refuseSchedule(SERVER_ERROR);
  await dialog(page).getByRole("button", { name: "Zamanla", exact: true }).click();

  const people = page.getByRole("list", { name: "Kişiler" }).getByRole("listitem");
  await expect(people.nth(0)).toContainText("Zamanlanmış olabilir");
  await expect(people.nth(1)).toContainText("Zamanlandı");
  await expect(people.nth(1)).toContainText("Gidiş: 24 Ara 2026 10:30 (İstanbul saati)");

  await page.getByRole("button", { name: "Yeniden zamanla…" }).click();
  const again = dialog(page, "Kişilere yeniden zamanla");
  await expect(again).toContainText("aynı posta ikinci kez gidebilir: Ayşe Yılmaz");
  await again.getByRole("button", { name: "Yine de yeniden zamanla", exact: true }).click();
  await expect(people.nth(0)).toContainText("Gidiş: 24 Ara 2026 10:30 (İstanbul saati)");

  const asked = (person: (typeof PEOPLE)[number]) => ({
    path: "/mail_tasks/scheduled/single",
    body: {
      template_id: template,
      recipient_full_name: person.full_name,
      recipient_email: person.email,
      body_variables: { EventName: "GECEKODU" },
      scheduled_at: "2026-12-24T10:30:00+03:00",
    },
  });
  expect(skynotify.sendRequests().map(({ path, body }) => ({ path, body }))).toEqual([asked(PEOPLE[0]), asked(PEOPLE[1]), asked(PEOPLE[0])]);
});

const OFFERED: { name: string; profile: Profile; to: "list" | "people"; options?: Parameters<typeof seed>[1]; offered: boolean; sends: boolean }[] = [
  { name: "YK", profile: "yk", to: "list", offered: true, sends: true },
  { name: "who may write to lists, writing to people", profile: "sender", to: "people", offered: true, sends: true },
  { name: "who sends to people only", profile: "individual", to: "people", offered: false, sends: true },
  { name: "who sends to people only, writing to a list", profile: "personSender", to: "list", offered: false, sends: false },
  { name: "who submits for approval", profile: "member", to: "list", offered: false, sends: false },
  { name: "anyone before the mail that says a send did not go is seeded", profile: "sender", to: "list", options: { notice: false }, offered: false, sends: true },
  { name: "anyone while the server cannot schedule", profile: "sender", to: "list", options: { schedules: false }, offered: false, sends: true },
];

for (const { name, profile, to, options, offered, sends } of OFFERED) {
  test(`Zamanla is ${offered ? "" : "not "}offered to ${name}`, async ({ page, skynotify, signIn }) => {
    await signIn(profile);
    const { list } = seed(skynotify, options);
    if (to === "list") await toList(page, list);
    else await toPeople(page);
    await expect(page.getByRole("button", { name: "Onaya sun…" })).toBeVisible();
    await expect(gonder(page)).toHaveCount(sends ? 1 : 0);
    await expect(zamanla(page)).toHaveCount(offered ? 1 : 0);
  });
}

/** Opens a send's page. */
async function open(page: Page, id: string) {
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: TEMPLATE })).toBeVisible();
}

test("a scheduled send's page: too late to change, another's, one that could not go, and a refused save, which keeps what was written", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);

  // A minute and a half before its time it is still cancelled, no longer changed.
  await open(page, skynotify.addScheduled({ templateId: template, listId: list, at: "2026-12-23T08:01:30Z", sentBy: VIEWER.sub }));
  await expect(page.getByText("Gidişine 2 dakikadan az kaldı; artık değiştirilemez.")).toBeVisible();
  await expect(toolbar(page).getByRole("button", { name: "Düzenle" })).toBeDisabled();
  await expect(toolbar(page).getByRole("button", { name: "İptal et" })).toBeEnabled();

  // Tried again after its time: the server counts from the time it was scheduled for.
  await open(
    page,
    skynotify.addScheduled({
      templateId: template,
      listId: list,
      at: "2026-12-23T07:55:00Z",
      sentBy: VIEWER.sub,
      schedule: { attempts: 1, error: "keycloak_unavailable", next_attempt_at: "2026-12-23T08:10:00Z" },
    }),
  );
  await expect(page.getByText("Gidiş saati geldi; artık değiştirilemez.")).toBeVisible();
  await expect(page.getByText(/Sıradaki deneme: 23 Ara 2026 11:10/)).toBeVisible();
  await expect(toolbar(page).getByRole("button", { name: "Düzenle" })).toBeDisabled();
  await expect(toolbar(page).getByRole("button", { name: "İptal et" })).toBeEnabled();

  // Someone else's: read, not touched.
  await open(page, skynotify.addScheduled({ templateId: template, listId: list, at: "2026-12-24T07:30:00Z", sentBy: APPROVER.sub }));
  await expect(page.getByText("Gidiş: 24 Ara 2026 10:30 (İstanbul saati)").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Düzenle|İptal et)$/ })).toHaveCount(0);

  // Given up on: why, and that it will not go by itself.
  const failed = skynotify.addScheduled({
    templateId: template,
    listId: list,
    at: "2026-12-22T07:30:00Z",
    sentBy: VIEWER.sub,
    schedule: { state: "fire_failed", attempts: 1, error: "audience_empty" },
  });
  await open(page, failed);
  await expect(page.getByText("Listede ya da grupta posta gönderilebilecek kimse yok (hesap kapalı, e-posta yok ya da doğrulanmamış). Kimseye posta gitmedi ve kendiliğinden gitmez.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Alıcılar" })).toContainText("Kimseye gitmedi");
  await expect(page.getByRole("button", { name: /^(Düzenle|İptal et)$/ })).toHaveCount(0);

  // A time the server does not take keeps the form; its values change without its time; the server took it up before the second save.
  const single = skynotify.addScheduled({ templateId: template, recipient: PEOPLE[0], variables: { EventName: "GECEKODU" }, at: "2026-12-24T07:30:00Z", sentBy: VIEWER.sub });
  await open(page, single);
  const edit = page.getByRole("region", { name: "Düzenle" });
  await toolbar(page).getByRole("button", { name: "Düzenle" }).click();
  await edit.getByLabel("Etkinlik adı").fill("YTÜ Yazılım Yarışması");
  await axe(page);
  await pickDay(page, edit, "2026-12-23");
  await pickTime(page, edit, "11:05");
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(edit.getByRole("alert").filter({ hasText: "En erken 23 Ara 2026 11:10 (İstanbul saati) seçilebilir." })).toBeVisible();
  await expect(edit.getByLabel("Etkinlik adı")).toHaveValue("YTÜ Yazılım Yarışması");
  await pickDay(page, edit, "2026-12-24");
  await pickTime(page, edit, "10:30");
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText(/^Değişiklik kaydedildi\./)).toBeVisible();
  expect(skynotify.writes().at(-1)?.body).toEqual({ body_variables: { EventName: "YTÜ Yazılım Yarışması" }, revision: 1 });

  await toolbar(page).getByRole("button", { name: "Düzenle" }).click();
  await edit.getByLabel("Etkinlik adı").fill("GECEKODU");
  skynotify.setSchedule(single, { state: "firing" });
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(edit).toContainText("Değişiklik kaydedilmedi. Şu an gönderiliyor. Biraz sonra yeniden dene.");
  await expect(edit.getByLabel("Etkinlik adı")).toHaveValue("GECEKODU");
  await expect(page.getByText("Sıraya alınıyor", { exact: true })).toBeVisible();
});

test("changed by someone else meanwhile: what was written stays, the rest is theirs, and it is saved on theirs", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  const id = skynotify.addScheduled({ templateId: template, listId: list, variables: { EventName: "GECEKODU" }, at: "2026-12-24T07:30:00Z", sentBy: VIEWER.sub });
  await open(page, id);
  await toolbar(page).getByRole("button", { name: "Düzenle" }).click();
  const edit = page.getByRole("region", { name: "Düzenle" });
  await edit.getByLabel("Etkinlik adı").fill("YTÜ Yazılım Yarışması");
  skynotify.editElsewhere(id, { variables: { EventName: "GECEKODU 2027" }, at: "2026-12-24T11:00:00Z" });

  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(edit).toContainText("Değişiklik kaydedilmedi: bu gönderimi başkası değiştirdi. Son hâli yüklendi, yazdıkların duruyor. İkiniz de değiştirdiniz: Etkinlik adı. Kaydedersen seninki geçer.");
  await expect(edit.getByLabel("Etkinlik adı")).toHaveValue("YTÜ Yazılım Yarışması");
  await expect(edit.getByRole("button", { name: "Saat: 14:00" })).toBeVisible();

  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText("Değişiklik kaydedildi. Gidiş: 24 Ara 2026 14:00 (İstanbul saati).")).toBeVisible();
  const body_variables = { EventName: "YTÜ Yazılım Yarışması" };
  expect(skynotify.writes().map((write) => write.body)).toEqual([
    { body_variables, revision: 1 },
    { body_variables, revision: 2 },
  ]);
});

test("a change whose answer never came is looked up: said to be saved when the send has it, and to be saved again when it may not", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  const id = skynotify.addScheduled({ templateId: template, listId: list, variables: { EventName: "GECEKODU" }, at: "2026-12-24T07:30:00Z", sentBy: VIEWER.sub });
  const patch = `/mail_tasks/${id}/schedule`;
  const edit = page.getByRole("region", { name: "Düzenle" });
  const save = () => edit.getByRole("button", { name: "Kaydet" }).click();
  const change = async (time: string) => {
    await toolbar(page).getByRole("button", { name: "Düzenle" }).click();
    await pickTime(page, edit, time);
    await save();
  };
  /** The send itself, read again, has the new time. */
  const goes = (time: string) => expect(page.getByText(`Gidiş: 24 Ara 2026 ${time} (İstanbul saati)`, { exact: true }).first()).toBeVisible();
  await open(page, id);

  // It got there: the page has the new time, whether nothing came back or a proxy's error did.
  for (const { time, instead } of [{ time: "14:00", instead: null }, { time: "15:00", instead: { status: 502, body: {} } }]) {
    skynotify.loseAnswer("PATCH", patch, instead);
    await change(time);
    await expect(page.getByText(`Değişiklik kaydedildi. Gidiş: 24 Ara 2026 ${time} (İstanbul saati).`)).toBeVisible();
    await goes(time);
    await expect(edit).toHaveCount(0);
  }

  // It did not: what was picked stays, to be saved again.
  await page.route(`${E2E_API_URL}${patch}`, (route) => route.abort("connectionreset"), { times: 1 });
  await change("16:00");
  await expect(edit).toContainText("Sunucudan yanıt gelmedi. Değişiklik kaydedilmiş olabilir, ama gönderimde henüz görünmüyor. Yeniden kaydedebilirsin.");
  await expect(edit).not.toContainText("kaydedilmedi");
  await expect(edit.getByRole("button", { name: "Saat: 16:00" })).toBeVisible();
  await save();
  await expect(page.getByText("Değişiklik kaydedildi. Gidiş: 24 Ara 2026 16:00 (İstanbul saati).")).toBeVisible();
  await goes("16:00");

  // It got there, and the send could not be read either: saved again, it is found to be there.
  skynotify.loseAnswer("PATCH", patch);
  skynotify.loseAnswer("GET", `/mail_tasks/${id}`);
  await change("17:00");
  await expect(edit).toContainText("Değişiklik kaydedilmiş olabilir, sayfadaki bilgiler eski olabilir. Biraz sonra yeniden kaydet.");
  await save();
  await expect(page.getByText("Değişiklik kaydedildi. Gidiş: 24 Ara 2026 17:00 (İstanbul saati).")).toBeVisible();
  await goes("17:00");
  await expect(edit).toHaveCount(0);
});

test("a free announcement emptied of its body is warned about, as in the send form, and saved if the sender wants", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { list } = seed(skynotify);
  const free = skynotify.addTemplate({
    name: TEMPLATE,
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: "<div>{{safeHTML .BodyHtml}}</div>",
    plainText: "{{safeHTML .BodyHtml}}",
  }).id;
  const variables = { Subject: "GECEKODU başvuruları açıldı", BodyHtml: "<p>Başvurular açık.</p>" };
  await open(page, skynotify.addScheduled({ templateId: free, listId: list, variables, at: "2026-12-24T07:30:00Z", sentBy: VIEWER.sub }));
  await toolbar(page).getByRole("button", { name: "Düzenle" }).click();
  const edit = page.getByRole("region", { name: "Düzenle" });
  const body = edit.getByRole("textbox", { name: "Gövde" });
  const warning = edit.getByText("Gövde boş: duyuru metinsiz gider.");
  await expect(body).toContainText("Başvurular açık.");
  await expect(warning).toHaveCount(0);
  await body.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(warning).toBeVisible();
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText(/^Değişiklik kaydedildi\./)).toBeVisible();
  expect(skynotify.writes().map((write) => write.body)).toEqual([{ body_variables: { ...variables, BodyHtml: "" }, revision: 1 }]);
});

const NOT_SHOWN: { name: string; asText: boolean; note: string }[] = [
  { name: "a sensitive mail to one person", asText: false, note: "Bu gönderimin içeriği gizli tutuluyor; yalnız gidiş zamanı değişir." },
  { name: "a send whose values an older server gives as text", asText: true, note: "Gönderimin değişkenleri okunamıyor; yalnız gidiş zamanı değişir." },
];

for (const { name, asText, note } of NOT_SHOWN) {
  test(`only the time of ${name} is changed: no field is drawn, and no value is sent`, async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const { template, list } = seed(skynotify, { sensitive: !asText });
    skynotify.variablesAsText = asText;
    await open(
      page,
      skynotify.addScheduled({
        templateId: template,
        ...(asText ? { listId: list } : { recipient: PEOPLE[0] }),
        variables: { EventName: "GECEKODU" },
        at: "2026-12-24T07:30:00Z",
        sentBy: VIEWER.sub,
      }),
    );
    await toolbar(page).getByRole("button", { name: "Düzenle" }).click();
    const edit = page.getByRole("region", { name: "Düzenle" });
    await expect(edit).toContainText(note);
    await expect(edit.getByRole("textbox")).toHaveCount(0);
    await expect(edit.locator("iframe")).toHaveCount(0);
    await pickTime(page, edit, "14:00");
    await edit.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByText("Değişiklik kaydedildi. Gidiş: 24 Ara 2026 14:00 (İstanbul saati).")).toBeVisible();
    expect(skynotify.writes().map((write) => write.body)).toEqual([{ scheduled_at: "2026-12-24T14:00:00+03:00", revision: 1 }]);
  });
}

test("a page left open follows the send once its time comes", async ({ page, skynotify, signIn }) => {
  await page.clock.install({ time: new Date(NOW) });
  await signIn("sender");
  const { template, list } = seed(skynotify);
  const id = skynotify.addScheduled({ templateId: template, listId: list, at: "2026-12-23T08:03:00Z", sentBy: VIEWER.sub });
  await open(page, id);
  await expect(toolbar(page).getByRole("button", { name: "Düzenle" })).toBeEnabled();

  skynotify.setSchedule(id, { state: "firing" });
  await page.clock.fastForward("03:05");
  await expect(page.getByText("Sıraya alınıyor", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Düzenle|İptal et)$/ })).toHaveCount(0);

  skynotify.fire(id);
  await page.clock.fastForward("00:20");
  await expect(page.getByRole("region", { name: "Alıcılar" })).toContainText("Ayşe Yılmaz");
  await expect(page.getByText("Sıraya alınıyor", { exact: true })).toHaveCount(0);
});

test("cancelled once its time came: the question does not promise that nobody gets it, and a mail that went is said to have gone", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  const question = page.getByRole("alertdialog", { name: "Gönderim iptal edilsin mi?" });
  await open(page, skynotify.addScheduled({ templateId: template, listId: list, at: "2026-12-23T07:59:50Z", sentBy: VIEWER.sub }));
  await toolbar(page).getByRole("button", { name: "İptal et" }).click();
  await expect(question).toContainText("Gidiş saati geldi: gönderim başladıysa yalnız kalan alıcılar iptal edilir.");
  await expect(question).not.toContainText("Kimseye posta gitmeyecek");

  const single = skynotify.addScheduled({ templateId: template, recipient: PEOPLE[0], at: "2026-12-23T07:59:50Z", sentBy: VIEWER.sub });
  await open(page, single);
  await toolbar(page).getByRole("button", { name: "İptal et" }).click();
  await expect(question).toContainText("Gidiş saati geldi: posta gitmiş olabilir, gittiyse iptal edilemez.");
  skynotify.fire(single);
  await question.getByRole("button", { name: "Gönderimi iptal et" }).click();
  await expect(page.getByText("Posta gitti; artık iptal edilemez.")).toBeVisible();
  // The page is read again: it is a send that went.
  await expect(page.getByRole("region", { name: "Alıcılar" })).toContainText("Ayşe Yılmaz");
  await expect(toolbar(page).getByRole("button", { name: /Düzenle|İptal et/ })).toHaveCount(0);
});

test("the home screen lists a scheduled send that could not go; a server that cannot schedule is asked for none", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const { template, list } = seed(skynotify);
  skynotify.addScheduled({ templateId: template, listId: list, at: "2026-12-22T07:30:00Z", schedule: { state: "fire_failed", attempts: 1, error: "audience_empty" } });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Dikkat isteyenler" }).getByRole("link", { name: `Başlatılamadı: ${TEMPLATE}` })).toBeVisible();

  skynotify.closeSchedules();
  skynotify.requests.length = 0;
  await page.goto("/mail-tasks");
  await expect(page.getByRole("group", { name: "Durum" }).getByRole("button", { name: "Sorunlu" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: LIST })).toBeVisible();
  await expect(page.getByRole("group", { name: "Durum" }).getByRole("button", { name: /Zamanlandı|Başlatılamadı/ })).toHaveCount(0);
});

test("on a phone the window fits, and its pickers work by touch", async ({ page, skynotify, signIn }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn("sender");
  const { list } = seed(skynotify);
  await toList(page, list);
  await zamanla(page).click();
  await pickDay(page, dialog(page), "2026-12-24");
  await pickTime(page, dialog(page), "03:30");
  await expect(dialog(page)).toContainText("03:00–04:00 arası sunucunun bakım saati; gönderim gecikebilir.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await axe(page);
  await dialog(page).getByRole("button", { name: "Zamanla", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\/b1c2d3e4-/);
  expect(paths(skynotify)).toEqual(["/mail_tasks/scheduled/list"]);
});
