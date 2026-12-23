/**
 * Drafts of a send (skynotify-backend docs/gonderim-taslagi.md): what is
 * written is kept by itself, opened again from Taslaklar and sent. What these
 * tests hold is that nothing another tab wrote is overwritten without being
 * asked, that a draft goes out once whatever becomes of the answer, and that
 * a server without drafts leaves the form as it was.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { asksFirst, expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { MEMBER } from "./fixtures/session";

const NOW = "2026-12-23T08:00:00Z";
const TEMPLATE = "Etkinlik hatırlatması";
const LIST = "GECEKODU katılımcıları";
const PEOPLE = [
  { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
  { full_name: "Ali Can", email: "ali@ornek.com" },
];

function seed(skynotify: MockSkyNotify, { drafts = true } = {}) {
  const template = skynotify.addTemplate({
    name: TEMPLATE,
    key: "event.reminder",
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: "<p>Merhaba {{.FullName}}, {{.EventName}} yarın.</p>",
    plainText: "Merhaba {{.FullName}}, {{.EventName}} yarın.",
    contentSensitive: false,
  }).id;
  if (drafts) skynotify.openDrafts();
  return { template, list: skynotify.addList({ name: LIST, recipients: PEOPLE }) };
}

const step = (page: Page) => page.locator('[aria-current="step"]');
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();
const field = (page: Page) => page.getByLabel("Etkinlik adı");
const kept = (page: Page) => page.getByText(/^Taslak kaydedildi · /);
const conflict = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });
const gonder = (page: Page) => page.getByRole("button", { name: "Gönder…", exact: true });
const confirmation = (page: Page) => page.getByRole("dialog", { name: "Şimdi gönder (onaysız)" });
const draftRequests = (skynotify: MockSkyNotify, method: string) => skynotify.requests.filter((request) => request.method === method && request.path.startsWith("/mail_task_drafts"));
const names = (skynotify: MockSkyNotify) => skynotify.drafted().map((draft) => (draft.body_variables as Record<string, string>).EventName);

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

async function pickTemplate(page: Page) {
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: new RegExp(TEMPLATE) }).check();
}

/** The form on İçerik with the list picked and the event named; nothing waits to be saved. */
async function written(page: Page, list: string, event = "GECEKODU") {
  await page.goto(`/mail-tasks/create?mail_list_id=${list}`);
  await pickTemplate(page);
  await field(page).fill(event);
  await expect(kept(page)).toBeVisible();
}

test("what is written is kept by itself, found in Taslaklar, opened, changed and sent once", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  await page.goto(`/mail-tasks/create?mail_list_id=${list}`);
  await pickTemplate(page);
  await expect(page.getByRole("link", { name: "Taslaklar", exact: true })).toBeVisible();
  // A template picked alone is no draft.
  await page.waitForTimeout(2000);
  expect(draftRequests(skynotify, "PUT")).toEqual([]);
  await field(page).fill("GECEKODU");
  await expect(kept(page)).toBeVisible();
  expect(await asksFirst(page)).toBe(false);
  await axe(page);

  await page.getByRole("link", { name: "Taslaklar", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/drafts$/);
  const row = page.getByRole("link", { name: TEMPLATE });
  await expect(page.getByText(LIST, { exact: true })).toBeVisible();
  await axe(page);
  await row.click();
  await expect(page).toHaveURL(/\/mail-tasks\/create\?draft=/);
  await expect(step(page)).toHaveText(/İçerik/);
  await expect(field(page)).toHaveValue("GECEKODU");
  // Opening one writes nothing.
  await page.waitForTimeout(2000);
  expect(draftRequests(skynotify, "PUT")).toHaveLength(1);

  await field(page).fill("ARTLAB");
  await next(page);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\//);

  // Through the draft, and no other way.
  expect(skynotify.sendRequests()).toEqual([]);
  const [sent] = draftRequests(skynotify, "POST");
  expect(sent.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(draftRequests(skynotify, "PUT").at(-1)?.body).toMatchObject({ template_id: template, mail_list_id: list, recipients: [], body_variables: { EventName: "ARTLAB" } });
  expect(skynotify.drafted()).toEqual([]);
});

test("a draft changed in another tab is not overwritten: its author opens the newer or writes theirs", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: list, body_variables: { EventName: "GECEKODU" } });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await expect(field(page)).toHaveValue("GECEKODU");

  skynotify.writeDraft({ body_variables: { EventName: "Öteki sekme" } }, id);
  await field(page).fill("Bu sekme");
  const notice = conflict(page, "Bu taslak başka bir sekmede değişti.");
  await expect(notice).toBeVisible();
  await axe(page);
  await next(page);
  await expect(gonder(page)).toBeDisabled();
  await expect(page.getByText("Önce taslağın hangi hâlinin kalacağını seç.")).toBeVisible();
  expect(names(skynotify)).toEqual(["Öteki sekme"]);

  await notice.getByRole("button", { name: "Yenisini aç" }).click();
  await expect(notice).toHaveCount(0);
  await expect(field(page)).toHaveValue("Öteki sekme");

  skynotify.writeDraft({ body_variables: { EventName: "Yine öteki" } }, id);
  await field(page).fill("Benimki");
  await notice.getByRole("button", { name: "Benimkini yaz" }).click();
  await expect(notice).toHaveCount(0);
  await expect(kept(page)).toBeVisible();
  expect(names(skynotify)).toEqual(["Benimki"]);
  await next(page);
  await expect(gonder(page)).toBeEnabled();
});

test("a draft sent or deleted in another tab is not sent again: what is written becomes a draft of its own", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: list, body_variables: { EventName: "GECEKODU" } });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await next(page);
  await expect(gonder(page)).toBeEnabled();
  skynotify.sendDraftElsewhere(id);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  const sent = conflict(page, "Bu taslak gönderilmiş.");
  await expect(sent.getByRole("link", { name: "Gönderimi aç" })).toHaveAttribute("href", /\/mail-tasks\/show\//);
  expect(skynotify.sendRequests()).toEqual([]);
  await sent.getByRole("button", { name: "Yeni taslak olarak kaydet" }).click();
  await expect(kept(page)).toBeVisible();
  const [renewed] = skynotify.drafted();
  expect(renewed.id).not.toBe(id);

  skynotify.dropDraft(renewed.id);
  await page.getByRole("button", { name: "Geri", exact: true }).click();
  await field(page).fill("ARTLAB");
  await conflict(page, "Bu taslak silinmiş.").getByRole("button", { name: "Yeni taslak olarak kaydet" }).click();
  await expect(kept(page)).toBeVisible();
  expect(names(skynotify)).toEqual(["ARTLAB"]);
});

test("a send whose answer was lost goes once when it is sent again", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { list } = seed(skynotify);
  await written(page, list);
  await next(page);
  const [draft] = skynotify.drafted();
  skynotify.loseAnswer("POST", `/mail_task_drafts/${draft.id}/send`);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page.getByText("Yeniden gönderirsen ikinci kez gitmez.")).toBeVisible();
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\//);
  const [first, second, ...more] = draftRequests(skynotify, "POST");
  expect(second.key).toBe(first.key);
  expect(more).toEqual([]);
  expect(skynotify.sendRequests()).toEqual([]);
});

test("a send to people goes through its draft, and an address that cannot be kept is said", async ({ page, skynotify, signIn, place }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/mail-tasks/create");
  await page.getByRole("radio", { name: "Kişiler", exact: true }).click();
  await page.getByLabel("1. kişinin adı soyadı").fill(PEOPLE[0].full_name);
  await page.getByLabel("1. kişinin e-posta adresi").fill(PEOPLE[0].email);
  await page.getByRole("button", { name: "Kişi ekle" }).click();
  await page.getByLabel("2. kişinin adı soyadı").fill(PEOPLE[1].full_name);
  await page.getByLabel("2. kişinin e-posta adresi").fill("ali@");
  await expect(page.getByText("Adresi eksik ya da hatalı 1 kişi kaydedilmedi.")).toBeVisible();
  // The panel asks before the one that is not kept goes.
  expect(await asksFirst(page)).toBe(place === "panel");
  await page.getByLabel("2. kişinin e-posta adresi").fill(PEOPLE[1].email);
  await next(page);
  await pickTemplate(page);
  await field(page).fill("GECEKODU");
  await next(page);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page.getByRole("list", { name: "Kişiler" }).getByRole("listitem")).toHaveCount(2);
  expect(skynotify.sendRequests()).toEqual([]);
  expect(draftRequests(skynotify, "PUT").at(-1)?.body).toMatchObject({ mail_list_id: null, recipients: PEOPLE });
  expect(draftRequests(skynotify, "POST")).toHaveLength(1);
});

test("a send submitted for approval leaves no draft: a delete that fails is tried again, and nothing is submitted twice", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { list } = seed(skynotify);
  await written(page, list);
  await next(page);
  const [draft] = skynotify.drafted();
  skynotify.loseAnswer("DELETE", `/mail_task_drafts/${draft.id}`, { status: 500, body: { code: "server.internal_server_error", message: "x" } });
  await page.getByRole("button", { name: /^Onaya sun/ }).click();
  const submit = page.getByRole("dialog", { name: "Onaya sun" }).getByRole("button", { name: /^Onaya sun|^Sunuluyor/ });
  await submit.click();
  await expect.poll(() => draftRequests(skynotify, "DELETE").length).toBe(1);
  // Submitted; the draft is still being deleted.
  await expect(submit).toBeDisabled();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  expect(draftRequests(skynotify, "DELETE")).toHaveLength(2);
  expect(skynotify.drafted()).toEqual([]);
  expect(skynotify.approvalRequests()).toHaveLength(1);
});

test("a draft changed, submitted or deleted in another tab is not submitted for approval: the form says so", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { template, list } = seed(skynotify);
  const submitButton = page.getByRole("button", { name: "Onaya sun…", exact: true });
  const submit = page.getByRole("dialog", { name: "Onaya sun" }).getByRole("button", { name: "Onaya sun", exact: true });
  const open = async () => {
    const id = skynotify.writeDraft({ template_id: template, mail_list_id: list, body_variables: { EventName: "GECEKODU" } }, undefined, MEMBER.sub);
    await page.goto(`/mail-tasks/create?draft=${id}`);
    await next(page);
    await submitButton.click();
    return id;
  };

  const changed = await open();
  skynotify.writeDraft({ body_variables: { EventName: "Öteki sekme" } }, changed, MEMBER.sub);
  await submit.click();
  const notice = conflict(page, "Bu taslak başka bir sekmede değişti.");
  await expect(notice).toBeVisible();
  // Until one is chosen, the button is closed.
  await expect(submitButton).toBeDisabled();
  await expect(page.getByText("Önce taslağın hangi hâlinin kalacağını seç.")).toBeVisible();
  expect(names(skynotify)).toEqual(["Öteki sekme"]);
  skynotify.dropDraft(changed);

  // Submitted in another tab, the draft is gone, as when it is deleted.
  const submitted = await open();
  skynotify.dropDraft(submitted);
  await submit.click();
  await expect(conflict(page, "Bu taslak silinmiş.")).toBeVisible();
  await expect(submitButton).toBeDisabled();
  expect(skynotify.approvalRequests()).toEqual([]);

  // Chosen, it is submitted once.
  await page.getByRole("button", { name: "Yeni taslak olarak kaydet" }).click();
  await expect(kept(page)).toBeVisible();
  await submitButton.click();
  await submit.click();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  expect(skynotify.approvalRequests()).toHaveLength(1);
  expect(skynotify.drafted()).toEqual([]);
});

test("a send that may have gone is not made again past its draft for one person more", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { template } = seed(skynotify);
  const recipients = Array.from({ length: 100 }, (_, n) => ({ email: `kisi${n}@ornek.com`, full_name: `Kişi ${n}` }));
  const id = skynotify.writeDraft({ template_id: template, recipients, body_variables: { EventName: "GECEKODU" } });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await next(page);
  skynotify.loseAnswer("POST", `/mail_task_drafts/${id}/send`);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page.getByText("Yeniden gönderirsen ikinci kez gitmez.")).toBeVisible();

  const back = page.getByRole("button", { name: "Geri", exact: true });
  await back.click();
  await back.click();
  await page.getByRole("button", { name: "Kişi ekle" }).click();
  await page.getByLabel("101. kişinin e-posta adresi").fill("yeni@ornek.com");
  await next(page);
  await next(page);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(conflict(page, "Bu taslak gönderilmiş.")).toBeVisible();
  expect(skynotify.sendRequests()).toEqual([]);
  expect(draftRequests(skynotify, "POST")).toHaveLength(1);
});

test("people sent to without the draft and got only from the summary leave none; one left behind is said", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { template } = seed(skynotify);
  const id = skynotify.writeDraft({ template_id: template, recipients: PEOPLE, body_variables: { EventName: "GECEKODU" } });
  skynotify.draftTooLarge = "ARTLAB";
  for (const { email } of PEOPLE) skynotify.refuseSingle(email, { status: 503, body: { code: "mail_task.preference_unavailable", message: "x" } });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await field(page).fill("ARTLAB");
  await next(page);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  const summary = page.getByRole("region", { name: "Gönderim sonucu" });
  await expect(summary).toContainText("2 kişiden 0 kişiye gönderim açıldı");
  // Nobody got it: the draft stays.
  expect(draftRequests(skynotify, "DELETE")).toEqual([]);

  for (let time = 0; time < 3; time += 1) skynotify.loseAnswer("DELETE", `/mail_task_drafts/${id}`, { status: 500, body: { code: "server.internal_server_error", message: "x" } });
  await summary.getByRole("button", { name: "Yeniden gönder…" }).click();
  await page.getByRole("dialog", { name: "Kişilere yeniden gönder" }).getByRole("button", { name: /yeniden gönder$/i }).click();
  await expect(summary).toContainText("2 kişinin hepsine gönderim açıldı.");
  await expect(summary).toContainText("Taslağı silinemedi; Taslaklar sayfasından sil.");
  expect(draftRequests(skynotify, "DELETE")).toHaveLength(3);
});

test("a time given with a draft is asked of the draft, and a wrong one stays in the window", async ({ page, skynotify, signIn }) => {
  await page.clock.setFixedTime(new Date(NOW));
  await signIn("sender");
  const { template, list } = seed(skynotify);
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
  skynotify.openSchedules(NOW);
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: list, body_variables: { EventName: "GECEKODU" }, scheduled_at: "2026-12-24T07:30:00Z" });
  await page.goto(`/mail-tasks/create?draft=${id}`);
  await next(page);
  await page.getByRole("button", { name: "Zamanla…", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Gönderimi zamanla" });
  await expect(form.getByRole("button", { name: "Saat: 10:30" })).toBeVisible();
  // The hour before it is asked for, the server's clock has passed it.
  skynotify.openSchedules("2026-12-24T07:29:00Z");
  await form.getByRole("button", { name: "Zamanla", exact: true }).click();
  await expect(form.getByText(/^En erken 24 Ara 2026 10:39 .* seçilebilir\.$/)).toBeVisible();
  skynotify.openSchedules(NOW);
  await form.getByRole("button", { name: "Zamanla", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\//);
  await expect(page.getByText("Gidiş: 24 Ara 2026 10:30 (İstanbul saati)").first()).toBeVisible();
  expect(skynotify.sendRequests()).toEqual([]);
});

test("Taslaklar has the viewer's own, last written first; one is deleted after it is asked, and the phone fits", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  skynotify.addTemplate({ name: "Serbest Gönderim", key: "free.basic", subject: "{{.Subject}}", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>{{safeHTML .BodyHtml}}</p>", plainText: "{{.BodyHtml}}" });
  skynotify.writeDraft({ body_variables: { Subject: "Eski taslak" }, recipients: [{ email: PEOPLE[0].email, full_name: PEOPLE[0].full_name }] });
  skynotify.writeDraft({ template_id: template, mail_list_id: list, body_variables: { EventName: "GECEKODU" } });
  skynotify.writeDraft({ body_variables: { Subject: "Başkasının" } }, undefined, MEMBER.sub);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/mail-tasks/drafts");
  const deletes = page.getByRole("button", { name: /^Sil: / });
  await expect(deletes).toHaveCount(2);
  await expect(deletes.first()).toHaveAccessibleName(`Sil: ${TEMPLATE}`);
  await expect(page.getByText("1 kişi", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Başkasının")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await axe(page);

  const question = page.getByRole("alertdialog", { name: "Taslak silinsin mi?" });
  await deletes.last().click();
  await expect(question).toContainText("Eski taslak");
  await question.getByRole("button", { name: "Vazgeç" }).click();
  expect(skynotify.drafted()).toHaveLength(3);
  await deletes.last().click();
  await question.getByRole("button", { name: "Sil", exact: true }).click();
  await expect(deletes).toHaveCount(1);
  await deletes.click();
  await question.getByRole("button", { name: "Sil", exact: true }).click();
  await expect(page.getByText("Taslak yok.")).toBeVisible();
  expect(skynotify.drafted()).toHaveLength(1);
});

test("a server without drafts keeps none and shows none; the form sends as before", async ({ page, skynotify, signIn, place }) => {
  await signIn("sender");
  const { list } = seed(skynotify, { drafts: false });
  await page.goto(`/mail-tasks/create?mail_list_id=${list}`);
  await pickTemplate(page);
  await field(page).fill("GECEKODU");
  await page.waitForTimeout(2000);
  await expect(page.getByRole("link", { name: "Taslaklar", exact: true })).toHaveCount(0);
  await expect(page.getByText(/Taslak kayd/)).toHaveCount(0);
  expect(draftRequests(skynotify, "PUT")).toEqual([]);
  // The panel asks before what was typed goes, as it did.
  expect(await asksFirst(page)).toBe(place === "panel");
  await next(page);
  await gonder(page).click();
  await confirmation(page).getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/show\//);
  expect(skynotify.sendRequests().map(({ path }) => path)).toEqual(["/mail_tasks"]);

  await page.goto("/mail-tasks/drafts");
  await expect(page.getByText("Taslaklar şu an kullanılamıyor")).toBeVisible();
});

test("a draft that is gone says so", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  seed(skynotify);
  await page.goto("/mail-tasks/create?draft=7d2f4a00-0000-4000-8000-00000000ffff");
  await expect(page.getByText("Taslak bulunamadı")).toBeVisible();
  await page.getByRole("link", { name: "Taslaklara dön" }).click();
  await expect(page.getByText("Taslak yok.")).toBeVisible();
});

test("the drafts read in light and dark", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { template, list } = seed(skynotify);
  const id = skynotify.writeDraft({ template_id: template, mail_list_id: list, body_variables: { EventName: "GECEKODU" } });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/mail-tasks/drafts");
    await expect(page.getByRole("link", { name: TEMPLATE })).toBeVisible();
    await axe(page);
    await page.goto(`/mail-tasks/create?draft=${id}`);
    await expect(kept(page)).toBeVisible();
    await axe(page);
  }
});
