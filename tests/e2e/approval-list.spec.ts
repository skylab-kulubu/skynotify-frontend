/**
 * Onaylar and Onaya sunduklarım (hub spec skynotify-frontend-rewrite §8.6,
 * ticket 08), each role's way through the list: the approver's tabs, the
 * Leader's own requests and first send, and S1b (Yusuf 2026-12-06): one who
 * reads the sends (DK, ADMIN, /ROLLER/SKYNOTIFY-MAILS-READ) reads everyone's
 * requests and decides none. The mock answers as skynotify-backend will
 * once hub ticket 23 is live.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER, VIEWER } from "./fixtures/session";

const list = (page: Page, name: string) => page.getByRole("table", { name });
const rowsOf = (page: Page, name: string) => list(page, name).getByRole("row");
const tabs = (page: Page) => page.getByRole("group", { name: "Gösterilen istekler" });
const decision = (page: Page) => page.getByRole("region", { name: "Karar" });

/**
 * A member's pending request, an approver's own one and, unless `own` is
 * false, the operator's returned one (DK, ADMIN, YK and the Leader sign in
 * as the operator; DK submits nothing).
 */
function seed(skynotify: MockSkyNotify, { own: withOwn = true }: { own?: boolean } = {}) {
  const free = skynotify.addTemplate({ name: "Serbest Gönderim", key: "free.basic", subject: "{{.Subject}}", mainMode: "html", htmlContent: "<p>{{.Subject}}</p>", plainText: "x" });
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  const member = skynotify.addApproval({ templateId: free.id, listId, variables: { Subject: "GECEKODU başvuruları açıldı" }, submitter: MEMBER, deadlineIn: 5.5 * 3600_000 });
  skynotify.addApproval({ templateId: free.id, listId, variables: { Subject: "Onaycının duyurusu" }, submitter: APPROVER, submittedAgo: 2 * 3600_000 });
  if (!withOwn) return { member, own: null };
  const own = skynotify.addApproval({
    templateId: free.id,
    listId,
    variables: { Subject: "Operatörün isteği" },
    submitter: VIEWER,
    state: "returned",
    submittedAgo: 3 * 3600_000,
    decided: [{ kind: "returned", actor: APPROVER, note: "Tarihi ekle." }],
  });
  return { member, own };
}

test("DK reads everyone's requests under Tümü, opens one without a single decision, and has none of their own", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const { member } = seed(skynotify, { own: false });

  await page.goto("/mail-approvals");
  await expect(page.getByRole("heading", { name: "Onaylar", level: 1 })).toBeVisible();
  await expect(tabs(page).getByRole("button")).toHaveText(["İsteklerim", "Tümü"]);
  await expect(tabs(page).getByRole("button", { name: "Tümü" })).toHaveAttribute("aria-pressed", "true");
  await expect(rowsOf(page, "Onaylar")).toHaveCount(3);
  await expect(list(page, "Onaylar").getByRole("columnheader")).toHaveText(["Konu", "Kime", "İsteyen", "Kalan", "Durum"]);
  const row = rowsOf(page, "Onaylar").filter({ hasText: "GECEKODU başvuruları açıldı" });
  await expect(row).toContainText(MEMBER.name);
  await expect(row).toContainText("5 saat");
  // DK sends nothing: no way to a new send from here.
  await expect(page.getByRole("button", { name: "Yeni gönderim" })).toHaveCount(0);

  await row.getByRole("link", { name: "GECEKODU başvuruları açıldı" }).click();
  await expect(page).toHaveURL(`/mail-approvals/show/${member}`);
  await expect(decision(page)).toBeVisible();
  await expect(decision(page).getByRole("button")).toHaveCount(0);

  await page.goBack();
  await tabs(page).getByRole("button", { name: "İsteklerim" }).click();
  await expect(page).toHaveURL("/mail-approvals?mine=true");
  await expect(page.getByText("Henüz isteğin yok.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Yeni gönderim" })).toHaveCount(0);
});

test("ADMIN finds their own request under İsteklerim and everyone's under Tümü, deciding none of them", async ({ page, skynotify, signIn }) => {
  await signIn("adminGroup");
  const { member, own } = seed(skynotify);
  if (!own) throw new Error("seeded with the operator's own request");
  // Their own request returned to them waits for them: İsteklerim says how many.
  await page.goto("/mail-approvals");
  await expect(tabs(page).getByRole("button", { name: /^İsteklerim/ })).toContainText("1");

  await page.goto("/mail-approvals?mine=true");
  await expect(tabs(page).getByRole("button", { name: /^İsteklerim/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rowsOf(page, "Onaylar")).toHaveCount(2);
  await expect(list(page, "Onaylar").getByRole("columnheader")).toHaveText(["Konu", "Kime", "Sunuldu", "Kalan", "Durum"]);
  await expect(rowsOf(page, "Onaylar").nth(1)).toContainText("Operatörün isteği");
  await rowsOf(page, "Onaylar").nth(1).getByRole("link", { name: "Operatörün isteği" }).click();
  await expect(page).toHaveURL(`/mail-approvals/show/${own}`);
  // Their own returned request is theirs to answer.
  await expect(decision(page).getByRole("button", { name: /^Kabul et ve gönder/ })).toBeVisible();

  await page.goto(`/mail-approvals/show/${member}`);
  await expect(decision(page)).toBeVisible();
  await expect(decision(page).getByRole("button")).toHaveCount(0);
});

test("YK decides what waits, narrows to their own requests, and finds one by its subject", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { member } = seed(skynotify);

  await page.goto("/mail-approvals");
  await expect(tabs(page).getByRole("button")).toHaveText([/^Kararını bekleyen/, "İsteklerim", "Tümü"]);
  await expect(tabs(page).getByRole("button", { name: /^Kararını bekleyen/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rowsOf(page, "Onaylar")).toHaveCount(3);

  await tabs(page).getByRole("button", { name: "İsteklerim" }).click();
  await expect(page).toHaveURL("/mail-approvals?state=all&mine=true");
  await expect(rowsOf(page, "Onaylar")).toHaveCount(2);
  await expect(rowsOf(page, "Onaylar").nth(1)).toContainText("Operatörün isteği");

  await tabs(page).getByRole("button", { name: "Tümü" }).click();
  // The search reads the template, the list, the form and who asked (the API's q).
  await page.getByRole("searchbox", { name: "İstek ara" }).fill("Ayşe");
  await expect(page).toHaveURL(/q=Ay%C5%9Fe/);
  await expect(rowsOf(page, "Onaylar")).toHaveCount(2);
  await rowsOf(page, "Onaylar").nth(1).getByRole("link", { name: "GECEKODU başvuruları açıldı" }).click();
  await expect(page).toHaveURL(`/mail-approvals/show/${member}`);
  await expect(decision(page).getByRole("button", { name: "Onayla ve gönder…" })).toBeVisible();
});

test("a Leader with no request yet is offered the first send; one they have is theirs alone", async ({ page, skynotify, signIn }) => {
  await signIn("leader");
  await page.goto("/mail-approvals");
  await expect(page.getByRole("heading", { name: "Onaya sunduklarım", level: 1 })).toBeVisible();
  await expect(page.getByText("Henüz isteğin yok.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button", { name: "Yeni gönderim" })).toHaveCount(2);
  await page.getByRole("main").getByRole("button", { name: "Yeni gönderim" }).last().click();
  await expect(page).toHaveURL("/mail-tasks/create");

  seed(skynotify);
  await page.goto("/mail-approvals");
  // The Leader signs in as the operator: only the operator's own request.
  await expect(rowsOf(page, "Onaya sunduklarım")).toHaveCount(2);
  await expect(rowsOf(page, "Onaya sunduklarım").nth(1)).toContainText("Operatörün isteği");
  await expect(rowsOf(page, "Onaya sunduklarım").nth(1)).toContainText("İsteyene döndü");
});

test("Kime names the list as a link for one who reads the lists; the rest of the row opens the request", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const { member } = seed(skynotify, { own: false });
  await page.goto("/mail-approvals");
  const row = rowsOf(page, "Onaylar").filter({ hasText: "GECEKODU başvuruları açıldı" });
  await expect(row.getByRole("link", { name: "GECEKODU katılımcıları" })).toHaveAttribute("href", /^\/mailing-lists\/show\//);
  // The list's name is a link of its own; a press beside it in Kime (on its icon) lands on the row's link.
  const name = await row.getByRole("link", { name: "GECEKODU katılımcıları" }).boundingBox();
  if (!name) throw new Error("no list link");
  await page.mouse.click(name.x - 10, name.y + name.height / 2);
  await expect(page).toHaveURL(`/mail-approvals/show/${member}`);
});

test("the list passes axe", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  seed(skynotify, { own: false });
  await page.goto("/mail-approvals");
  await expect(rowsOf(page, "Onaylar")).toHaveCount(3);
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
});
