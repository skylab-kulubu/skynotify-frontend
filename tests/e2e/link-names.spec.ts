/**
 * A mail's buttons by name, never by place (hub spec skynotify-frontend-rewrite
 * §2.7; ticket 05; Yusuf 06.12: "buton varsa buton vardır"). Three sends: one
 * whose buttons the backend names (B-2), one whose only links are the
 * frame's, and one from a backend before B-2. Only the first has Tıklayan,
 * Düğmeler, the click columns and the Tıkladı column; a year on, its buttons'
 * names are gone but Tıklayan stays. No text on any of them reads "1.
 * bağlantı". Every person here is made up.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { MockSkyNotify, TrackingFixture } from "./fixtures/mock-api";

const NEWS = "https://yildizskylab.com/haber/eylul-bulteni";
const EVENT = "https://yildizskylab.com/etkinlik/gecekodu?ref=bulten";
const FRAME = { url: "https://yildizskylab.com", label: "SKY LAB", label_source: "text", role: "system" };
const PLACEHOLDER = /\d+\. bağlantı|Bağlantı \d|Bilinmeyen bağlantı/;

function send(skynotify: MockSkyNotify, links: Record<string, unknown>[], { retained = false }: { retained?: boolean } = {}): string {
  const { id: templateId } = skynotify.addTemplate({ name: "Eylül bülteni", subject: "Eylül", mainMode: "html", html: "<p>…</p>", htmlContent: "<p>Eylül</p>", plainText: "Eylül" });
  const people = [
    { full_name: "Ali Can", email: "ali.can@example.test" },
    { full_name: "Ece Ak", email: "ece.ak@example.test" },
    { full_name: "Mert Demir", email: "mert.demir@example.test" },
  ];
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: people });
  const id = skynotify.addSend({ templateId, listId });
  const clickedBy = (index: number) => (index === 0 ? links.map((_, at) => ({ link_id: 21 + at, clicks: 1, last_clicked_at: "2026-09-20T09:10:00Z" })) : []);
  const fixture: TrackingFixture = {
    summary: {
      retained,
      report: {
        tracked_recipients: 3,
        untracked_by_reason: {},
        unique_opens: 2,
        unique_likely_human_opens: 2,
        ...(retained ? {} : { automated_only_recipients: 0 }),
        unique_clickers: 1,
        clicks_by_link: links.map((link, index) => ({ id: 21 + index, position: index, clicks: 3, unique_clickers: 1, ...link })),
        ...(retained
          ? {}
          : {
              series: [
                { at: "2026-09-20T09:00:00Z", interval: "hour", likely_human_opens: 2, automated_opens: 0, likely_human_clicks: 1, automated_clicks: 0 },
                { at: "2026-09-20T10:00:00Z", interval: "hour", likely_human_opens: 0, automated_opens: 0, likely_human_clicks: 2, automated_clicks: 0 },
              ],
            }),
      },
    },
    recipients: people.map((person, index) => ({
      id: `q-${person.email}`,
      recipient_sub: null,
      recipient_full_name: person.full_name,
      recipient_email: person.email,
      tracked: true,
      tracking_skip_reason: null,
      first_open_at: index < 2 ? "2026-09-20T09:05:00Z" : null,
      first_likely_human_open_at: index < 2 ? "2026-09-20T09:05:00Z" : null,
      likely_human_open_source: index < 2 ? "open" : null,
      open_count: index < 2 ? 1 : 0,
      last_clicked_at: index === 0 ? "2026-09-20T09:10:00Z" : null,
      automated_only: false,
      source_classes: [],
      clicked_links: clickedBy(index),
    })),
  };
  skynotify.trackSend(id, fixture);
  return id;
}

const block = (page: Page) => page.getByRole("region", { name: "Açılma ve tıklama" });
const recipients = (page: Page) => page.getByRole("table", { name: "Alıcılar" });
const pills = (page: Page) => page.getByRole("group", { name: "Gösterilen alıcılar" }).getByRole("button");

test("a mail with buttons: Tıklayan, each button by its text and target, the click columns, and who pressed which", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = send(skynotify, [
    FRAME,
    { url: NEWS, label: "Haberi oku", label_source: "text", role: "content" },
    { url: EVENT, label: "Kayıt ol", label_source: "text", role: "content" },
    { url: EVENT, label: "Kayıt ol", label_source: "text", role: "content" },
    { url: NEWS, label: "Kapak görseli", label_source: "alt", role: "content" },
    { url: "https://forms.example.test/gecekodu", label: null, label_source: "none", role: "content" },
  ]);
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(block(page)).toContainText(/Tıklayan\s*1/);
  const buttons = block(page).getByRole("table", { name: "Düğmeler" });
  await expect(buttons.getByRole("rowheader")).toHaveText([
    /^Haberi oku\s*yildizskylab\.com\/haber\/eylul-bulteni$/,
    /^Kayıt ol · üstte\s*yildizskylab\.com\/etkinlik\/gecekodu$/,
    /^Kayıt ol · altta\s*yildizskylab\.com\/etkinlik\/gecekodu$/,
    /^Kapak görseli\s*yildizskylab\.com\/haber\/eylul-bulteni$/,
    /^Görsel: forms\.example\.test\s*forms\.example\.test\/gecekodu$/,
  ]);
  await expect(buttons.getByText("yildizskylab.com/etkinlik/gecekodu").first()).toHaveAttribute("title", EVENT);
  await block(page).getByRole("button", { name: "Zaman içinde" }).click();
  await expect(block(page).getByRole("table", { name: "Zaman içinde" }).getByRole("columnheader")).toHaveCount(5);

  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum", "Açtı", "Tıkladı"]);
  await expect(recipients(page).getByRole("row", { name: /Ali Can/ })).toContainText("Haberi oku, Kayıt ol · üstte, Kayıt ol · altta");
  await expect(pills(page).filter({ hasText: "Tıklayan" })).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(PLACEHOLDER);
  await expect(page.locator("main")).not.toContainText("SKY LAB");

  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude('iframe[sandbox=""]')
    .analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
});

test("a mail whose only links are the frame's: Açan and Yalnız otomatik, no Tıklayan, no Düğmeler, no Tıkladı", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = send(skynotify, [FRAME]);
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(block(page)).toContainText(/Açan\s*2/);
  await expect(block(page)).toContainText("Yalnız otomatik");
  await expect(block(page)).not.toContainText("Tıklayan");
  await expect(block(page).getByRole("table", { name: "Düğmeler" })).toHaveCount(0);
  await block(page).getByRole("button", { name: "Zaman içinde" }).click();
  const series = block(page).getByRole("table", { name: "Zaman içinde" });
  await expect(series.getByRole("columnheader")).toHaveCount(3);
  await expect(series.getByRole("columnheader", { name: /Tıklama/ })).toHaveCount(0);
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum", "Açtı"]);
  await expect(pills(page).filter({ hasText: "Tıklayan" })).toHaveCount(0);
  await expect(pills(page).filter({ hasText: "Açılma görüldü" })).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(PLACEHOLDER);
});

test("a backend before B-2: no button, no Tıklayan, no placeholder row, though the links were counted", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = send(skynotify, [{ url: NEWS }, { url: EVENT }, { url: "https://yildizskylab.com/kvkk-metni.pdf" }]);
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(block(page)).toContainText(/Açan\s*2/);
  await expect(block(page)).not.toContainText("Tıklayan");
  await expect(block(page).getByRole("table", { name: "Düğmeler" })).toHaveCount(0);
  await expect(recipients(page).getByRole("columnheader")).toHaveText(["Kişi", "Durum", "Açtı"]);
  await expect(pills(page).filter({ hasText: "Tıklayan" })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(PLACEHOLDER);
});

test("a year on the buttons' names are gone: Tıklayan stays from the kept totals, and one line says why", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = send(skynotify, [{ url: null, url_cleared_reason: "retention", label: null, label_source: "text", role: "content" }], { retained: true });
  await page.goto(`/mail-tasks/show/${id}`);

  await expect(block(page)).toContainText(/Tıklayan\s*1/);
  await expect(block(page)).toContainText("Bağlantı adları bir yıl sonra silindi.");
  await expect(block(page).getByRole("table", { name: "Düğmeler" })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(PLACEHOLDER);
});

test("one who does not read the sends cannot open the page", async ({ page, skynotify, signIn }) => {
  await signIn("leader");
  const id = send(skynotify, [FRAME]);
  await page.goto(`/mail-tasks/show/${id}`);
  await expect(page.getByText("Bu sayfayı görme yetkin yok")).toBeVisible();
  await expect(block(page)).toHaveCount(0);
});
