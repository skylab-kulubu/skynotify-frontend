/**
 * Özet: four small figures against what they compare with, Dikkat isteyenler
 * (requests for the approver's decision, requests returned to the viewer, sends
 * with a problem, sends still going; three of each at most), the sender engine
 * where SkyNotify tells its state, and the last sends.
 * Each role's way through it: YK, ADMIN (no decisions), DK (reads only), the
 * Leader (sent on to their requests) and one with nothing to read (the lock).
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER, VIEWER } from "./fixtures/session";

const figures = (page: Page) => page.getByRole("region", { name: "Sayılar" });
const attention = (page: Page) => page.getByRole("region", { name: "Dikkat isteyenler" });
/** Dikkat isteyenler's rows, each a link named by what it is ("Sorunlu: Etkinlik hatırlatması"). */
const waiting = (page: Page) => attention(page).locator("[data-attention-row]");
const engine = (page: Page) => page.getByRole("region", { name: "Gönderim motoru" });
/** A bar of the sender engine: "Toplu", "Son dakika". */
const bar = (page: Page, label: string) => engine(page).getByRole("listitem").filter({ hasText: new RegExp(`^${label}`) });
const recent = (page: Page) => page.getByRole("table", { name: "Son gönderimler" });
const figure = (page: Page, label: string) => figures(page).locator("dl", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) });

const PEOPLE = [
  { full_name: "Ali Can", email: "ali@ornek.com" },
  { full_name: "Zeynep Kaya", email: "zeynep@ornek.com" },
];

/** A send of each kind: one that went, one with a recipient who failed, one still queued; a request waiting for a decision and one returned to the viewer. */
function seed(skynotify: MockSkyNotify) {
  const bulletin = skynotify.addTemplate({ name: "Kasım bülteni", subject: "Bülten", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const reminder = skynotify.addTemplate({ name: "Etkinlik hatırlatması", subject: "Yarın", mainMode: "html", htmlContent: "<p>Yarın</p>", plainText: "Yarın" });
  const invite = skynotify.addTemplate({ name: "Atölye daveti", subject: "Atölye", mainMode: "html", htmlContent: "<p>Atölye</p>", plainText: "Atölye" });
  const list = skynotify.addList({ name: "GECEKODU üyeleri", recipients: PEOPLE });
  const sent = skynotify.addSend({ templateId: bulletin.id, listId: list });
  const failed = skynotify.addSend({ templateId: reminder.id, recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }], status: "failed" });
  const sending = skynotify.addSend({ templateId: invite.id, listId: list, status: "pending" });
  const pending = skynotify.addApproval({ templateId: bulletin.id, listId: list, variables: {}, submitter: MEMBER, deadlineIn: 5 * 3600_000 });
  const returned = skynotify.addApproval({
    templateId: invite.id,
    recipients: PEOPLE,
    variables: {},
    submitter: VIEWER,
    state: "returned",
    decided: [{ kind: "returned", actor: APPROVER, note: "Tarihi ekle." }],
  });
  return { sent, failed, sending, pending, returned };
}

test("YK sees the four figures, what waits for them and the last sends, each a press from its page", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const ids = seed(skynotify);

  const asked = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith("/mail_tasks/summary"));
  await page.goto("/");
  const summary = new URL((await asked).url()).searchParams;
  expect(summary.get("days")).toBe("30");
  expect(summary.get("recent")).toBe("8");
  expect(summary.get("kind")).toBe("bulk,single");

  await expect(page.getByRole("heading", { name: "Özet", level: 1 })).toBeVisible();
  await expect(figure(page, "Bugün gönderilen")).toContainText("dün");
  await expect(figure(page, "Son 7 gün")).toContainText("önceki 7 gün");
  // The queued send's two recipients wait.
  await expect(figure(page, "Sırada")).toContainText("2");
  await expect(figure(page, "Sorunlu gönderim")).toContainText("1");
  await expect(figure(page, "Sorunlu gönderim")).toContainText("son 30 gün");

  const rows = waiting(page);
  await expect(rows).toHaveCount(4);
  await expect(attention(page).getByRole("link")).toHaveText([
    "Kararını bekliyor: Kasım bülteni",
    "Sana geri gönderildi: Atölye daveti",
    "Sorunlu: Etkinlik hatırlatması",
    "Sürüyor: Atölye daveti",
  ]);
  await expect(rows.nth(0)).toContainText("Kararını bekliyor");
  await expect(rows.nth(0)).toContainText("Kasım bülteni");
  await expect(rows.nth(0)).toContainText("saat kaldı");
  await expect(rows.nth(1)).toContainText("Sana geri gönderildi");
  await expect(rows.nth(1)).toContainText("Atölye daveti");
  await expect(rows.nth(2)).toContainText("Sorunlu");
  await expect(rows.nth(2)).toContainText("1 ulaşmadı");
  await expect(rows.nth(3)).toContainText("Sürüyor");

  // The last sends, in the send list's own table; a row opens its send.
  await expect(recent(page).getByRole("row")).toHaveCount(4);
  await expect(recent(page).getByRole("columnheader")).toHaveText(["Gönderim", "Kime", "Durum", "Teslim", "Tarih"]);
  await recent(page).getByRole("link", { name: "Kasım bülteni" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${ids.sent}`);

  await page.goBack();
  await attention(page).getByRole("link", { name: "Kararını bekliyor: Kasım bülteni" }).click();
  await expect(page).toHaveURL(`/mail-approvals/show/${ids.pending}`);

  await page.goBack();
  await attention(page).getByRole("link", { name: "Sorunlu: Etkinlik hatırlatması" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${ids.failed}`);

  // The failed figure leads to Sorunlu over the summary's days.
  await page.goBack();
  await figure(page, "Sorunlu gönderim").getByRole("link", { name: "Sorunlu gönderim: 1" }).click();
  await expect(page).toHaveURL(/\/mail-tasks\?status=failed&from=\d{4}-\d{2}-\d{2}$/);

  await page.goBack();
  await page.getByRole("link", { name: "Tümü", exact: true }).click();
  await expect(page).toHaveURL("/mail-tasks");
});

test("more than three of a kind leaves the rest to the whole list", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const reminder = skynotify.addTemplate({ name: "Etkinlik hatırlatması", subject: "Yarın", mainMode: "html", htmlContent: "<p>Yarın</p>", plainText: "Yarın" });
  for (const name of ["Ali", "Ece", "Can", "Naz", "Oğuz"]) {
    skynotify.addSend({ templateId: reminder.id, recipients: [{ full_name: name, email: `${name.toLowerCase()}@ornek.com` }], status: "failed" });
  }

  await page.goto("/");
  await expect(attention(page).getByRole("link", { name: /^Sorunlu: / })).toHaveCount(3);
  await expect(figure(page, "Sorunlu gönderim")).toContainText("5");
  await attention(page).getByRole("link", { name: "5 sorunlu gönderimin tümü" }).click();
  await expect(page).toHaveURL(/\/mail-tasks\?status=failed&from=/);
});

test("what waits says a paused and a cancelled send as the list does, not that it goes out", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const list = skynotify.addList({ name: "GECEKODU üyeleri", recipients: [{ full_name: "Ece Ak", email: "ece@ornek.com" }, { full_name: "Ali Can", email: "ali@ornek.com" }] });
  const send = (name: string, status: "pending" | "failed", counts: { pending: number; sent: number; failed: number }) => {
    const template = skynotify.addTemplate({ name, subject: name, mainMode: "html", htmlContent: "<p>x</p>", plainText: "x" });
    const id = skynotify.addSend({ templateId: template.id, listId: list, status });
    skynotify.setCounts(id, counts);
    return id;
  };
  skynotify.pauseSend(send("Atölye daveti", "pending", { pending: 2, sent: 1, failed: 0 }));
  skynotify.pauseSend(send("Kasım bülteni", "failed", { pending: 2, sent: 1, failed: 3 }), "failure_rate");
  skynotify.cancelSend(send("Etkinlik hatırlatması", "failed", { pending: 0, sent: 1, failed: 2 }));

  await page.goto("/");
  await expect(attention(page).getByRole("link")).toHaveText(["İptal edildi: Etkinlik hatırlatması", "Otomatik duraklatıldı: Kasım bülteni", "Duraklatıldı: Atölye daveti"]);
  await expect(recent(page).getByRole("row").filter({ hasText: "Atölye daveti" })).toContainText("Duraklatıldı");
});

test("ADMIN decides no request: no row waits for their decision, the rest is YK's", async ({ page, skynotify, signIn }) => {
  await signIn("adminGroup");
  seed(skynotify);
  const asked: URL[] = [];
  page.on("request", (request) => asked.push(new URL(request.url())));

  await page.goto("/");
  await expect(waiting(page)).toHaveCount(3);
  await expect(attention(page)).not.toContainText("Kararını bekliyor");
  await expect(attention(page)).toContainText("Sana geri gönderildi");
  await expect(attention(page)).toContainText("Sorunlu");
  expect(asked.filter((url) => url.pathname.endsWith("/mail_approvals") && url.searchParams.get("state") === "pending")).toHaveLength(0);
});

test("DK reads the figures and the lists and has no button to press", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  seed(skynotify);

  await page.goto("/");
  await expect(figure(page, "Sorunlu gönderim")).toContainText("1");
  await expect(attention(page)).toContainText("Sorunlu");
  await expect(attention(page)).not.toContainText("Kararını bekliyor");
  await expect(recent(page).getByRole("row")).toHaveCount(4);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
});

test("a new install shows zeros, nothing waiting, and the first send to one who may make it", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  void skynotify;

  await page.goto("/");
  await expect(figure(page, "Bugün gönderilen")).toContainText("0");
  await expect(figure(page, "Sorunlu gönderim")).toContainText("0");
  await expect(figure(page, "Sorunlu gönderim").getByRole("link")).toHaveCount(0);
  await expect(attention(page).getByText("Bekleyen iş yok.")).toBeVisible();
  await expect(page.getByText("Henüz gönderim yok.")).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Yeni gönderim" }).click();
  await expect(page).toHaveURL("/mail-tasks/create");
});

test("DK on a new install has no first send to make", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  void skynotify;

  await page.goto("/");
  await expect(page.getByText("Henüz gönderim yok.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
});

test("a summary that does not come says so with Tekrar dene, and comes on the second try", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  let refuse = true;
  await page.route(
    (url) => url.pathname.endsWith("/mail_tasks/summary"),
    (route) => (refuse ? route.fulfill({ status: 500, contentType: "application/json", body: '{"code":"server.internal"}' }) : route.fallback()),
  );

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Özet yüklenemedi" })).toBeVisible();
  refuse = false;
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(figure(page, "Sırada")).toContainText("2");
});

test("a list of what waits that does not load says so in its own row; the rest stays", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  let refuse = true;
  await page.route(
    (url) => url.pathname.endsWith("/mail_approvals") && url.searchParams.get("state") === "returned",
    (route) => (refuse ? route.fulfill({ status: 500, contentType: "application/json", body: '{"code":"server.internal"}' }) : route.fallback()),
  );

  await page.goto("/");
  await expect(attention(page).getByText("Sana geri gönderilen istekler okunamadı.")).toBeVisible();
  await expect(attention(page)).toContainText("Kararını bekliyor");
  await expect(attention(page)).toContainText("Sorunlu");
  await expect(recent(page).getByRole("row")).toHaveCount(4);

  refuse = false;
  await attention(page).getByRole("button", { name: "Tekrar dene" }).click();
  await expect(attention(page)).toContainText("Sana geri gönderildi");
  await expect(attention(page).getByText("Sana geri gönderilen istekler okunamadı.")).toHaveCount(0);
});

/** A list going out while the relay throttles the account, and something of everything the engine counts. */
function busyEngine(skynotify: MockSkyNotify) {
  skynotify.tellEngine({
    lanes: { bulk: { pending: 1180, processing: 20, oldest_pending_seconds: 5 * 3600 + 120 }, system: { pending: 3, processing: 0, oldest_pending_seconds: 12 } },
    budget: { minute: { used: 19, limit: 25, bulk_used: 17, bulk_limit: 17 }, day: { used: 4500, limit: 9000, bulk_used: 4100, bulk_limit: 6300 } },
    paused_sends: { operator: 1, failure_rate: 1 },
    uncertain_recipients: 4,
    retryable_recipients: 27,
    schedules: { waiting: 3, next_7_days: 2, next_at: "2031-01-10T07:00:00Z" },
    last_24_hours: { throttles: 2, failure_pauses: 1, retry_requests: 0, uncertain: 4, schedules_fired: 1, schedule_failures: 1 },
    bulkHeldUntil: "2031-01-09T11:32:00Z",
  });
}

test("the sender engine: what waits and the budget as bars, and what it lived through", async ({ page, skynotify, signIn, linkTo }) => {
  await signIn("dk");
  seed(skynotify);
  busyEngine(skynotify);
  const summaries: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/mail_tasks/summary")) summaries.push(request.url());
  });

  await page.goto("/");
  await expect(bar(page, "Toplu")).toHaveText("Toplu1.200 posta · en eskisi 5 saattir");
  await expect(bar(page, "Öncelikli")).toHaveText("Öncelikli3 posta");
  await expect(bar(page, "Son dakika")).toHaveText("Son dakika19 / 25 · toplu 17 / 17");
  await expect(bar(page, "Son 24 saat")).toHaveText("Son 24 saat4.500 / 9.000 · toplu 4.100 / 6.300");
  const filled = (label: string) => bar(page, label).locator("[aria-hidden] > span").evaluate((fill) => (fill as HTMLElement).style.width);
  expect(await filled("Toplu")).toBe("100%");
  expect(await filled("Öncelikli")).toBe("0.25%");
  expect(await filled("Son dakika")).toBe("76%");
  expect(await filled("Son 24 saat")).toBe("50%");
  await expect(engine(page)).toContainText("Toplu gönderimin dakikalık payı doldu; bekleyenler yer açıldıkça gider.");

  const said = engine(page).locator("dl");
  await expect(said).toHaveText([
    "Yavaşlatma · 24 saat2bekleme sonu 14:32",
    "Duraklatılan2hata oranından 1",
    "Gitmiş olabilir4alıcı, son 7 gün",
    "Yeniden denenebilir27alıcı, son 7 gün",
    "Zamanlanan · 7 gün2ilki 10 Oca 10:00",
    "Başlatılamayan1son 24 saat",
  ]);
  await expect(engine(page).getByRole("link", { name: "Duraklatılan: 2" })).toHaveAttribute("href", linkTo("/mail-tasks?status=failed"));
  await expect(engine(page).getByRole("link", { name: "Zamanlanan · 7 gün: 2" })).toHaveAttribute("href", linkTo("/mail-tasks?status=scheduled"));
  await expect(engine(page).getByRole("link", { name: "Başlatılamayan: 1" })).toHaveAttribute("href", linkTo("/mail-tasks?status=fire_failed"));
  // The state comes with Özet's own summary: nothing more is asked for it.
  expect(new Set(summaries).size).toBe(1);
});

test("an idle engine is one line", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  skynotify.tellEngine();
  await page.goto("/");
  await expect(engine(page).getByText("Kuyruk boş.")).toHaveCount(1);
  await expect(engine(page).getByRole("listitem")).toHaveCount(0);
  await expect(engine(page).locator("dl")).toHaveCount(0);
});

test("a SkyNotify that does not tell the engine's state leaves the section out", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/");
  await expect(recent(page).getByRole("row")).toHaveCount(4);
  await expect(engine(page)).toHaveCount(0);

  // One that can schedule gives the schedules alone.
  skynotify.openSchedules("2026-12-22T09:00:00Z");
  await page.reload();
  await expect(recent(page).getByRole("row")).toHaveCount(4);
  await expect(engine(page)).toHaveCount(0);
});

test("one who may not read the sends sees no engine, and the summary is not asked for", async ({ page, skynotify, signIn }) => {
  await signIn("approverOnly");
  busyEngine(skynotify);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.goto("/");
  await expect(page.getByText("Gönderim yetkin yok")).toBeVisible();
  await expect(engine(page)).toHaveCount(0);
  expect(asked.filter((path) => path.endsWith("/mail_tasks/summary"))).toEqual([]);
});

for (const width of [375, 768, 1024, 1280]) {
  test(`the sender engine fits ${width} px: nothing past the edge, no text cut short, and it passes axe`, async ({ page, skynotify, signIn }) => {
    await signIn("yk");
    seed(skynotify);
    busyEngine(skynotify);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(engine(page).locator("dl")).toHaveCount(6);
    await expect(recent(page).getByRole("row")).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const cut = await engine(page).evaluate((section) =>
      [...section.querySelectorAll<HTMLElement>("*")].filter((element) => element.childElementCount === 0 && element.scrollWidth > element.clientWidth && element.clientWidth > 0).map((element) => element.textContent),
    );
    expect(cut).toEqual([]);
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
  });
}

test("a Leader and the team seat go on to their own requests; one with nothing to read meets the lock", async ({ page, skynotify, signIn }) => {
  await signIn("leader");
  await page.goto("/");
  await expect(page).toHaveURL("/mail-approvals");
  await expect(page.getByRole("heading", { name: "Onaya sunduklarım", level: 1 })).toBeVisible();

  // The team seat (a Leader without skynotify:access) goes the same way.
  await signIn("teamSeat");
  skynotify.setTeamAudiences([{ id: "7a1c2e3f-0000-4000-8000-000000000001", path: "/EKIPLER/ALGOLAB", code: "ALGOLAB", display_name: { tr: "AlgoLab" }, parent_id: null, depth: 0, category: "team:7a1c2e3f-0000-4000-8000-000000000001:duyuru", recipient_count: 42 }]);
  await page.goto("/");
  await expect(page).toHaveURL("/mail-approvals");

  await signIn("bounceKeeper");
  await page.goto("/");
  await expect(page.getByText("Gönderim yetkin yok")).toBeVisible();
  await expect(page.getByText("Haber hazırlayabilirsin")).toHaveCount(0);
  await expect(figures(page)).toHaveCount(0);
});

test("an approver who reads and composes nothing meets the lock, and it leads to Onaylar", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("approverOnly");
  await page.goto("/");
  await expect(page.getByText("Gönderim yetkin yok")).toBeVisible();
  await expect(page.getByText("Onaylar sayfasından karar verebilirsin")).toBeVisible();
  await expect(page.getByText("Haber hazırlayabilirsin")).toHaveCount(0);
  await page.getByRole("link", { name: "Onaylara git" }).click();
  await expect(page).toHaveURL("/mail-approvals");
  await expect(page.getByRole("heading", { name: "Onaylar", level: 1 })).toBeVisible();
});

test("one who holds mails:write alone is led to News, which YK or ADMIN sends", async ({ page, skynotify, signIn }) => {
  void skynotify;
  await signIn("mailsWriteOnly");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Haber hazırlayabilirsin" })).toBeVisible();
  await expect(page.getByText("Haberi YK ya da ADMIN gönderir.")).toBeVisible();
  await expect(page.getByText("Gönderim yetkin yok")).toHaveCount(0);
  // The top bar offers the same way in.
  await expect(page.getByRole("link", { name: "Haberden gönder", exact: true }).and(page.locator(":not(main *)"))).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Haberden gönder" }).click();
  await expect(page).toHaveURL(/\/mail-tasks\/create\?source=news/);
});

test("Özet passes axe", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.goto("/");
  await expect(waiting(page)).toHaveCount(4);
  await expect(recent(page).getByRole("row")).toHaveCount(4);
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
});

test("on a phone each row of what waits keeps its whole width for the title, the lead above it", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  seed(skynotify);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  const row = waiting(page).first();
  await expect(row).toContainText("Kararını bekliyor");
  // Both at once: the rows move up when the loading mark above them has gone
  const [lead, title] = await row.evaluate((element) =>
    ["Kararını bekliyor", "Kasım bülteni"].map(
      (text) => [...element.querySelectorAll("p span")].find((part) => part.textContent === text)!.getBoundingClientRect().top,
    ),
  );
  expect(title).toBeGreaterThan(lead);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
