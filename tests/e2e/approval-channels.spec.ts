/**
 * What an approver is told before approving, and what becomes of a request
 * approved for a time of its own: the channels with at most how many people
 * each, when it goes, the edit of the inbox text, the time given or changed,
 * and the cancel. A SkyNotify that says none of it (the mock until
 * `openApprovalChannels`) leaves the page as mail-approvals.spec.ts has it.
 * And a send's own page: its inbox items, and the News record that changed
 * after it was scheduled.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import { OTHER_OPERATOR, type MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER } from "./fixtures/session";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const LIST = "GECEKODU katılımcıları";
const INBOX = { title: "GECEKODU başvuruları açıldı", summary: "Son gün 7 Nisan.", link: "/events/gecekodu" };

const decision = (page: Page) => page.getByRole("region", { name: "Karar" });
const preview = (page: Page) => page.getByRole("region", { name: "Önizleme" });
const history = (page: Page) => page.getByRole("region", { name: "Geçmiş" });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const button = (page: Page, name: string) => decision(page).getByRole("button", { name, exact: true });

type Approval = Parameters<MockSkyNotify["addApproval"]>[0];

/** A request to a club group; `null` leaves SkyNotify without the channels. */
function seed(skynotify: MockSkyNotify, more: Partial<Approval> = {}, channels: { inbox?: boolean } | null = {}) {
  const free = skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "html",
    htmlContent: "<p>{{.Subject}}</p><p>Merhaba {{.FullName}}</p>",
    plainText: "{{.Subject}}",
    operatorRequired: ["Subject"],
  });
  const listId = skynotify.addList({ name: LIST, source: "keycloak", recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }] });
  if (channels) skynotify.openApprovalChannels(channels);
  const id = skynotify.addApproval({ templateId: free.id, listId, variables: { Subject: "GECEKODU başvuruları açıldı" }, submitter: MEMBER, deadlineIn: 5 * DAY, ...more });
  return { id, free, listId };
}
const both = { channels: ["email", "inbox"], inbox: INBOX, counts: { email: 1318, inbox: 1204 } } satisfies Partial<Approval>;
const approved = { state: "approved", decided: { kind: "approved", actor: APPROVER } } satisfies Partial<Approval>;

const open = (page: Page, id: string) => page.goto(`/mail-approvals/show/${id}`);
const lastBody = (skynotify: MockSkyNotify) => {
  const { method, path, body } = skynotify.approvalRequests().at(-1)!;
  return [`${method} ${path.split("/").at(-1)}`, body];
};

async function passesAxe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}
const fits = async (page: Page, width: number) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

test("the approver sees the channels, how many each and when it goes, corrects the inbox title and approves", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, both);
  await open(page, id);

  await expect(decision(page)).toContainText("E-posta: en çok 1.318 kişi");
  await expect(decision(page)).toContainText("Uygulama içi kutu: en çok 1.204 kişi");
  await expect(decision(page)).toContainText("Onaylanınca hemen");
  const inbox = preview(page).getByRole("region", { name: "Uygulama içi kutu" });
  await expect(inbox).toContainText(INBOX.title);
  await expect(inbox).toContainText(INBOX.summary);
  await expect(inbox).toContainText(INBOX.link);

  await button(page, "Düzenle").click();
  await decision(page).getByLabel("Kutu başlığı").fill("  ");
  await button(page, "Düzenlemeyle gönder…").click();
  await expect(decision(page)).toContainText("Kutu başlığını yaz.");
  await decision(page).getByLabel("Kutu başlığı").fill("GECEKODU başvuruları 7 Nisan'da kapanıyor");
  await expect(inbox).toContainText("7 Nisan'da kapanıyor");
  await passesAxe(page);
  await button(page, "Düzenlemeyle gönder…").click();

  const confirm = page.getByRole("dialog");
  await expect(confirm.getByRole("table")).toContainText("Kutu başlığı");
  await expect(confirm.getByRole("table")).toContainText(INBOX.title);
  await expect(confirm.getByRole("table")).toContainText("7 Nisan'da kapanıyor");
  await confirm.getByRole("button", { name: "Düzenlemeyle gönder", exact: true }).click();
  await expect(decision(page)).toContainText("Onaylandı");
  expect(lastBody(skynotify)).toEqual(["POST approve", { inbox: { ...INBOX, title: "GECEKODU başvuruları 7 Nisan'da kapanıyor" } }]);
  await expect(history(page)).toContainText("Kutu başlığı");
});

test("the inbox is taken out of a request, and put on one only where SkyNotify takes it", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, both);
  await open(page, id);
  await button(page, "Düzenle").click();
  await decision(page).getByRole("checkbox", { name: "Uygulama içi kutu" }).click();
  await expect(decision(page).getByLabel("Kutu başlığı")).toHaveCount(0);
  await button(page, "Düzenlemeyle gönder…").click();
  await page.getByRole("dialog").getByRole("button", { name: "Düzenlemeyle gönder", exact: true }).click();
  await expect(decision(page)).toContainText("Onaylandı");
  expect(lastBody(skynotify)).toEqual(["POST approve", { channels: ["email"] }]);

  const { id: closed } = seed(skynotify, {}, { inbox: false });
  await open(page, closed);
  await button(page, "Düzenle").click();
  await expect(decision(page).getByLabel("Konu")).toBeVisible();
  await expect(decision(page).getByRole("checkbox")).toHaveCount(0);
});

test("a request with a time is approved for that time, and its approver changes it or cancels it", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, { ...both, schedule: { in: 3 * DAY } });
  await open(page, id);
  await expect(decision(page)).toContainText("Gidiş");
  await expect(decision(page)).toContainText("İstanbul");

  await button(page, "Onayla…").click();
  const confirm = dialog(page, "Onayla");
  await expect(confirm.getByRole("radio", { name: /İstenen zamanda/ })).toBeChecked();
  await expect(confirm).toContainText("E-posta: en çok 1.318 kişi");
  await expect(confirm).toContainText("o saate kadar iptal edilebilir");
  await passesAxe(page);
  await confirm.getByRole("button", { name: "Onayla", exact: true }).click();

  await expect(decision(page)).toContainText("Onaylandı, gidiş saatini bekliyor");
  await expect(page.getByText("Zamanlandı", { exact: true })).toBeVisible();
  expect(lastBody(skynotify)).toEqual(["POST approve", null]);
  expect(skynotify.approval(id).task_ids).toEqual([]);

  // Another time: only the hour is changed.
  await button(page, "Zamanı değiştir…").click();
  const change = dialog(page, "Gidiş zamanını değiştir");
  await change.getByRole("button", { name: /^Saat/ }).click();
  const picker = page.getByRole("dialog", { name: /^Saat/ });
  await picker.getByRole("listbox", { name: "Saat" }).getByRole("option", { name: "18", exact: true }).click();
  await picker.getByRole("listbox", { name: "Dakika" }).getByRole("option", { name: "30", exact: true }).click();
  await picker.getByRole("button", { name: "Seç", exact: true }).click();
  await change.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByText(/Gidiş zamanı değişti: .*18:30/)).toBeVisible();
  await expect(decision(page)).toContainText("18:30");
  expect(lastBody(skynotify)).toEqual(["PATCH schedule", { scheduled_at: expect.stringMatching(/T18:30:00\+03:00$/) }]);

  await button(page, "Gönderimi iptal et…").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Gönderimi iptal et", exact: true }).click();
  await expect(decision(page)).toContainText("Gönderim iptal edildi");
  await expect(page.getByText("İptal edildi", { exact: true })).toBeVisible();
  expect(lastBody(skynotify)).toEqual(["POST cancel", null]);
});

test("a time that passed is not offered: the approver picks another or sends at once", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, { schedule: { in: -HOUR } });
  await open(page, id);
  await expect(decision(page)).toContainText("İstenen gidiş zamanı geçti");

  await button(page, "Onayla…").click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByRole("radio")).toHaveCount(2);
  const before = skynotify.approvalRequests().length;
  await confirm.getByRole("button", { name: "Onayla", exact: true }).click();
  await expect(confirm.getByRole("alert")).toBeVisible();
  expect(skynotify.approvalRequests()).toHaveLength(before);

  await confirm.getByRole("radio", { name: "Hemen" }).click();
  await confirm.getByRole("button", { name: "Onayla ve gönder", exact: true }).click();
  await expect(decision(page)).toContainText("Onaylandı");
  expect(lastBody(skynotify)).toEqual(["POST approve", { send_now: true }]);
});

test("the submitter cancels their approved request and can submit it again; the cancel that came too late says so", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { id } = seed(skynotify, { ...approved, schedule: { in: DAY } });
  await open(page, id);
  await expect(button(page, "Zamanı değiştir…")).toHaveCount(0);

  skynotify.refuseApproval("cancel", { status: 409, body: { code: "mail_approval.state_conflict", message: "x", params: { state: "approved" } } });
  await button(page, "Gönderimi iptal et…").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Gönderimi iptal et", exact: true }).click();
  await expect(page.getByText(/artık gidiş saatini beklemiyor/)).toBeVisible();

  await button(page, "Gönderimi iptal et…").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Gönderimi iptal et", exact: true }).click();
  await expect(decision(page)).toContainText("Gönderim iptal edildi");
  await button(page, "Düzenleyip yeniden sun").click();
  await expect(page.getByRole("heading", { name: "İsteği yeniden sun" })).toBeVisible();
  await expect(page.getByText("Onaylanan gönderim iptal edildi. Yeniden sunarsan yeniden onaylanması gerekir.")).toBeVisible();
});

test("who reads the sends sees where it stands and changes nothing; another member does not open it", async ({ page, skynotify, signIn }) => {
  await signIn("sender");
  const { id } = seed(skynotify, { ...both, ...approved, schedule: { in: DAY } });
  await open(page, id);
  await expect(decision(page)).toContainText("Onaylandı, gidiş saatini bekliyor");
  await expect(decision(page).getByRole("button")).toHaveCount(0);
  await expect(history(page)).toContainText(APPROVER.name);

  const { id: theirs } = seed(skynotify, { ...both, submitter: APPROVER });
  await signIn("member");
  await open(page, theirs);
  await expect(decision(page)).toHaveCount(0);
});

test("one whose template was published again since says it will not go, and is only cancelled", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id, free } = seed(skynotify, { ...approved, schedule: { in: DAY } });
  skynotify.publishAs(free.id, OTHER_OPERATOR, { subject: "[SKY LAB] {{.Subject}}" });
  await open(page, id);
  await expect(decision(page)).toContainText("Bu gönderim yapılmayacak");
  await expect(decision(page)).toContainText("isteyen yeni sürümle yeniden sunabilir");
  await expect(decision(page)).not.toContainText("gidiş saatini bekliyor");
  await expect(button(page, "Zamanı değiştir…")).toHaveCount(0);
  await expect(button(page, "Gönderimi iptal et…")).toBeVisible();

  await signIn("member");
  await open(page, id);
  await expect(decision(page)).toContainText("Gönderimi iptal et ve yeni sürümle yeniden sun.");
  await passesAxe(page);
});

test("returning an edit says the time is the last day, and an edit of the channels leaves no number of the old ones", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, { ...both, schedule: { in: 2 * DAY } });
  await open(page, id);
  await button(page, "Düzenle").click();
  await decision(page).getByLabel("Kutu başlığı").fill("Son gün 7 Nisan");
  await button(page, "İsteyene geri gönder…").click();
  const back = dialog(page, "İsteyene geri gönder");
  await expect(back).toContainText("Karar için gidiş saatine kadar süresi olur");
  await expect(back).toContainText(`“${LIST}” kulüp grubu (en çok 1 kişi)`);
  await back.getByRole("button", { name: "Vazgeç", exact: true }).click();

  await decision(page).getByRole("checkbox", { name: "E-posta" }).click();
  await button(page, "İsteyene geri gönder…").click();
  await expect(back).toContainText(`“${LIST}” kulüp grubu`);
  await expect(back).not.toContainText("(en çok 1 kişi)");
  await expect(back).toContainText("Uygulama içi kutu: en çok 1.204 kişi");
  await expect(back).not.toContainText("1.318");
});

test("one given up says why, and one refused shows no time to act on", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const { id } = seed(skynotify, { ...approved, schedule: { in: -HOUR, state: "fire_failed", error: "template_republished" } });
  await open(page, id);
  await expect(decision(page)).toContainText("Gönderim başlatılamadı");
  await expect(button(page, "Düzenleyip yeniden sun")).toBeVisible();

  const { id: rejected } = seed(skynotify, { state: "rejected", decided: { kind: "rejected", actor: APPROVER, note: "Tarih yanlış." }, schedule: { in: DAY } });
  await open(page, rejected);
  await expect(decision(page)).toContainText("Tarih yanlış.");
  await expect(decision(page).getByRole("button", { name: /iptal|Zaman/ })).toHaveCount(0);
});

test("a request to the inbox alone shows what its people read, and no mail", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, { channels: ["inbox"], inbox: INBOX });
  await open(page, id);
  await expect(page.getByRole("heading", { name: INBOX.title, level: 1 })).toBeVisible();
  await expect(preview(page)).toContainText(INBOX.summary);
  await expect(preview(page).locator("iframe")).toHaveCount(0);
  await expect(decision(page)).not.toContainText("E-posta:");
});

test("on a 320 px phone the request, its edit and its confirmation fit, and the list says when it goes", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, { ...both, schedule: { in: 3 * DAY } });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/mail-approvals");
  await expect(page.getByText(/^Gidiş /)).toBeVisible();
  await expect(page.getByRole("img", { name: "Kanal: E-posta ve uygulama içi kutu" })).toBeVisible();
  await fits(page, 320);

  await open(page, id);
  await expect(decision(page)).toContainText("en çok 1.204 kişi");
  await fits(page, 320);
  await button(page, "Düzenle").click();
  await expect(decision(page).getByLabel("Kutu özeti")).toBeVisible();
  await fits(page, 320);
  await button(page, "Vazgeç").click();
  await button(page, "Onayla…").click();
  await page.getByRole("dialog").getByRole("radio", { name: "Başka bir zamanda" }).click();
  await fits(page, 320);
  await passesAxe(page);
});

test("a SkyNotify that says neither leaves the request as it was", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = seed(skynotify, both, null);
  await open(page, id);
  await expect(button(page, "Onayla ve gönder…")).toBeVisible();
  await expect(page.getByText(/^(Kanal|Kanallar|Gidiş)$/)).toHaveCount(0);
  await button(page, "Onayla ve gönder…").click();
  await expect(page.getByRole("dialog").getByRole("radio")).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Onayla ve gönder", exact: true }).click();
  await expect(decision(page)).toContainText("Onaylandı ve gönderildi");
  expect(lastBody(skynotify)).toEqual(["POST approve", null]);
});

test.describe("a send's page", () => {
  const NOW = "2026-12-23T08:00:00Z";

  test("counts its inbox items, and says why some got none", async ({ page, skynotify, signIn }) => {
    await signIn("sender");
    const { free, listId } = seed(skynotify);
    const send = skynotify.addSend({ templateId: free.id, listId });
    skynotify.setDelivery(send, { channels: ["email", "inbox"], inbox: INBOX, inbox_counts: { written: 1204, skipped: { no_account: 2, preference: 3 } } });
    await page.goto(`/mail-tasks/show/${send}`);
    const inbox = page.getByRole("region", { name: "Uygulama içi kutu" });
    await expect(inbox).toContainText("1.204 kişiye yazıldı");
    await expect(inbox).toContainText("Yazılmadı: 2 kişi: hesabı yok · 3 kişi: bu bildirimi kapatmış");
    await expect(inbox).toContainText(INBOX.title);
    await passesAxe(page);
  });

  test("warns when its News record changed after it was scheduled, and takes the new version", async ({ page, skynotify, signIn }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await signIn("sender");
    const { free, listId } = seed(skynotify);
    skynotify.openSchedules(NOW);
    const send = skynotify.addScheduled({ templateId: free.id, listId, at: "2026-12-24T08:00:00Z", variables: { Subject: "x" } });
    skynotify.setDelivery(send, { source: { kind: "news", audience_type: "members", ref: "n1", slug: "gecekodu", version: 2, current_version: 3, current_state: "published", changed: true } });
    await page.goto(`/mail-tasks/show/${send}`);
    await expect(page.getByText("Kayıtlı herkes").first()).toBeVisible();
    await expect(page.getByText("Haber zamanlandıktan sonra değişti")).toBeVisible();
    await page.getByRole("button", { name: "Yeni hâlini al" }).click();
    await expect(page.getByText("Haber zamanlandıktan sonra değişti")).toHaveCount(0);
    expect(skynotify.requests.at(-1)!.path).toContain(send);
    const patch = skynotify.requests.findLast((request) => request.method === "PATCH")!;
    expect(patch.body).toMatchObject({ refresh_source: true });
  });

  /** A scheduled News send whose record changed since. */
  function changedNews(skynotify: MockSkyNotify): string {
    const { free, listId } = seed(skynotify);
    skynotify.openSchedules(NOW);
    const send = skynotify.addScheduled({ templateId: free.id, listId, at: "2026-12-24T08:00:00Z", variables: { Subject: "x" } });
    skynotify.setDelivery(send, { source: { kind: "news", ref: "n1", slug: "gecekodu", version: 2, current_version: 3, current_state: "published", changed: true } });
    return send;
  }

  test("says when it cannot tell whether its News record changed", async ({ page, skynotify, signIn }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await signIn("sender");
    const send = changedNews(skynotify);
    skynotify.setDelivery(send, { source: { kind: "news", ref: "n1", slug: "gecekodu", version: 2, current_version: null, current_state: "unavailable", changed: false } });
    await page.goto(`/mail-tasks/show/${send}`);
    await expect(page.getByText("Haberin son hâli şu an okunamıyor.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Yeni hâlini al" })).toHaveCount(0);
  });

  test("offers only its time once its News record was approved", async ({ page, skynotify, signIn }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await signIn("sender");
    const send = changedNews(skynotify);
    skynotify.approveNews(send);
    await page.goto(`/mail-tasks/show/${send}`);
    await expect(page.getByText("Haber onaylandıktan sonra değişti")).toBeVisible();
    await expect(page.getByText("Gönderim onaylanan hâliyle gider. Yeni hâli gitsin istiyorsan gönderimi iptal edip yeniden zamanla.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Yeni hâlini al" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Düzenle", exact: true })).toHaveCount(0);
    await page.getByRole("toolbar", { name: "Gönderim eylemleri" }).getByRole("button", { name: "Saatini değiştir" }).click();
    const edit = page.getByRole("region", { name: "Saatini değiştir" });
    await expect(edit.getByRole("group", { name: "Gidiş zamanı" })).toBeVisible();
    await expect(edit).toContainText("Bu gönderimin metni haberden gelir");
  });

  test("says so when it was approved after its page was read", async ({ page, skynotify, signIn }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await signIn("sender");
    const send = changedNews(skynotify);
    await page.goto(`/mail-tasks/show/${send}`);
    const take = page.getByRole("button", { name: "Yeni hâlini al" });
    await expect(take).toBeVisible();
    skynotify.approveNews(send);
    await take.click();
    await expect(page.getByText("Bu gönderim onaylandı; yalnız saati değişir. Metni değiştirmek için iptal edip yeniden kur.")).toBeVisible();
    await expect(page.getByText("Haber onaylandıktan sonra değişti")).toBeVisible();
    await expect(take).toHaveCount(0);
  });
});
