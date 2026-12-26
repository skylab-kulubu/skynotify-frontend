/**
 * Where a send goes, on the send form: by mail, to the in-app inbox of its
 * people, or both; and when a request for approval goes. What these tests hold
 * is that a SkyNotify that takes neither (off, or older) leaves the form and
 * its requests as they were, that a time asked for is never sent as "at once",
 * and that a submission whose answer was lost is not made twice.
 */
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { MEMBER } from "./fixtures/session";

const NOW = "2026-12-23T08:00:00Z";
const DAY = 24 * 3600_000;
const TEMPLATE = "Etkinlik hatırlatması";
const PEOPLE = [
  { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
  { full_name: "Ali Can", email: "ali@ornek.com" },
];
const INBOX = { title: "Bahar şenliği", summary: "Cuma 18.00, Davutpaşa", link: "/events/bahar" };
const INBOX_LATER = { ...INBOX, title: "Bahar şenliği ertelendi" };

function seed(skynotify: MockSkyNotify, channels: { inbox?: boolean; schedule?: boolean } | null = { schedule: true }) {
  const template = skynotify.addTemplate({
    name: TEMPLATE,
    key: "event.reminder",
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: "<p>Merhaba {{.FullName}}, {{.EventName}} yarın.</p>",
    plainText: "Merhaba {{.FullName}}, {{.EventName}} yarın.",
    operatorRequired: ["EventName"],
    contentSensitive: false,
  }).id;
  if (channels) skynotify.openApprovalChannels(channels);
  skynotify.openSchedules(NOW);
  return {
    template,
    group: skynotify.addList({ name: "ALGOLAB", source: "keycloak", recipients: PEOPLE }),
    list: skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PEOPLE }),
  };
}

const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();
const content = (page: Page) => page.getByRole("region", { name: "İçerik", exact: true });
const review = (page: Page) => page.getByRole("region", { name: "Gözden geçir", exact: true });
const channel = (page: Page, name: string) => page.getByRole("group", { name: "Kanallar" }).getByRole("checkbox", { name: new RegExp(`^${name}`) });
const dialog = (page: Page) => page.getByRole("dialog");
const submit = (page: Page) => page.getByRole("button", { name: "Onaya sun…", exact: true });
const submissions = (skynotify: MockSkyNotify) => skynotify.approvalRequests().filter(({ method }) => method === "POST").map(({ body }) => body as Record<string, unknown>);

async function pickTemplate(page: Page) {
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: new RegExp(TEMPLATE) }).check();
}

async function writeInbox(page: Page) {
  await page.getByLabel("Kutu başlığı").fill(INBOX.title);
  await page.getByLabel("Kutu özeti").fill(INBOX.summary);
  await page.getByLabel("Kutu bağlantısı").fill(INBOX.link);
}

/** The mail for a list, on the last step. */
async function toReview(page: Page, list: string) {
  await page.goto(`/mail-tasks/create?mail_list_id=${list}`);
  await pickTemplate(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await expect(review(page)).toBeVisible();
}

async function pickWhen(page: Page, form: Locator, day: string, time: string) {
  await form.getByRole("button", { name: /^Gün/ }).click();
  await page.locator(`[data-day="${day}"]`).getByRole("button").click();
  const [hour, minute] = time.split(":");
  await form.getByRole("button", { name: /^Saat/ }).click();
  const picker = page.getByRole("dialog", { name: /^Saat/ });
  await picker.getByRole("listbox", { name: "Saat" }).getByRole("option", { name: hour, exact: true }).click();
  await picker.getByRole("listbox", { name: "Dakika" }).getByRole("option", { name: minute, exact: true }).click();
  await picker.getByRole("button", { name: "Seç", exact: true }).click();
  await expect(form.getByRole("button", { name: `Saat: ${time}` })).toBeVisible();
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

/** Counts a send by its own body: the inbox only when it goes there. */
async function counts(page: Page) {
  const asked: Record<string, unknown>[] = [];
  await page.route(`${E2E_API_URL}/mail_tasks/skip-count`, (route) => {
    const body = route.request().postDataJSON() as { channels?: string[] };
    asked.push(body);
    const mail = !body.channels || body.channels.includes("email");
    return route.fulfill({
      json: {
        recipients: mail ? 185 : 0,
        not_sent: mail ? 3 : 0,
        classes: { suppressed: mail ? 3 : 0, preference: 0, reserved: 0, render: 0 },
        no_consent: 0,
        unknown: [],
        inbox: body.channels?.includes("inbox") ? { written: 190, skipped: { no_account: 4, preference: 0, disabled: 0, already_received: 0 } } : null,
      },
    });
  });
  return asked;
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW));
});

test("a club group is sent to by mail and to the inbox, each with its own preview and count", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, group } = seed(skynotify);
  const asked = await counts(page);
  await page.goto(`/mail-tasks/create?mail_list_id=${group}`);
  await pickTemplate(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await expect(channel(page, "E-posta")).toBeChecked();
  await expect(channel(page, "Uygulama içi kutu")).not.toBeChecked();
  await expect(page.getByLabel("Kutu başlığı")).toHaveCount(0);

  await channel(page, "Uygulama içi kutu").click();
  await next(page);
  await expect(page.getByText("Kutu başlığını yaz.")).toBeVisible();
  await expect(page.getByLabel("Kutu başlığı")).toBeFocused();
  await writeInbox(page);
  await expect(page.getByRole("region", { name: "Uygulama içi kutu" }).first()).toContainText(INBOX.summary);
  await expect(page.locator('iframe[title="Gönderim önizlemesi"]').first()).toBeAttached();
  await axe(page);

  await next(page);
  await expect(review(page)).toContainText("E-posta: 182 kişi");
  await expect(review(page)).toContainText("3 kişi almayacak: 3 engellenen adres");
  await expect(review(page)).toContainText("Kutu: 190 kişi");
  await expect(review(page)).toContainText("4 kişi: hesabı yok");
  await expect(review(page)).toContainText(INBOX.title);
  expect(asked.at(-1)).toMatchObject({ mail_list_id: group, channels: ["email", "inbox"], inbox: INBOX });
  await axe(page);

  await page.getByRole("button", { name: "Gönder…", exact: true }).click();
  await expect(dialog(page)).toContainText("“ALGOLAB” listesi");
  await expect(dialog(page)).toContainText("E-posta: 182 kişi");
  await expect(dialog(page)).toContainText("Kutu: 190 kişi");
  await expect(dialog(page)).not.toContainText("(2 kişi)");
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\//);
  const [sent] = skynotify.sendRequests();
  expect(sent.body).toMatchObject({ template_id: template, mail_list_id: group, body_variables: { EventName: "GECEKODU" }, channels: ["email", "inbox"], inbox: INBOX });
});

test("the inbox alone asks for no mail; another audience has no inbox and is counted anew", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { group } = seed(skynotify);
  const asked = await counts(page);
  await page.goto(`/mail-tasks/create?mail_list_id=${group}`);
  await pickTemplate(page);
  await channel(page, "E-posta").click();
  await next(page);
  await expect(page.getByText("En az bir kanal seç.")).toBeVisible();

  await channel(page, "Uygulama içi kutu").click();
  await expect(page.getByLabel("Etkinlik adı")).toHaveCount(0);
  await expect(page.locator('iframe[title="Gönderim önizlemesi"]')).toHaveCount(0);
  await writeInbox(page);
  await next(page);
  await expect(review(page)).toContainText("Kutu: 190 kişi");
  await expect(review(page)).not.toContainText("E-posta:");
  await expect(review(page)).not.toContainText("Konu");
  await expect(page.getByRole("button", { name: "Test postası…" })).toHaveCount(0);
  expect(asked.at(-1)).toMatchObject({ body_variables: {}, channels: ["inbox"] });

  // An internal list has addresses, not accounts.
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await content(page).getByRole("button", { name: "Değiştir" }).click();
  await page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: /GECEKODU katılımcıları/ }).check();
  await next(page);
  await expect(channel(page, "Uygulama içi kutu")).toBeDisabled();
  await expect(channel(page, "Uygulama içi kutu")).not.toBeChecked();
  await expect(content(page)).toContainText("Kutu yalnız kulüp gruplarına, ekiplere ve form yanıtlayanlarına açık.");
  await axe(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await expect(review(page)).toContainText(/Gitmeyecek\s*3 kişi/);
  await expect(review(page)).not.toContainText("Kutu");
  expect(asked.at(-1)).not.toHaveProperty("channels");
});

for (const [name, channels] of [
  ["an older SkyNotify", null],
  ["one whose inbox is off", { inbox: false }],
] as const) {
  test(`${name} leaves the form and its requests as they were`, async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const { template, group } = seed(skynotify, channels);
    await toReview(page, group);
    await page.getByRole("button", { name: "Geri", exact: true }).click();
    await expect(page.getByLabel("Etkinlik adı")).toBeVisible();
    await expect(page.getByText("Kanallar", { exact: true })).toHaveCount(0);
    await next(page);
    await submit(page).click();
    await expect(dialog(page).getByRole("radio")).toHaveCount(0);
    await dialog(page).getByRole("button", { name: "Onaya sun", exact: true }).click();
    await expect(page).toHaveURL(/\/mail-approvals\/show\//);
    expect(submissions(skynotify)).toEqual([{ template_id: template, mail_list_id: group, body_variables: { EventName: "GECEKODU" } }]);
  });
}

test("a request for approval goes at once unless a later time is picked, and a refused time keeps the window", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { group } = seed(skynotify);
  await toReview(page, group);
  await submit(page).click();
  const form = dialog(page).filter({ has: page.getByRole("radiogroup", { name: "Ne zaman gitsin" }) });
  await expect(form.getByRole("radio", { name: "Onaylanınca hemen" })).toBeChecked();
  await form.getByRole("radio", { name: "İleri bir saatte" }).click();
  await form.getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText("Gün ve saat seç.");
  await pickWhen(page, form, "2026-12-23", "11:05");
  await form.getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("En erken 23 Ara 2026 11:10");
  await expect(form).toContainText("o saate kadar onaylanmazsa kendiliğinden gitmez");
  await axe(page);

  await pickWhen(page, form, "2026-12-24", "10:00");
  await form.getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  await expect(page.getByText(/Onaylanırsa 24 Ara 2026 10:00 \(İstanbul saati\) gönderilir\./)).toBeVisible();
  expect(submissions(skynotify).map((body) => body.scheduled_at)).toEqual(["2026-12-23T11:05:00+03:00", "2026-12-24T10:00:00+03:00"]);
});

test("a time picked and then taken back is not sent with the request", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { group } = seed(skynotify);
  await toReview(page, group);
  await submit(page).click();
  const form = dialog(page).filter({ has: page.getByRole("radiogroup", { name: "Ne zaman gitsin" }) });
  await form.getByRole("radio", { name: "İleri bir saatte" }).click();
  await pickWhen(page, form, "2026-12-24", "10:00");
  await form.getByRole("radio", { name: "Onaylanınca hemen" }).click();
  await form.getByRole("button", { name: "Onaya sun", exact: true }).dblclick();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  expect(submissions(skynotify)).toHaveLength(1);
  expect(submissions(skynotify)[0]).not.toHaveProperty("scheduled_at");
});

test("submitting a rejected request again keeps its inbox and its time", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { template, group } = seed(skynotify);
  // The request's time counts from now: so does the page's clock.
  const now = new Date();
  skynotify.openSchedules(now.toISOString());
  await page.clock.setFixedTime(now);
  const id = skynotify.addApproval({ templateId: template, listId: group, variables: {}, submitter: MEMBER, state: "rejected", channels: ["inbox"], inbox: INBOX, schedule: { in: 3 * DAY } });
  const at = skynotify.approval(id).schedule!.scheduled_at;
  await page.goto(`/mail-approvals/edit/${id}`);
  await expect(channel(page, "Uygulama içi kutu")).toBeChecked();
  await expect(channel(page, "E-posta")).not.toBeChecked();
  await expect(page.getByLabel("Kutu başlığı")).toHaveValue(INBOX.title);
  await next(page);
  await page.getByRole("button", { name: "Yeniden onaya sun…", exact: true }).click();
  await expect(dialog(page).getByRole("radio", { name: "İleri bir saatte" })).toBeChecked();
  await dialog(page).getByRole("button", { name: "Yeniden onaya sun", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/mail-approvals/show/${id}`));
  const [body] = submissions(skynotify);
  expect(body).toMatchObject({ channels: ["inbox"], inbox: INBOX, body_variables: {} });
  // The form asks by the minute.
  expect(Math.floor(Date.parse(String(body.scheduled_at)) / 60_000)).toBe(Math.floor(Date.parse(at) / 60_000));
});

test("a request submitted again while the inbox is off says it goes by mail alone", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { template, group } = seed(skynotify, { inbox: false });
  const id = skynotify.addApproval({ templateId: template, listId: group, variables: { EventName: "GECEKODU" }, submitter: MEMBER, state: "rejected", channels: ["email", "inbox"], inbox: INBOX });
  await page.goto(`/mail-approvals/edit/${id}`);
  await expect(page.getByText("Uygulama içi kutuya gönderim şu an kapalı. Bu gönderim yalnız e-postayla gider.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Kanallar" })).toHaveCount(0);
});

test("a submission whose answer was lost is found, not made again", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { group } = seed(skynotify);
  await toReview(page, group);
  skynotify.loseNextSubmission();
  await submit(page).click();
  await dialog(page).getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(review(page)).toContainText("Bu sayfadan yeniden sunarsan önce ona bakılır. Sayfadan ayrılırsan yeniden sunmadan önce Onaylar listesine bak.");
  await submit(page).click();
  await dialog(page).getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  await expect(page.getByText("İstek zaten sunulmuş.")).toBeVisible();
  expect(submissions(skynotify)).toHaveLength(1);
});

test("a lost submission changed since is said, and a second one is only made when asked again", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { group } = seed(skynotify);
  await toReview(page, group);
  skynotify.loseNextSubmission();
  const confirm = async () => {
    await submit(page).click();
    await dialog(page).getByRole("button", { name: "Onaya sun", exact: true }).click();
  };
  await confirm();
  await expect(review(page)).toContainText("İstek sunulmuş olabilir.");
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await page.getByLabel("Etkinlik adı").fill("GECEKODU 2");
  await next(page);
  await confirm();
  await expect(review(page)).toContainText("Az önceki istek sunulmuş, ama son değişikliklerin onda yok.");
  expect(submissions(skynotify)).toHaveLength(1);
  await confirm();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  expect(submissions(skynotify)).toHaveLength(2);
});

test("a draft keeps the inbox text and sends it", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, group } = seed(skynotify);
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: group, body_variables: {}, channels: ["inbox"], inbox: INBOX });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await expect(page.getByLabel("Kutu başlığı")).toHaveValue(INBOX.title);
  await page.getByLabel("Kutu başlığı").fill(INBOX_LATER.title);
  // An opened draft says it is saved already: wait for the save itself.
  await expect.poll(() => (skynotify.drafted()[0].inbox as typeof INBOX).title).toBe(INBOX_LATER.title);
  expect(skynotify.drafted()[0]).toMatchObject({ channels: ["inbox"], inbox: INBOX_LATER });
  await next(page);
  await page.getByRole("button", { name: "Gönder…", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\//);
});

test("an inbox text stays with the draft when its audience has no inbox", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, group } = seed(skynotify);
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: group, body_variables: { EventName: "GECEKODU" }, channels: ["email", "inbox"], inbox: INBOX });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await expect(page.getByLabel("Kutu başlığı")).toHaveValue(INBOX.title);
  await content(page).getByRole("button", { name: "Değiştir" }).click();
  await page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: /GECEKODU katılımcıları/ }).check();
  await expect.poll(() => skynotify.drafted()[0].channels).toBeNull();
  expect(skynotify.drafted()[0].inbox).toEqual(INBOX);

  await expect(page.getByText(/^Taslak kaydedildi/)).toBeVisible();
  await page.reload();
  await content(page).getByRole("button", { name: "Değiştir" }).click();
  await page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: /ALGOLAB/ }).check();
  await next(page);
  await channel(page, "Uygulama içi kutu").click();
  await expect(page.getByLabel("Kutu başlığı")).toHaveValue(INBOX.title);
});

test("while the inbox is off a draft with an inbox text is not written over", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, group } = seed(skynotify, { inbox: false });
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: group, body_variables: { EventName: "GECEKODU" }, channels: ["email", "inbox"], inbox: INBOX });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU 2");
  await expect(page.getByText("Kutu metnin silinmesin diye taslak eski hâliyle duruyor.", { exact: false })).toBeVisible();
  expect(skynotify.drafted()[0]).toMatchObject({ inbox: INBOX, body_variables: { EventName: "GECEKODU" } });
});

test("a draft whose time has passed keeps the later time picked, and asks for a new one", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { template, group } = seed(skynotify);
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: group, body_variables: { EventName: "GECEKODU" }, scheduled_at: "2026-12-22T10:00:00+03:00" }, undefined, MEMBER.sub);
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU 2");
  await expect.poll(() => (skynotify.drafted()[0].body_variables as Record<string, string>).EventName).toBe("GECEKODU 2");
  expect(Date.parse(String(skynotify.drafted()[0].scheduled_at))).toBe(Date.parse("2026-12-22T10:00:00+03:00"));

  await expect(page.getByText(/^Taslak kaydedildi/)).toBeVisible();
  await page.reload();
  await next(page);
  await submit(page).click();
  await expect(dialog(page).getByRole("radio", { name: "İleri bir saatte" })).toBeChecked();
  await dialog(page).getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("Bu saat geçti; ileri bir saat seç.");
  expect(submissions(skynotify)).toHaveLength(0);
});

test("the channels and the time are picked with the keyboard alone", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { group } = seed(skynotify);
  await page.goto(`/mail-tasks/create?mail_list_id=${group}`);
  await pickTemplate(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await channel(page, "E-posta").focus();
  await page.keyboard.press("Tab");
  await expect(channel(page, "Uygulama içi kutu")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(channel(page, "Uygulama içi kutu")).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Kutu başlığı")).toBeFocused();
  await page.keyboard.type(INBOX.title);
  await page.getByRole("button", { name: "Devam", exact: true }).press("Enter");

  await submit(page).press("Enter");
  await dialog(page).getByRole("radio", { name: "Onaylanınca hemen" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(dialog(page).getByRole("radio", { name: "İleri bir saatte" })).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(dialog(page).getByRole("button", { name: /^Gün/ })).toBeFocused();
  await dialog(page).getByRole("radio", { name: "İleri bir saatte" }).focus();
  await page.keyboard.press("ArrowLeft");
  await dialog(page).getByRole("button", { name: "Onaya sun", exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  expect(submissions(skynotify)[0]).toMatchObject({ channels: ["email", "inbox"], inbox: { title: INBOX.title } });
  expect(submissions(skynotify)[0]).not.toHaveProperty("scheduled_at");
});

test("the channels fit a 320 px screen", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { group } = seed(skynotify);
  await counts(page);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(`/mail-tasks/create?mail_list_id=${group}`);
  await pickTemplate(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await channel(page, "Uygulama içi kutu").click();
  await writeInbox(page);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  await next(page);
  await expect(review(page)).toContainText("Kutu: 190 kişi");
  expect(await wide()).toBeLessThanOrEqual(0);
});
