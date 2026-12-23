/**
 * "Test postası…" on Gözden geçir: the mail as it would go, sent to a few
 * addresses (skynotify-backend docs/test-postasi.md). What these tests hold
 * is that a test is never the send: the window asks `POST /mail_tasks/test`
 * and no other, whatever comes back, and says which fields are empty.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { VIEWER } from "./fixtures/session";

const TEMPLATE = "Etkinlik hatırlatması";
const PEOPLE = [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }];

function seed(skynotify: MockSkyNotify) {
  const template = skynotify.addTemplate({
    name: TEMPLATE,
    key: "event.reminder",
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: "<p>Merhaba {{.FullName}}, {{.EventName}} yarın. {{.Location}}</p>",
    plainText: "Merhaba {{.FullName}}, {{.EventName}} yarın.",
  }).id;
  return { template, list: skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PEOPLE }) };
}

const step = (page: Page) => page.locator('[aria-current="step"]');
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();
const opener = (page: Page) => page.getByRole("button", { name: "Test postası…", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Test postası" });
const addresses = (page: Page) => dialog(page).getByLabel("Adresler");
const send = (page: Page) => dialog(page).getByRole("button", { name: "Gönder", exact: true }).click();
const outcomes = (page: Page) => dialog(page).getByRole("list", { name: "Test sonucu" }).getByRole("listitem");
const paths = (skynotify: MockSkyNotify) => skynotify.sendRequests().map((request) => request.path);

/** The form on its last step, to the list; `values` by the field's label. */
async function toReview(page: Page, list: string, values: Record<string, string>) {
  await page.goto(`/mail-tasks/create?mail_list_id=${list}`);
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: new RegExp(TEMPLATE) }).check();
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value);
  await next(page);
  await expect(step(page)).toHaveText(/Gözden geçir/);
}

test("a test goes to the addresses written, says the empty field and what became of each address", async ({ page, skynotify, signIn, place }) => {
  await signIn("yk");
  const { template, list } = seed(skynotify);
  skynotify.openTestMails({ left: 20, skips: { "eski@ornek.com": "suppressed" } });
  await toReview(page, list, { "Etkinlik adı": "GECEKODU" });

  await opener(page).click();
  await expect(dialog(page)).toContainText(TEMPLATE);
  await expect(dialog(page)).toContainText("Boş kalan alanlar: Konum");
  // The sender's own address to start with; the panel does not tell it.
  await expect(addresses(page)).toHaveValue(place === "panel" ? "" : VIEWER.email);
  await addresses(page).fill(`${VIEWER.email}\neski@ornek.com`);
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const checked = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(checked.violations, JSON.stringify(checked.violations, null, 2)).toEqual([]);
  await send(page);

  await expect(outcomes(page)).toHaveText([`${VIEWER.email}: sıraya alındı`, "eski@ornek.com: gönderilmedi, engellenen adres"]);
  await expect(dialog(page)).toContainText("Bu saat 19 test hakkın kaldı.");
  expect(skynotify.sendRequests().map(({ path, body }) => ({ path, body }))).toEqual([
    {
      path: "/mail_tasks/test",
      body: { template_id: template, body_variables: { EventName: "GECEKODU", Location: "" }, recipients: [VIEWER.email, "eski@ornek.com"] },
    },
  ]);

  // The form is as it was, and the addresses are kept.
  await dialog(page).getByRole("button", { name: "Kapat", exact: true }).last().click();
  await expect(step(page)).toHaveText(/Gözden geçir/);
  await opener(page).click();
  await expect(addresses(page)).toHaveValue(`${VIEWER.email}\neski@ornek.com`);
});

test("a wrong address, none, or a sixth asks nothing of the server", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { list } = seed(skynotify);
  skynotify.openTestMails();
  await toReview(page, list, { "Etkinlik adı": "GECEKODU" });
  await opener(page).click();

  await addresses(page).fill("");
  await send(page);
  await expect(dialog(page)).toContainText("En az bir adres yaz.");
  await addresses(page).fill("elif");
  await send(page);
  await expect(dialog(page)).toContainText("Geçerli bir adres değil: elif");
  await addresses(page).fill(Array.from({ length: 6 }, (_, n) => `kisi${n}@ornek.com`).join("\n"));
  await send(page);
  await expect(dialog(page)).toContainText("En çok 5 adres yazılır.");
  expect(paths(skynotify)).toEqual([]);
});

test("a server that sends no tests, a limit reached and a server error never send the mail itself", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { list } = seed(skynotify);
  await toReview(page, list, { "Etkinlik adı": "GECEKODU" });
  await opener(page).click();
  await addresses(page).fill("elif@ornek.com");

  await send(page);
  await expect(dialog(page)).toContainText("Test postası şu an kullanılamıyor.");
  skynotify.openTestMails({ left: 0 });
  await send(page);
  await expect(dialog(page)).toContainText("Saatte en çok 20 test postası gönderilir.");
  skynotify.refuseTestMail({ status: 500, body: { code: "server.internal_server_error", message: "x" } });
  await send(page);
  await expect(dialog(page)).toContainText("Test gitmiş olabilir.");
  expect(new Set(paths(skynotify))).toEqual(new Set(["/mail_tasks/test"]));
});

test("whose send goes for approval and may not send to people has no test", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { list } = seed(skynotify);
  skynotify.openTestMails();
  await toReview(page, list, { "Etkinlik adı": "GECEKODU" });
  await expect(page.getByRole("button", { name: /^Onaya sun/ })).toBeVisible();
  await expect(opener(page)).toHaveCount(0);
});
