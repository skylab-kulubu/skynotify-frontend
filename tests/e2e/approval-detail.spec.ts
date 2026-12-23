/**
 * Onay isteği's layout: from lg up the decision, the details and the
 * history on the left and the preview on the right; on a phone one column,
 * the decision, the preview, the details and the history in that order. The
 * header says to whom, who asked and how long is left; the details name the
 * list and the template as links for one who reads them (#248). The
 * decisions themselves are mail-approvals.spec.ts's.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { asksFirst, discardQuestion, expect, preview as frame, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER } from "./fixtures/session";

const decision = (page: Page) => page.getByRole("region", { name: "Karar" });
const preview = (page: Page) => page.getByRole("region", { name: "Önizleme" });
const details = (page: Page) => page.getByRole("region", { name: "Ayrıntılar" });
const history = (page: Page) => page.getByRole("region", { name: "Geçmiş" });
const fact = (page: Page, term: string) => details(page).locator("dt", { hasText: new RegExp(`^${term}$`) }).locator("xpath=following-sibling::dd[1]");

function seed(skynotify: MockSkyNotify) {
  const free = skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "html",
    htmlContent: "<p>{{.Subject}}</p><p>Merhaba {{.FullName}}</p>",
    plainText: "{{.Subject}}",
    operatorRequired: ["Subject"],
  });
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  const id = skynotify.addApproval({ templateId: free.id, listId, variables: { Subject: "GECEKODU başvuruları açıldı" }, submitter: MEMBER, deadlineIn: 5 * 3600_000 });
  return { id, free, listId };
}

async function box(region: ReturnType<typeof decision>) {
  const found = await region.boundingBox();
  if (!found) throw new Error("not on the page");
  return found;
}

test("from lg up the preview stands beside the decision, the details under the decision", async ({ page, skynotify, signIn, linkTo }) => {
  await signIn("yk");
  const { id, free, listId } = seed(skynotify);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/mail-approvals/show/${id}`);

  await expect(page.getByRole("heading", { name: "GECEKODU başvuruları açıldı", level: 1 })).toBeVisible();
  await expect(page.getByText(`Kime: GECEKODU katılımcıları (1 kişi) · İsteyen: ${MEMBER.name} · 4 saat kaldı`)).toBeVisible();
  await expect(decision(page).getByRole("button", { name: "Onayla ve gönder…" })).toBeVisible();
  await expect(preview(page)).toBeVisible();

  const [left, right, below] = [await box(decision(page)), await box(preview(page)), await box(details(page))];
  expect(right.x).toBeGreaterThan(left.x + left.width - 1);
  expect(Math.abs(right.y - left.y)).toBeLessThan(40);
  expect(below.y).toBeGreaterThan(left.y + left.height - 1);
  expect(Math.abs(below.x - left.x)).toBeLessThan(2);

  // YK reads the lists and the templates, and the panel opens their pages for YK: both names are links.
  await expect(fact(page, "Kime").getByRole("link", { name: "GECEKODU katılımcıları" })).toHaveAttribute("href", linkTo(`/mailing-lists/show/${listId}`));
  await expect(fact(page, "Şablon").getByRole("link", { name: "Serbest Gönderim" })).toHaveAttribute("href", linkTo(`/templates/show/${free.id}`));
  await expect(fact(page, "İsteyen")).toContainText(MEMBER.name);
});

test("while the approver edits, the preview beside the fields is the edit", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify);
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(frame(page, "İsteğin önizlemesi")).toContainText("GECEKODU başvuruları açıldı");

  await decision(page).getByRole("button", { name: "Düzenle" }).click();
  await page.getByLabel("Konu").fill("GECEKODU 2026 başvuruları açıldı");
  await expect(preview(page)).toContainText("Düzenlemenin önizlemesi");
  await expect(frame(page, "Düzenlemenin önizlemesi")).toContainText("GECEKODU 2026 başvuruları açıldı");

  // An empty required field leaves the request's own preview, saying why.
  await page.getByLabel("Konu").fill("");
  await expect(preview(page)).toContainText("Alanlar düzelince önizleme düzenlemeyi gösterir.");
  await expect(frame(page, "İsteğin önizlemesi")).toContainText("GECEKODU başvuruları açıldı");
});

test("where the page goes to the sign-in by itself, an edited request is asked for first", async ({ page, skynotify, signIn, place }) => {
  await signIn("approver");
  const { id } = seed(skynotify);
  await page.goto(`/mail-approvals/show/${id}`);
  await decision(page).getByRole("button", { name: "Düzenle" }).click();
  await expect(page.getByLabel("Konu")).toBeVisible();
  expect(await asksFirst(page)).toBe(false);
  await page.getByLabel("Konu").fill("GECEKODU 2026 başvuruları açıldı");
  await expect.poll(() => asksFirst(page)).toBe(place === "panel");
  if (place === "panel") {
    await page.getByRole("link", { name: "Gönderimler", exact: true }).click();
    await discardQuestion(page).getByRole("button", { name: "Vazgeç" }).click();
    await expect(page.getByLabel("Konu")).toHaveValue("GECEKODU 2026 başvuruları açıldı");
  }
  await decision(page).getByRole("button", { name: "Vazgeç" }).click();
  await expect.poll(() => asksFirst(page)).toBe(false);

  // A rejection's reason, too
  await decision(page).getByRole("button", { name: "Reddet…" }).click();
  const reject = page.getByRole("dialog", { name: "Reddet" });
  await expect(reject).toBeVisible();
  expect(await asksFirst(page)).toBe(false);
  await reject.getByRole("textbox").fill("Tarih yanlış.");
  await expect.poll(() => asksFirst(page)).toBe(place === "panel");
  await reject.getByRole("button", { name: "İptal" }).click();
  await expect.poll(() => asksFirst(page)).toBe(false);
});

test("on a phone one column: the decision, the preview, the details, the history", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(preview(page)).toBeVisible();

  const order = [await box(decision(page)), await box(preview(page)), await box(details(page)), await box(history(page))];
  for (let i = 1; i < order.length; i++) expect(order[i].y).toBeGreaterThan(order[i - 1].y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

// Who reads the sends reads the lists too (#188; ticket 01 opens their pages to mails:read): the name is a link.
test("an approver who reads the sends opens the list from the request, without lists:read", async ({ page, skynotify, signIn, linkTo }) => {
  await signIn("approver");
  const { id } = seed(skynotify);
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(fact(page, "Kime")).toContainText("GECEKODU katılımcıları");
  await expect(fact(page, "Kime").getByRole("link", { name: "GECEKODU katılımcıları" })).toHaveAttribute("href", new RegExp(`^${linkTo("/mailing-lists/show/")}`));
  await expect(fact(page, "Şablon").getByRole("link", { name: "Serbest Gönderim" })).toBeVisible();
});

test("the details say which of a group's members the send would leave out, while the request waits", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { id, free, listId } = seed(skynotify);
  const request = { templateId: free.id, listId, variables: { Subject: "GECEKODU" }, submitter: MEMBER, groupSkipped: { disabled: 1, no_email: 0, unverified: 2 } };
  await page.goto(`/mail-approvals/show/${skynotify.addApproval(request)}`);
  await expect(fact(page, "Kişi sayısı")).toContainText("3 üye atlanacak: 1 hesabı kapalı, 2 e-postası doğrulanmamış");

  // Decided, or an answer without the count: the number alone.
  await page.goto(`/mail-approvals/show/${skynotify.addApproval({ ...request, state: "rejected", decided: { kind: "rejected", actor: APPROVER, note: "Tarih yanlış." } })}`);
  await expect(fact(page, "Kişi sayısı")).toHaveText("1");
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(fact(page, "Kişi sayısı")).toHaveText("1");
});

test("a member reads their own pending request and has nothing to decide on it", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { id } = seed(skynotify);
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(fact(page, "Şablon")).toContainText("Serbest Gönderim");
  // A member holds templates:read: the template's page opens for them.
  await expect(fact(page, "Şablon").getByRole("link")).toHaveCount(1);
  await expect(decision(page)).toContainText("Onaycıların kararı bekleniyor");
  await expect(decision(page).getByRole("button")).toHaveCount(0);
});

test("the request's page passes axe", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify);
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(decision(page).getByRole("button", { name: "Onayla ve gönder…" })).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("iframe")
    .analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
});
