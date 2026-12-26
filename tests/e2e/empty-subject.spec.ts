/**
 * "Konu boş.": a mail whose subject comes out empty goes without one, so every
 * preview and the window that confirms it say so. It holds nothing: the send
 * goes. The send form fills the subject itself; a request's preview and a News
 * record's are the server's, with its `subject_empty`.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { MEMBER } from "./fixtures/session";

const EMPTY = "Konu boş.";
const TEMPLATE = "Etkinlik hatırlatması";
const COUNTS = {
  members: 118,
  followers: 4,
  total: 122,
  already_received: 2,
  skipped: { not_member: 0, not_visible: 1, disabled: 0, no_email: 0, unverified: 0, opted_out: 3, duplicate_email: 0, no_unsubscribe_url: 0 },
};

function seed(skynotify: MockSkyNotify) {
  const template = skynotify.addTemplate({
    name: TEMPLATE,
    subject: "{{.EventName}}",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: "<p>Merhaba {{.FullName}}</p>",
    plainText: "Merhaba {{.FullName}}",
  }).id;
  return { template, list: skynotify.addList({ name: "GECEKODU katılımcıları", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] }) };
}

async function pickTemplate(page: Page, list: string) {
  await page.goto(`/mail-tasks/create?mail_list_id=${list}`);
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: new RegExp(TEMPLATE) }).check();
}

const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();

test("the send form says it in the preview and in the last window, and the send goes", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { template, list } = seed(skynotify);
  await pickTemplate(page, list);
  const preview = page.getByRole("region", { name: "Önizleme" }).first();
  await expect(preview).toContainText(EMPTY);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await expect(preview).not.toContainText(EMPTY);
  await page.getByLabel("Etkinlik adı").fill("");
  await next(page);

  await page.getByRole("button", { name: "Gönder…", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Şimdi gönder (onaysız)" });
  await expect(confirm).toContainText(EMPTY);
  await confirm.getByRole("button", { name: "Gönder", exact: true }).click();
  await expect.poll(() => skynotify.sendRequests().map(({ path, body }) => [path, (body as { template_id: string }).template_id])).toEqual([["/mail_tasks", template]]);
});

test("a subject that is there is said to be empty nowhere", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { list } = seed(skynotify);
  await pickTemplate(page, list);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await page.getByRole("button", { name: "Gönder…", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Şimdi gönder (onaysız)" })).toBeVisible();
  await expect(page.getByText(EMPTY)).toHaveCount(0);
});

test("a request says it in its preview and in the approver's window", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { template, list } = seed(skynotify);
  const id = skynotify.addApproval({ templateId: template, listId: list, variables: { EventName: "" }, submitter: MEMBER });
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(page.getByRole("region", { name: "Önizleme" })).toContainText(EMPTY);

  await page.getByRole("button", { name: "Onayla ve gönder…" }).click();
  await expect(page.getByRole("dialog", { name: "Onayla ve gönder" })).toContainText(EMPTY);
  await page.getByRole("dialog").getByRole("button", { name: "Vazgeç" }).click();
  // Nothing goes on a rejection.
  await page.getByRole("button", { name: "Reddet…" }).click();
  await expect(page.getByRole("dialog", { name: "Reddet" })).not.toContainText(EMPTY);
});

test("a News record's preview says it when the server does", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("yk");
  await page.route((url) => url.href.startsWith(`${E2E_API_URL}/news_sends`), async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/news_sends/, "");
    if (path === "/availability") return route.fulfill({ json: { available: true, read_more: "home" } });
    if (path === "/preview") return route.fulfill({ json: { subject: "", subject_empty: true, plain_text: "x", html: "<p>x</p>" } });
    return route.fulfill({ json: { counts: COUNTS, already_sent_task_id: null, source: { ref: "inscribed:news:1", slug: "bahar", version: 3, kind: "haber" } } });
  });
  await page.goto("/mail-tasks/create?source=news&slug=bahar");
  await expect(page.getByRole("region", { name: "Haber postasının önizlemesi" })).toContainText(EMPTY);
});
