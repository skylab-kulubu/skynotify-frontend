/**
 * "CSV indir" on the send list and the blocked addresses, "Bütün alıcıları
 * indir" on a send: the file has the list's own filters and the API's name
 * (a send's recipients under a filter: tracking-report.spec.ts); a second
 * download at once, and a backend without the routes, are said under the
 * button. The counts on a send: a returned mail SkyNotify does not know
 * of is "bilinmiyor", not zero.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";

const button = (page: Page) => page.getByRole("button", { name: "CSV indir" });

/** Presses the button: the query the file is asked with, the name it is saved under and its text. */
async function download(page: Page) {
  const asked = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith(".csv"));
  const saved = page.waitForEvent("download");
  await button(page).click();
  const file = await saved;
  return { query: Object.fromEntries(new URL((await asked).url()).searchParams), name: file.suggestedFilename(), text: readFileSync(await file.path(), "utf8") };
}

function seed(skynotify: MockSkyNotify): string {
  const bulletin = skynotify.addTemplate({ name: "Kasım bülteni", subject: "SKY LAB Kasım bülteni", mainMode: "html", htmlContent: "<p>Bülten</p>", plainText: "Bülten" });
  const invite = skynotify.addTemplate({ name: "Atölye daveti", subject: "Atölye", mainMode: "html", htmlContent: "<p>Atölye</p>", plainText: "Atölye" });
  const list = skynotify.addList({
    name: "GECEKODU üyeleri",
    recipients: [
      { full_name: "Ece Ak", email: "ece@ornek.com" },
      { full_name: "Mert Can", email: "mert@ornek.com" },
    ],
  });
  skynotify.addSend({ templateId: invite.id, recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }] });
  return skynotify.addSend({ templateId: bulletin.id, listId: list });
}

test("the send list's file has the list's filters, and neither its page nor its order", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);
  await page.goto("/mail-tasks?status=sent&q=atölye&sort=created_at&order=asc");
  await expect(page.getByRole("table", { name: "Gönderimler" }).getByRole("row").filter({ hasText: "Atölye daveti" })).toHaveCount(1);

  const file = await download(page);
  expect(file.query).toEqual({ kind: "bulk,single", status: "sent", q: "atölye" });
  expect(file.name).toBe("gonderimler-20261223-1504.csv");
  expect(file.text).toContain("Atölye daveti");
  expect(file.text).not.toContain("Kasım bülteni");
  await expect(button(page)).toBeEnabled();

  // Nothing on the list, nothing to save.
  await page.goto("/mail-tasks?q=olmayan");
  await expect(page.getByText("Aramaya uyan gönderim yok.")).toBeVisible();
  await expect(button(page)).toBeDisabled();
});

test("a send's recipients come as a file, and the button waits for it", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const id = seed(skynotify);
  await page.goto(`/mail-tasks/show/${id}`);
  const button = page.getByRole("region", { name: "Alıcılar" }).getByRole("button", { name: "Bütün alıcıları indir" });
  const hold = skynotify.hold("GET", `/mail_tasks/${id}/recipients.csv`, "answer");
  const saved = page.waitForEvent("download");
  await button.click();
  await hold.reached;
  await expect(button).toHaveAttribute("aria-busy", "true");
  hold.release();
  const file = await saved;
  expect(file.suggestedFilename()).toBe("gonderim-alicilari-20261223-1504.csv");
  expect(readFileSync(await file.path(), "utf8")).toContain("Ece Ak;ece@ornek.com");
});

test("the blocked addresses' file has the reason and the search; the other views have none", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const row = { stream: "all", source: "dsn", reason_code: "5.1.1", count: 1, first_seen: "2026-11-20T09:00:00Z", last_seen: "2026-11-24T09:00:00Z", exempt_flagged_at: null } as const;
  skynotify.setSuppressions({
    rows: [
      { ...row, id: "s1", address: "kayip@ornek.com", reason: "bounce" },
      { ...row, id: "s2", address: "cikan@ornek.com", reason: "unsubscribed", stream: "duyuru", source: "link", reason_code: null },
    ],
  });
  await page.goto("/suppressions");
  await expect(page.getByText("2 adres")).toBeVisible();
  await page.getByRole("group", { name: "Görünüm" }).getByRole("button", { name: "Ulaşılamayan" }).click();
  await page.getByRole("searchbox", { name: "Adreste ara" }).fill("kayip");
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 adres")).toBeVisible();

  const file = await download(page);
  expect(file.query).toEqual({ reason: "bounce", q: "kayip" });
  expect(file.name).toBe("engellenen-adresler-20261223-1504.csv");
  expect(file.text).toContain("kayip@ornek.com");
  expect(file.text).not.toContain("cikan@ornek.com");

  await page.getByRole("group", { name: "Görünüm" }).getByRole("button", { name: "Geri alınanlar" }).click();
  await expect(button(page)).toHaveCount(0);
});

test("a download refused is said under the button until the filters change", async ({ page, skynotify, signIn }) => {
  await signIn("watcher");
  seed(skynotify);
  await page.goto("/mail-tasks");
  await expect(page.getByRole("table", { name: "Gönderimler" }).getByRole("row").filter({ hasText: "Kasım bülteni" })).toHaveCount(1);

  skynotify.setCsv("busy");
  await button(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Şu an başka bir indirme sürüyor. Biraz sonra tekrar dene." })).toBeVisible();

  // A backend without the routes yet, or the panel's server before it lets them through.
  skynotify.setCsv("absent");
  await button(page).click();
  const said = page.getByRole("alert").filter({ hasText: "CSV indirme henüz kullanıma açılmadı." });
  await expect(said).toBeVisible();
  await expect(button(page)).toBeEnabled();

  await page.getByRole("group", { name: "Gönderim türü" }).getByRole("button", { name: /Otomatik postalar/ }).click();
  await expect(said).toHaveCount(0);
});

test("a file cut halfway is not saved, and is said under the button", async ({ page, skynotify, signIn, place }) => {
  test.skip(place === "panel", "the page that stands in for the panel comes from no server, so the browser lets it reach none");
  await signIn("watcher");
  seed(skynotify);
  await page.goto("/mail-tasks");
  await expect(page.getByRole("table", { name: "Gönderimler" }).getByRole("row").filter({ hasText: "Kasım bülteni" })).toHaveCount(1);

  // From a server of its own: an answer the test gives itself always comes whole
  const server = createServer((_, response) => {
    response.writeHead(200, { "Content-Type": "text/csv; charset=utf-8" });
    response.write("\uFEFFTarih;Şablon;Alıcı\r\n", () => setTimeout(() => response.destroy(), 50));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await page.route(/\/mail_tasks\.csv\?/, (route) => route.continue({ url: `http://127.0.0.1:${port}/` }));
    let saved = false;
    page.on("download", () => (saved = true));
    await button(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "İndirme yarıda kesildi, dosya kaydedilmedi. Tekrar dene." })).toBeVisible();
    await expect(button(page)).toBeEnabled();
    expect(saved).toBe(false);
  } finally {
    server.close();
  }
});

test("a returned mail SkyNotify does not know of is unknown, not zero, and a refused one is counted once", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const id = seed(skynotify);
  const delivery = page.getByRole("region", { name: "Teslim" });

  skynotify.setCounts(id, { sent: 9, failed: 3, undelivered: null, refused: 2 });
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(delivery).toContainText("geri dönen bilinmiyor · 2 gönderilirken reddedildi");

  skynotify.setCounts(id, { sent: 9, failed: 3, undelivered: 0, refused: 0 });
  await page.reload();
  await expect(delivery).toContainText("12 alıcı");
  await expect(delivery).not.toContainText("bilinmiyor");
  await expect(delivery).not.toContainText("geri döndü");

  skynotify.setCounts(id, { sent: 9, failed: 3, undelivered: 3, refused: 2 });
  await page.reload();
  await expect(delivery).toContainText("1 geri döndü · 2 gönderilirken reddedildi");
  await expect(delivery).toContainText(/Ulaşmadı\s*4/);
});

test("one who does not read the sends is offered no file of them", async ({ page, skynotify, signIn }) => {
  await signIn("individual");
  const id = seed(skynotify);
  for (const path of ["/mail-tasks", `/mail-tasks/show/${id}`]) {
    await page.goto(path);
    await expect(page.getByText("Bu sayfayı görme yetkin yok")).toBeVisible();
    await expect(button(page)).toHaveCount(0);
  }
});
