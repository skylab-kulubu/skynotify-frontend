/**
 * A tracked send's opens and clicks against the mock of skynotify-backend's
 * read routes (14b): the counts in the right column, the series as a table
 * that opens, the mail's buttons by name; the recipients with their opens
 * in the one recipients table, filtered here for a small send and by the
 * API for a big one; to whoever reads sends, without another role (B8); a
 * year-old send's kept totals; the 90 days after which the people are gone;
 * no block at all for a send that was not tracked, and the reason alone for one
 * that never is. Every person here is
 * made up.
 */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify, TrackingFixture } from "./fixtures/mock-api";

const SOMEONE_ELSE = "0c9e4f6a-1b2d-4c3e-8f7a-9d0e1f2a3b4c";

const REPORT = {
  tracked_recipients: 3,
  untracked_by_reason: { no_account: 1 },
  unique_opens: 2,
  unique_likely_human_opens: 1,
  automated_only_recipients: 1,
  unique_clickers: 1,
  clicks_by_link: [
    { id: 11, position: 0, clicks: 2, unique_clickers: 1, url: "https://forms.example.test/f/ekim", label: "Kayıt ol", label_source: "text", role: "content" },
    { id: 12, position: 1, clicks: 0, unique_clickers: 0, url: "https://yildizskylab.com/etkinlik/ekim", label: "Program", label_source: "text", role: "content" },
    { id: 13, position: 2, clicks: 4, unique_clickers: 2, url: "https://yildizskylab.com", label: "SKY LAB", label_source: "text", role: "system" },
  ],
  series: [
    { at: "2026-10-20T09:00:00Z", interval: "hour", likely_human_opens: 0, automated_opens: 1, likely_human_clicks: 0, automated_clicks: 0 },
    { at: "2026-10-20T11:00:00Z", interval: "hour", likely_human_opens: 0, automated_opens: 0, likely_human_clicks: 2, automated_clicks: 0 },
    { at: "2026-10-24T00:00:00Z", interval: "day", likely_human_opens: 1, automated_opens: 0, likely_human_clicks: 0, automated_clicks: 0 },
  ],
};

type Row = TrackingFixture["recipients"][number];

const row = (overrides: Partial<Row> & Pick<Row, "recipient_full_name" | "recipient_email">): Row => ({
  id: `q-${overrides.recipient_email}`,
  recipient_sub: null,
  tracked: true,
  tracking_skip_reason: null,
  first_open_at: null,
  first_likely_human_open_at: null,
  likely_human_open_source: null,
  open_count: 0,
  last_clicked_at: null,
  automated_only: false,
  source_classes: [],
  clicked_links: [],
  ...overrides,
});

const TRACKED: TrackingFixture = {
  summary: { retained: false, report: REPORT },
  recipients: [
    row({
      recipient_full_name: "Deneme Bir",
      recipient_email: "deneme.bir@example.test",
      first_open_at: "2026-10-24T08:00:00Z",
      first_likely_human_open_at: "2026-10-20T11:00:00Z",
      likely_human_open_source: "click_inferred",
      open_count: 1,
      last_clicked_at: "2026-10-20T11:10:00Z",
      source_classes: ["browser"],
      clicked_links: [
        { link_id: 11, clicks: 2, last_clicked_at: "2026-10-20T11:10:00Z" },
        { link_id: 13, clicks: 1, last_clicked_at: "2026-10-20T11:11:00Z" },
      ],
    }),
    row({
      recipient_full_name: "Deneme İki",
      recipient_email: "deneme.iki@example.test",
      first_open_at: "2026-10-20T09:00:03Z",
      open_count: 1,
      automated_only: true,
      source_classes: ["apple_proxy_likely"],
    }),
    row({ recipient_full_name: "Deneme Üç", recipient_email: "deneme.uc@example.test" }),
    row({ recipient_full_name: "Deneme Dört", recipient_email: "deneme.dort@example.test", tracked: false, tracking_skip_reason: "no_account" }),
  ],
};

function trackedSend(skynotify: MockSkyNotify, { sentBy = SOMEONE_ELSE, fixture = TRACKED }: { sentBy?: string; fixture?: TrackingFixture } = {}) {
  const { id: templateId } = skynotify.addTemplate({ name: "Ekim bülteni", subject: "Ekim", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>Ekim</p>", plainText: "Ekim" });
  const listId = skynotify.addList({
    name: "Deneme listesi",
    recipients: fixture.recipients.map((recipient) => ({ full_name: recipient.recipient_full_name, email: String(recipient.recipient_email) })),
  });
  const id = skynotify.addSend({ templateId, listId, sentBy });
  skynotify.trackSend(id, fixture);
  return id;
}

const block = (page: Page) => page.getByRole("region", { name: "Açılma ve tıklama" });
const recipients = (page: Page) => page.getByRole("table", { name: "Alıcılar" });
const pill = (page: Page, name: RegExp) => page.getByRole("group", { name: "Gösterilen alıcılar" }).getByRole("button", { name });

test("a tracking reader sees the counts, the mail's buttons by name, the series as a table and every recipient's opens and clicks", async ({ page, skynotify, signIn, place }) => {
  await signIn("trackingReader");
  const id = trackedSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}`);

  // The trail ends in the send's name, not in the page kind; the panel draws its own.
  if (place === "site") {
    await expect(page.getByRole("navigation", { name: "Sayfa yolu" })).toContainText("Ekim bülteni");
    await expect(page.getByRole("navigation", { name: "Sayfa yolu" })).not.toContainText("Detay");
  }

  // The right column: the counts, how many were tracked, the caveat in one line.
  await expect(block(page)).toContainText(/Açan\s*1\s*%33/);
  await expect(block(page)).toContainText(/Tıklayan\s*1\s*%33/);
  await expect(block(page)).toContainText(/Yalnız otomatik\s*1\s*%33/);
  await expect(block(page)).toContainText("3 kişi takip edildi · 1 edilmedi");
  await expect(block(page)).toContainText("Açılma kesin değil; tıklama daha güçlü işaret.");

  // The mail's own buttons by text and target; the frame's link is not one.
  const buttons = block(page).getByRole("table", { name: "Düğmeler" });
  await expect(buttons.getByRole("row")).toHaveCount(1 + 2);
  await expect(buttons.getByRole("row", { name: /Kayıt ol/ })).toContainText("forms.example.test/f/ekim");
  await expect(buttons.getByRole("row", { name: /Kayıt ol/ })).toContainText(/1\s*2/);
  await expect(buttons.getByRole("row", { name: /Program/ })).toBeVisible();
  await expect(block(page)).not.toContainText("SKY LAB");

  // The series' table opens: the same counts, hour by hour, then by the day.
  await block(page).getByRole("button", { name: "Zaman içinde" }).click();
  const series = block(page).getByRole("table", { name: "Zaman içinde" });
  // The narrow column shows the names short; each header is named in full.
  await expect(series.getByRole("columnheader")).toHaveCount(5);
  for (const name of ["Zaman", "Açılma (insan olası)", "Açılma (muhtemelen otomatik)", "Tıklama (insan olası)", "Tıklama (muhtemelen otomatik)"]) {
    await expect(series.getByRole("columnheader", { name, exact: true })).toBeVisible();
  }
  await expect(series.getByRole("row")).toHaveCount(1 + 3 + 1);

  // One recipients table: each once, with whether they opened and which buttons they pressed.
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum", "Açtı", "Tıkladı"]);
  await expect(recipients(page).getByRole("row", { name: /Deneme Bir/ })).toContainText("Kayıt ol");
  await expect(recipients(page).getByRole("row", { name: /Deneme Bir/ })).not.toContainText("SKY LAB");
  await expect(recipients(page).getByRole("row", { name: /Deneme İki/ })).toContainText("Otomatik");

  // The open filters run on the joined list.
  await pill(page, /^Açmayan/).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${id}?status=not_opened`);
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 1);
  await expect(recipients(page).getByRole("row", { name: /Deneme Üç/ })).toBeVisible();
  await pill(page, /^Açılma görüldü/).click();
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 2);
  await pill(page, /^Yalnız otomatik/).click();
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 1);
  await expect(recipients(page).getByRole("row", { name: /Deneme İki/ })).toBeVisible();
  await pill(page, /^Tıklayan/).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${id}?status=clicked`);
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 1);
  await expect(recipients(page).getByRole("row", { name: /Deneme Bir/ })).toBeVisible();

  // The old tab address opens the same page at the block.
  await page.goto(`/mail-tasks/show/${id}?tab=takip`);
  await expect(block(page).getByRole("heading", { name: "Açılma ve tıklama", exact: true })).toBeInViewport();

  expect(skynotify.trackingRecipientRequests().length).toBeGreaterThanOrEqual(1);
  await expect(page.locator("body")).not.toContainText(/\b(okudu|okumadı|okundu|okunmadı)/i);
  await expect(page.locator("body")).not.toContainText(/\d+\. bağlantı/);
});

test("the recipients' file has the people the filter shows, and is never the whole list under a filter's name", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const id = trackedSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}`);
  const region = page.getByRole("region", { name: "Alıcılar" });
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 4);
  await expect(region.getByRole("button", { name: "Bütün alıcıları indir" })).toBeEnabled();

  // Deneme Dört was not tracked: whether they opened it is not known.
  await pill(page, /^Açmayan/).click();
  const button = region.getByRole("button", { name: "Açmayanları indir" });
  const saved = page.waitForEvent("download");
  await button.press("Enter");
  const file = await saved;
  expect(file.suggestedFilename()).toBe("gonderim-alicilari-not-opened-20261223-1504.csv");
  const people = readFileSync(await file.path(), "utf8").trim().split("\r\n").slice(1).map((line) => line.split(";")[0]);
  expect(people).toEqual(["Deneme Üç"]);
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + people.length);

  // Nobody under the filter, nothing to save.
  await pill(page, /^Ulaşmayan/).click();
  await expect(region.getByRole("button", { name: "Ulaşmayanları indir" })).toBeDisabled();

  // A backend before the filter gives everyone.
  skynotify.setCsv("unfiltered");
  let whole = false;
  page.on("download", () => (whole = true));
  await pill(page, /^Açmayan/).click();
  await button.click();
  await expect(region.getByRole("alert")).toHaveText("Süzgeçle indirme henüz kullanıma açılmadı.");
  expect(whole).toBe(false);
  await pill(page, /^Tümü/).click();
  await expect(region.getByRole("alert")).toHaveCount(0);
  const all = page.waitForEvent("download");
  await region.getByRole("button", { name: "Bütün alıcıları indir" }).click();
  expect(readFileSync(await (await all).path(), "utf8")).toContain("Deneme Dört");
});

test("someone who only reads sends, without the tracking role, sees every recipient with their opens and clicks", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const id = trackedSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum", "Açtı", "Tıkladı"]);
  await expect(recipients(page).getByRole("row", { name: /Deneme Bir/ })).toContainText("Kayıt ol");
  await expect(block(page)).toContainText(/Açan\s*1/);
  await expect(page.getByText(/yetki/)).toHaveCount(0);
});

test("DK sees the same, and no action on it", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const id = trackedSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(block(page).getByRole("table", { name: "Düğmeler" }).getByRole("row")).toHaveCount(1 + 2);
  await pill(page, /^Tıklayan/).click();
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 1);
  await expect(page.getByRole("button", { name: /Duraklat|İptal et|yeniden dene/ })).toHaveCount(0);
});

test("a year after the last mail only the kept totals remain, and nobody is asked for", async ({ page, skynotify, signIn }) => {
  await signIn("trackingReader");
  // Kept totals carry no series and no automatic-only count.
  const kept = { ...REPORT, series: undefined, automated_only_recipients: undefined };
  const id = trackedSend(skynotify, { fixture: { summary: { retained: true, report: kept }, recipients: TRACKED.recipients } });
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(block(page)).toContainText("Kişi bazında kayıt 90 gün sonra silindi.");
  await expect(block(page)).toContainText(/Açan\s*1/);
  await expect(block(page)).toContainText("3 kişi takip edildi");
  await expect(block(page)).not.toContainText("Yalnız otomatik");
  await expect(block(page).getByRole("button", { name: "Zaman içinde" })).toHaveCount(0);
  // The people are gone: the recipients come from the queue, without the open filters.
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum"]);
  await expect(pill(page, /^Açılma görüldü/)).toHaveCount(0);
  expect(skynotify.trackingRecipientRequests()).toHaveLength(0);
});

test("a year on, a send to too few kept no totals and says so in one line", async ({ page, skynotify, signIn }) => {
  await signIn("trackingReader");
  const id = trackedSend(skynotify, { fixture: { summary: { retained: true, report: null }, recipients: TRACKED.recipients } });
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(block(page)).toContainText("Bu gönderimin toplamı saklanmadı: 10'dan az kişi takip edilmişti.");
});

test("90 days on the people are gone: the open filters go and one line says why", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  const id = trackedSend(skynotify);
  await page.route(`${E2E_API_URL}/mail_tasks/${id}/tracking/recipients**`, (route) =>
    route.fulfill({ status: 410, contentType: "application/json", body: JSON.stringify({ code: "mail.tracking_expired", message: "Kişi bazında takip kaydı silindi." }) }),
  );
  await page.goto(`/mail-tasks/show/${id}?status=not_opened`);
  await expect(page.getByRole("region", { name: "Alıcılar" })).toContainText("Kişi bazında kayıt 90 gün sonra silindi.");
  await expect(pill(page, /^Açmayan/)).toHaveCount(0);
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 4);
  // The counts stay in the right column.
  await expect(block(page)).toContainText(/Açan\s*1/);
});

test("a send that was not tracked has no block and asks for nothing of it", async ({ page, skynotify, signIn }) => {
  await signIn("trackingReader");
  const { id: templateId } = skynotify.addTemplate({ name: "Ekim bülteni", subject: "Ekim", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>Ekim</p>", plainText: "Ekim" });
  const listId = skynotify.addList({ name: "Deneme listesi", recipients: [{ full_name: "Deneme Bir", email: "deneme.bir@example.test" }] });
  const id = skynotify.addSend({ templateId, listId });
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(page.getByRole("region", { name: "Alıcılar" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Teslim" })).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum"]);
  await expect(pill(page, /^Açılma görüldü/)).toHaveCount(0);
  // An old link to the tab lands on the page all the same.
  await page.goto(`/mail-tasks/show/${id}?tab=takip`);
  await expect(page.getByRole("region", { name: "Alıcılar" })).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  expect(skynotify.requests.filter((request) => request.path.includes("/tracking"))).toHaveLength(0);
});

/** core's mail to someone whose account was deleted: it keeps no record of them. */
function erasedSend(skynotify: MockSkyNotify) {
  const { id: templateId } = skynotify.addTemplate({ name: "Hesabın silindi", key: "account.erased", system: true, subject: "Hesabın silindi", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>Hesabın silindi.</p>", plainText: "Hesabın silindi." });
  const id = skynotify.addSend({ templateId, recipients: [{ full_name: "Deneme Bir", email: "deneme.bir@example.test" }] });
  skynotify.keepNoRecord(id);
  return id;
}
const NEVER_TRACKED = "Takip edilmiyor: alıcı bilgisi posta gidince siliniyor.";

test("a send that keeps no record of its recipient says why it is not tracked, with no counts, on a phone too", async ({ page, skynotify, signIn }) => {
  await signIn("trackingReader");
  const id = erasedSend(skynotify);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(block(page)).toContainText(NEVER_TRACKED);
  await expect(block(page)).not.toContainText(/Açan|kişi takip edildi|\d/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // Its one recipient's mail says the same.
  await page.goto(`/mail-tasks/show/${id}/recipients/${id}-0`);
  await expect(page.getByRole("complementary", { name: "Postanın ayrıntıları" })).toContainText(NEVER_TRACKED);
  expect(skynotify.requests.filter((request) => request.path.includes("/tracking"))).toHaveLength(0);
});

test("a backend that does not say why a send is not tracked gets no block", async ({ page, skynotify, signIn }) => {
  await signIn("trackingReader");
  const id = erasedSend(skynotify);
  skynotify.omitSkipReason();
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(page.getByRole("region", { name: "Teslim" })).toBeVisible();
  await expect(block(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// A send too big to join: 150 people

function bigSend(skynotify: MockSkyNotify): string {
  const people = Array.from({ length: 150 }, (_, index) => ({
    full_name: `Kişi ${String(index + 1).padStart(3, "0")}`,
    email: `kisi${index + 1}@example.test`,
  }));
  const fixture: TrackingFixture = {
    summary: {
      retained: false,
      report: { ...REPORT, tracked_recipients: 150, untracked_by_reason: {}, unique_likely_human_opens: 40, automated_only_recipients: 10, unique_clickers: 12 },
    },
    recipients: people.map((person, index) =>
      row({
        recipient_full_name: person.full_name,
        recipient_email: person.email,
        first_open_at: index < 50 ? "2026-10-20T09:00:00Z" : null,
        first_likely_human_open_at: index < 40 ? "2026-10-20T09:00:00Z" : null,
        open_count: index < 50 ? 1 : 0,
        automated_only: index >= 40 && index < 50,
        last_clicked_at: index < 12 ? "2026-10-20T09:05:00Z" : null,
        clicked_links: index < 12 ? [{ link_id: 11, clicks: 1, last_clicked_at: "2026-10-20T09:05:00Z" }] : [],
      }),
    ),
  };
  const { id: templateId } = skynotify.addTemplate({ name: "Ekim bülteni", subject: "Ekim", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>Ekim</p>", plainText: "Ekim" });
  const listId = skynotify.addList({ name: "Bütün üyeler", recipients: people });
  const id = skynotify.addSend({ templateId, listId });
  skynotify.trackSend(id, fixture);
  return id;
}

test("on a send of 150 the open filters come from the API, page by page", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = bigSend(skynotify);
  await page.goto(`/mail-tasks/show/${id}`);

  await pill(page, /^Açmayan/).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${id}?status=not_opened`);
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Açtı", "Tıkladı"]);
  await expect(recipients(page).getByRole("row")).toHaveCount(1 + 25);
  await expect(page.getByText("100 kişiden 1–25")).toBeVisible();
  await page.getByRole("navigation", { name: "Alıcı sayfaları" }).getByRole("button", { name: "Sayfa 2" }).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${id}?status=not_opened&page=2`);
  await expect(page.getByText("100 kişiden 26–50")).toBeVisible();
  // Each row still leads to the person's mail.
  await expect(recipients(page).getByRole("row").nth(1).getByRole("link")).toHaveAttribute("href", new RegExp(`/mail-tasks/show/${id}/recipients/${id}-\\d+$`));

  await pill(page, /^Tıklayan/).click();
  await expect(page.getByText("12 kişiden 1–12")).toBeVisible();
  await expect(recipients(page).getByRole("row").nth(1)).toContainText("Kayıt ol");
  await pill(page, /^Yalnız otomatik/).click();
  await expect(page.getByText("10 kişiden 1–10")).toBeVisible();
  await pill(page, /^Açılma görüldü/).click();
  await expect(page.getByText("50 kişiden 1–25")).toBeVisible();
});

test("on a send of 150, 90 days on, the open filters go and the queue lists everyone", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = bigSend(skynotify);
  await page.route(`${E2E_API_URL}/mail_tasks/${id}/tracking/recipients**`, (route) =>
    route.fulfill({ status: 410, contentType: "application/json", body: JSON.stringify({ code: "mail.tracking_expired", message: "Kişi bazında takip kaydı silindi." }) }),
  );
  await page.goto(`/mail-tasks/show/${id}?status=not_opened`);
  await expect(page.getByRole("region", { name: "Alıcılar" })).toContainText("Kişi bazında kayıt 90 gün sonra silindi.");
  await expect(pill(page, /^Açmayan/)).toHaveCount(0);
  await expect(pill(page, /^Tümü/)).toHaveAttribute("aria-pressed", "true");
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum"]);
  await expect(block(page)).toContainText(/Açan\s*40/);
});

// The rewrite's before|after picture of a send of 150 on Açmayan (ticket 05): only with EKRAN_DIR, as tests/e2e/ekran.
test("ekran: 150 kişilik gönderimde Açmayan", async ({ page, skynotify, signIn }) => {
  test.skip(!process.env.EKRAN_DIR, "EKRAN_DIR yok");
  for (const [name, width, height] of [["28-gonderim-150-acmayan", 1440, 1400], ["28m-gonderim-150-acmayan-telefon", 390, 3200]] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: "light" });
    await signIn("yk");
    const id = bigSend(skynotify);
    await page.goto(`/mail-tasks/show/${id}?status=not_opened`);
    await expect(recipients(page).getByRole("row")).toHaveCount(1 + 25);
    await page.waitForTimeout(800);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.screenshot({ path: `${process.env.EKRAN_DIR}/${name}.png`, fullPage: true });
  }
});
