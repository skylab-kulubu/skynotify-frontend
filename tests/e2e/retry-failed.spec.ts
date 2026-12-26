/**
 * "Başarısızları yeniden dene" among a send's header actions against a send
 * answered as skynotify-backend motor 04/05 answer it
 * (fixtures/retry-send.ts): the button and its N to who may retry, the
 * dialog's count and what stays, the mails that may have gone out only to who
 * oversees every send, the outcome in the page's notice with Teslim, the rows
 * and the history read again, a refusal said in the dialog, a paused send,
 * and on a phone the action under "⋯". Every person here is made up.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { RETRY_SEND_ID, RetrySend } from "./fixtures/retry-send";

const button = (page: Page) => page.getByRole("button", { name: /^Başarısızları yeniden dene/ });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Başarısızlar yeniden denensin mi?" });
const rows = (page: Page) => page.getByRole("table", { name: "Alıcılar" }).getByRole("row");

async function open(page: Page) {
  const fixture = new RetrySend();
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}`);
  await expect(page.getByRole("heading", { name: "Aralık bülteni" })).toBeVisible();
  return fixture;
}

test("who oversees every send retries the failures, the mails that may have gone out too when asked", async ({ page, skynotify, signIn, linkTo }) => {
  void skynotify;
  await signIn("approver");
  const fixture = await open(page);

  const figures = page.getByRole("region", { name: "Teslim" });
  await expect(figures).toContainText("1 engellenen adres · 1 gitmiş olabilir");
  await expect(rows(page).filter({ hasText: "Deneme Sekiz" })).toContainText("Kalıcı ret");
  await expect(rows(page).filter({ hasText: "Deneme On" })).toContainText("Gitmiş olabilir");
  await expect(rows(page).filter({ hasText: "Deneme Altı" })).toContainText("Yeniden denendi (1)");

  await expect(button(page)).toHaveText("Başarısızları yeniden dene (2)");
  await button(page).click();
  await expect(dialog(page)).toContainText("2 alıcıya yeniden denenecek.");
  await expect(dialog(page)).toContainText("Denenmeyecek: 1 kalıcı ret · 1 engellenen adres · 1 gitmiş olabilir · 1 deneme hakkı bitti");
  const uncertain = dialog(page).getByRole("checkbox", { name: /Gitmiş olabilecek 1 alıcıyı da dene/ });
  await expect(uncertain).not.toBeChecked();
  await uncertain.click();
  await expect(dialog(page)).toContainText("3 alıcıya yeniden denenecek.");
  await expect(dialog(page)).toContainText("Denenmeyecek: 1 kalıcı ret · 1 engellenen adres · 1 deneme hakkı bitti");

  await dialog(page).getByRole("button", { name: "Yeniden dene" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(fixture.retries).toEqual([{ include_uncertain: true }]);
  await expect(page.getByText("3 alıcı yeniden sıraya alındı. Denenmeyen: 1 kalıcı ret · 1 engellenen adres · 1 deneme hakkı bitti.")).toBeVisible();

  // Teslim, the rows and the button are read again: nothing is left to retry.
  await expect(figures).toContainText(/Ulaşmadı\s*2/);
  await expect(figures).toContainText(/Gönderilmedi\s*1/);
  await expect(figures).not.toContainText("gitmiş olabilir");
  await expect(button(page)).toHaveCount(0);
  await expect(rows(page).filter({ hasText: "Deneme Altı" })).toContainText("Sırada");
  await expect(rows(page).filter({ hasText: "Deneme Altı" })).toContainText("Yeniden denendi (2)");
  // The row's earlier error is on the person's mail (Posta takibi), where the row leads.
  await expect(rows(page).filter({ hasText: "Deneme Altı" }).getByRole("link", { name: "Deneme Altı" })).toHaveAttribute(
    "href",
    linkTo(`/mail-tasks/show/${RETRY_SEND_ID}/recipients/${RETRY_SEND_ID}-5`),
  );

  const last = page.getByRole("region", { name: "Geçmiş" }).getByRole("listitem").last();
  await expect(last).toContainText("Zeynep Arslan gitmiş olabilecekler dahil başarısızları yeniden denedi");
  await expect(last).toContainText("3 alıcı yeniden sıraya alındı");
});

test("the dialog closing after Vazgeç sends nothing when its other button is pressed", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("approver");
  const fixture = await open(page);
  await button(page).click();
  const retry = dialog(page).getByRole("button", { name: "Yeniden dene" });
  const at = (await retry.boundingBox())!;

  // Twenty times slower, so that the second press lands while the dialog closes
  const motion = await page.context().newCDPSession(page);
  await motion.send("Animation.enable");
  await motion.send("Animation.setPlaybackRate", { playbackRate: 0.05 });
  await dialog(page).getByRole("button", { name: "Vazgeç" }).click();
  await expect(dialog(page)).toHaveAttribute("data-ending-style");
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(dialog(page)).toBeVisible();

  await motion.send("Animation.setPlaybackRate", { playbackRate: 1 });
  await expect(dialog(page)).toHaveCount(0);
  expect(fixture.retries).toEqual([]);
});

test("the sender retries their own send's temporary failures; the mails that may have gone out are not offered", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("sender");
  const fixture = await open(page);

  await button(page).click();
  await expect(dialog(page)).toContainText("2 alıcıya yeniden denenecek.");
  await expect(dialog(page).getByRole("checkbox")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Yeniden dene" }).click();
  await expect(page.getByText("2 alıcı yeniden sıraya alındı. Denenmeyen: 1 kalıcı ret · 1 engellenen adres · 1 gitmiş olabilir · 1 deneme hakkı bitti.")).toBeVisible();
  expect(fixture.retries).toEqual([{ include_uncertain: false }]);
});

test("one who only reads the sends sees why each failed, and no button", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("watcher");
  await open(page);
  await expect(rows(page).filter({ hasText: "Deneme Beş" })).toContainText("Geçici hata");
  await expect(button(page)).toHaveCount(0);
});

test("a refusal is said in the dialog, which stays open with its question, and the button goes once it is closed", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("approver");
  const fixture = await open(page);

  await button(page).click();
  // Past its window while the dialog was open: the send read again has nothing to retry.
  fixture.windowPassed = true;
  await dialog(page).getByRole("button", { name: "Yeniden dene" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("Gönderimin üzerinden 7 günden çok geçti; yeniden denenemez.");
  await expect(dialog(page)).toContainText("2 alıcıya yeniden denenecek.");
  await expect(dialog(page).getByRole("button", { name: "Yeniden dene" })).toBeDisabled();
  expect(fixture.retries).toHaveLength(1);

  await dialog(page).getByRole("button", { name: "Vazgeç" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);
});

test("with only the mails that may have gone out left, who oversees every send retries them, the box their one choice", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("approver");
  const fixture = new RetrySend();
  fixture.onlyUncertain();
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}`);

  const only = page.getByRole("button", { name: "Gitmiş olabilecekleri yeniden dene (1)" });
  await expect(only).toBeVisible();
  await only.click();
  await expect(dialog(page)).toContainText("1 alıcıya yeniden denenecek.");
  const box = dialog(page).getByRole("checkbox", { name: /Gitmiş olabilecek 1 alıcıyı dene/ });
  await expect(box).toBeChecked();
  await expect(box).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Yeniden dene" }).click();
  await expect(page.getByText("1 alıcı yeniden sıraya alındı.", { exact: false })).toBeVisible();
  expect(fixture.retries).toEqual([{ include_uncertain: true }]);
});

test("with only the mails that may have gone out left, the sender has no button; nor anyone, from a backend that does not say how many would go back", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("sender");
  const fixture = new RetrySend();
  fixture.onlyUncertain();
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}`);
  await expect(page.getByRole("heading", { name: "Aralık bülteni" })).toBeVisible();
  await expect(rows(page).filter({ hasText: "Deneme On" })).toContainText("Gitmiş olabilir");
  await expect(page.getByRole("button", { name: /yeniden dene/ })).toHaveCount(0);

  await signIn("approver");
  fixture.saysRetryableUncertain = false;
  await page.reload();
  await expect(rows(page).filter({ hasText: "Deneme On" })).toContainText("Gitmiş olabilir");
  await expect(page.getByRole("button", { name: /yeniden dene/ })).toHaveCount(0);
});

test("on a paused send the rows wait until it is resumed, and the page says so", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("approver");
  const fixture = new RetrySend();
  fixture.paused = true;
  await fixture.attach(page);
  await page.goto(`/mail-tasks/show/${RETRY_SEND_ID}`);

  await button(page).click();
  await expect(dialog(page)).toContainText("Gönderim duraklatılmış; sürdürünce gider.");
  await dialog(page).getByRole("button", { name: "Yeniden dene" }).click();
  await expect(page.getByText("2 alıcı yeniden sıraya alındı.", { exact: false })).toContainText("Gönderim duraklatılmış; sürdürünce gider.");
});

test("on a 320 px phone the actions go under ⋯, the page does not scroll sideways and the reasons sit under the names", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await page.setViewportSize({ width: 320, height: 720 });
  await signIn("approver");
  await open(page);
  const more = page.getByRole("toolbar", { name: "Gönderim eylemleri" }).getByRole("button", { name: "Diğer eylemler" });
  await expect(more).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // The Neden column waits for a wider screen; the reason sits under the name.
  await expect(rows(page).filter({ hasText: "Deneme Sekiz" }).getByText("Kalıcı ret").filter({ visible: true })).toBeVisible();
  await more.click();
  await page.getByRole("menuitem", { name: "Başarısızları yeniden dene (2)" }).click();
  await expect(dialog(page).getByRole("checkbox")).toBeInViewport();
});
