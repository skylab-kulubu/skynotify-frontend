/**
 * A decision is about the request its approver read, and the submitter may
 * take a waiting request back. A SkyNotify that gives no `revision` (the mock
 * until `openApprovalRevisions`) leaves the page as mail-approvals.spec.ts and
 * approval-channels.spec.ts have it.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER } from "./fixtures/session";

const DAY = 24 * 3600_000;
const OTHER_APPROVER = { sub: "7a1c4e90-2f6b-4d38-9c05-e81b3a6d2f47", name: "Mehmet Kaya", email: "mehmet@ornek.com" };

const decision = (page: Page) => page.getByRole("region", { name: "Karar" });
const button = (page: Page, name: string) => decision(page).getByRole("button", { name, exact: true });
const confirm = (page: Page) => page.getByRole("dialog");

type Approval = Parameters<MockSkyNotify["addApproval"]>[0];

function seed(skynotify: MockSkyNotify, more: Partial<Approval> = {}, { revisions = true } = {}) {
  const free = skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "html",
    htmlContent: "<p>{{.Subject}}</p><p>Merhaba {{.FullName}}</p>",
    plainText: "{{.Subject}}",
    operatorRequired: ["Subject"],
  });
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", source: "keycloak", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  skynotify.openApprovalChannels();
  if (revisions) skynotify.openApprovalRevisions();
  return skynotify.addApproval({ templateId: free.id, listId, variables: { Subject: "GECEKODU başvuruları açıldı" }, submitter: MEMBER, deadlineIn: 5 * DAY, ...more });
}
const open = (page: Page, id: string) => page.goto(`/mail-approvals/show/${id}`);
const asked = (skynotify: MockSkyNotify) => skynotify.approvalRequests().map(({ path, body }) => [path.split("/").at(-1), body]);
const NEXT = { body_variables: { Subject: "GECEKODU ertelendi" }, schedule: null };

test("the time asked for is the one the approver saw: a request changed since is not approved, and is asked again", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const id = seed(skynotify, { schedule: { in: 3 * DAY } });
  await open(page, id);
  await button(page, "Onayla…").click();
  await expect(confirm(page).getByRole("radio", { name: /İstenen zamanda/ })).toBeChecked();

  // Meanwhile another approver rejects it, and its submitter submits other words, to go at once.
  skynotify.rejectAndResubmit(id, OTHER_APPROVER, NEXT);
  await confirm(page).getByRole("button", { name: "Onayla", exact: true }).click();

  await expect(page.getByText(/İstek sen açtıktan sonra değişti; kararın uygulanmadı/)).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "GECEKODU ertelendi", level: 1 })).toBeVisible();
  await expect(decision(page)).toContainText("Onaylanınca hemen");
  expect(skynotify.approval(id)).toMatchObject({ state: "pending", task_ids: [] });
  expect(asked(skynotify)).toEqual([["approve", { revision: 1 }]]);

  // The decision is made again, on what is there now.
  await button(page, "Onayla ve gönder…").click();
  await confirm(page).getByRole("button", { name: "Onayla ve gönder", exact: true }).click();
  await expect(decision(page)).toContainText("Onaylandı ve gönderildi");
  expect(asked(skynotify)).toEqual([["approve", { revision: 1 }], ["approve", { revision: 3 }]]);
});

test("an edit or a rejection of a request that changed since does nothing", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const id = seed(skynotify);
  await open(page, id);
  await button(page, "Düzenle").click();
  await decision(page).getByLabel("Konu").fill("GECEKODU başvuruları uzadı");
  await button(page, "İsteyene geri gönder…").click();
  skynotify.rejectAndResubmit(id, OTHER_APPROVER, NEXT);
  await confirm(page).getByRole("button", { name: "İsteyene geri gönder", exact: true }).click();
  await expect(decision(page)).toContainText("Düzenlemen isteğin eski hâli içindi; uygulanmadı.");
  await expect(decision(page).getByLabel("Konu")).toHaveCount(0);

  // Edited again, it starts from what is there now.
  await button(page, "Düzenle").click();
  await expect(decision(page).getByLabel("Konu")).toHaveValue("GECEKODU ertelendi");
  await expect(decision(page)).not.toContainText("eski hâli");
  await button(page, "Vazgeç").click();

  await button(page, "Reddet…").click();
  await confirm(page).getByRole("textbox").fill("Tarih yanlış.");
  skynotify.rejectAndResubmit(id, OTHER_APPROVER, {});
  await confirm(page).getByRole("button", { name: "Reddet", exact: true }).click();
  await expect(page.getByText(/kararın uygulanmadı/)).toBeVisible();
  expect(skynotify.approval(id).state).toBe("pending");
  expect(asked(skynotify).at(-1)).toEqual(["reject", { reason: "Tarih yanlış.", revision: 3 }]);
});

test("the submitter accepts the edit they read, not one returned since", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const edited = "GECEKODU 2026 başvuruları açıldı";
  const id = seed(skynotify, {
    state: "returned",
    variables: { Subject: edited },
    decided: [
      { kind: "edited", actor: APPROVER, changes: [{ field: "variable", name: "Subject", before: "GECEKODU başvuruları açıldı", after: edited }] },
      { kind: "returned", actor: APPROVER },
    ],
  });
  await open(page, id);
  await button(page, "Kabul et ve gönder…").click();

  // Meanwhile their other tab went on with it, and an approver returned it with another edit.
  skynotify.rejectAndResubmit(id, APPROVER, NEXT);
  await confirm(page).getByRole("button", { name: "Kabul et ve gönder", exact: true }).click();
  await expect(page.getByText(/kararın uygulanmadı/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "GECEKODU ertelendi", level: 1 })).toBeVisible();
  expect(skynotify.approval(id)).toMatchObject({ state: "returned", task_ids: [] });

  await button(page, "Kabul etme…").click();
  await confirm(page).getByRole("button", { name: "Düzenlemeyi kabul etme", exact: true }).click();
  await expect(page.getByText("Düzenleme kabul edilmedi", { exact: true })).toBeVisible();
  expect(asked(skynotify)).toEqual([["accept", { revision: 3 }], ["decline", { revision: 5 }]]);
});

test("the submitter takes a waiting request back, and submits it again", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const id = seed(skynotify);
  await open(page, id);
  await button(page, "İsteği geri çek…").click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText("Onaycılar artık karar veremez");
  await passesAxe(page);
  await question.getByRole("button", { name: "Vazgeç", exact: true }).click();
  expect(asked(skynotify)).toEqual([]);

  await button(page, "İsteği geri çek…").click();
  await question.getByRole("button", { name: "Geri çek", exact: true }).click();
  await expect(decision(page)).toContainText("İsteğini geri çektin");
  await expect(page.getByText("Geri çekildi", { exact: true })).toBeVisible();
  await expect(page.getByText("Süresi doldu")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Geçmiş" })).toContainText("isteği geri çekti");
  expect(asked(skynotify)).toEqual([["withdraw", null]]);

  await button(page, "Düzenleyip yeniden sun").click();
  await expect(page.getByRole("heading", { name: "İsteği yeniden sun" })).toBeVisible();
  await expect(page.getByText(/Geri çektiğin istek/)).toBeVisible();

  // An approver reads that it was taken back, and decides nothing.
  await signIn("approver");
  await open(page, id);
  await expect(decision(page)).toContainText("İsteyen isteği geri çekti");
  await expect(decision(page).getByRole("button")).toHaveCount(0);
});

test("a request decided before it could be taken back says where it stands", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const id = seed(skynotify);
  await open(page, id);
  await button(page, "İsteği geri çek…").click();
  skynotify.approval(id).state = "rejected";
  await page.getByRole("alertdialog").getByRole("button", { name: "Geri çek", exact: true }).click();
  await expect(page.getByText(/artık “Reddedildi” durumunda/)).toBeVisible();
  await expect(button(page, "Düzenleyip yeniden sun")).toBeVisible();
});

test("only the submitter takes it back: an approver their own, on a 320 px phone too", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const theirs = seed(skynotify);
  await open(page, theirs);
  await expect(button(page, "Reddet…")).toBeVisible();
  await expect(button(page, "İsteği geri çek…")).toHaveCount(0);

  const own = seed(skynotify, { submitter: APPROVER });
  await page.setViewportSize({ width: 320, height: 720 });
  await open(page, own);
  await expect(button(page, "İsteği geri çek…")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await passesAxe(page);
});

test("a SkyNotify that gives no revision is sent none, and offers no taking back", async ({ page, skynotify, signIn }) => {
  const id = seed(skynotify, { schedule: { in: DAY } }, { revisions: false });
  await signIn("member");
  await open(page, id);
  await expect(decision(page)).toContainText("Onaycıların kararı bekleniyor");
  await expect(decision(page).getByRole("button")).toHaveCount(0);

  await signIn("approver");
  await open(page, id);
  await button(page, "Onayla…").click();
  await confirm(page).getByRole("button", { name: "Onayla", exact: true }).click();
  await expect(decision(page)).toContainText("Onaylandı, gidiş saatini bekliyor");
  expect(asked(skynotify)).toEqual([["approve", null]]);
});

async function passesAxe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}
