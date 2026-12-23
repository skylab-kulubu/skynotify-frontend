/**
 * The template editor's page (spec §8.10, ticket 12): Yayımla and Taslağı
 * kaydet in the header, the rest behind ⋯; the content, its variables and who
 * opens what it sends under three tabs; the read-only page in the same order,
 * with nothing a reader could write; and a body in the old mail frame said
 * once. axe checks each page here (the shared accessibility file is ticket 16's).
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { asksFirst, discardQuestion, expect, preview, sourceIn, test, writeSource } from "./fixtures";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { VIEWER } from "./fixtures/session";

const HTML = "<!DOCTYPE html><html><body><h1>Eylül</h1><p>Merhaba {{.FullName}}, bu ay kulüpte neler oldu?</p></body></html>";
const ME = { kind: "operator" as const, sub: VIEWER.sub, name: VIEWER.name };

function bulletin(skynotify: MockSkyNotify, extra: Partial<Parameters<MockSkyNotify["addTemplate"]>[0]> = {}) {
  return skynotify.addTemplate({
    name: "Eylül bülteni",
    key: "club.bulletin",
    subject: "SKY LAB Eylül bülteni",
    mainMode: "html",
    html: HTML,
    htmlContent: HTML,
    plainText: "Eylül",
    requiredVariables: [{ name: "FullName", reason: "Postanın kime yazıldığı." }],
    ...extra,
  }).id;
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("iframe:not([data-render-sandbox])")
    // Monaco's own syntax colours (third-party, the same on the old page) are not the panel's.
    .exclude(".monaco-editor")
    .analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

const more = (page: Page) => page.getByRole("button", { name: "Şablonun öteki işlemleri" });

test("a writer finds the editor under İçerik, the variables and the sent content under their tabs, and the rest behind ⋯", async ({
  page,
  skynotify,
  signIn,
}) => {
  await signIn("writer");
  const id = bulletin(skynotify, { contentSensitive: true });
  await page.goto(`/templates/edit/${id}`);

  await expect(page.getByRole("heading", { name: "Eylül bülteni" })).toBeVisible();
  await expect(page.getByText("club.bulletin")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sürüm geçmişi" })).toBeVisible();
  await expect(page.getByText(/^Gönderilen sürüm #1/)).toBeVisible();
  await expect(page.getByRole("tab", { name: "İçerik" })).toHaveAttribute("aria-selected", "true");
  await expect(preview(page, "Posta önizlemesi")).toContainText("bu ay kulüpte neler oldu?");
  // The tabs say what is under them: one required variable, the sent content recorded.
  await expect(page.getByRole("tab", { name: /^Değişkenler/ })).toContainText("1 zorunlu");
  await expect(page.getByRole("tab", { name: /^Gönderilen içerik/ })).toContainText("hassas");
  await axe(page);

  // Nothing saved yet: Yayımla waits for a draft, Taslağı kaydet for a change; ⋯ holds only Arşivle.
  await expect(page.getByRole("button", { name: "Yayımla", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Taslağı kaydet" })).toBeDisabled();
  await more(page).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Arşivle"]);
  await page.keyboard.press("Escape");

  // A change: "kaydedilmedi", and ⋯ offers to undo it.
  await writeSource(page, "html", HTML.replace("Eylül</h1>", "Ekim</h1>"));
  await expect(page.getByText("· kaydedilmedi")).toBeVisible();
  await more(page).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Değişiklikleri geri al", "Arşivle"]);
  await expect(page.getByRole("menuitem", { name: "Arşivle" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("menuitem", { name: "Değişiklikleri geri al" }).click();
  await expect(page.getByText("· kaydedilmedi")).toHaveCount(0);

  // Saved: a draft, which ⋯ can discard; Yayımla is open.
  await writeSource(page, "html", HTML.replace("Eylül</h1>", "Ekim</h1>"));
  await expect(preview(page, "Posta önizlemesi")).toContainText("Ekim");
  await page.getByRole("button", { name: "Taslağı kaydet" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Taslak kaydedildi" })).toBeVisible();
  await expect(page.getByText(/^Taslak #2 · /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Yayımla", exact: true })).toBeEnabled();
  await more(page).click();
  await page.getByRole("menuitem", { name: "Taslağı at" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Taslağı at" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Taslak atıldı" })).toBeVisible();
  await expect(page.getByText(/^Gönderilen sürüm #1/)).toBeVisible();

  // The other tabs hold the panels, open at once.
  await page.getByRole("tab", { name: /^Değişkenler/ }).click();
  await expect(page.getByRole("region", { name: "Zorunlu değişkenler" })).toContainText("Postanın kime yazıldığı.");
  await expect(page.getByRole("region", { name: "Değişken adları" })).toBeVisible();
  await axe(page);
  await page.getByRole("tab", { name: /^Gönderilen içerik/ }).click();
  await expect(page.getByRole("switch", { name: /İçeriği açanları kaydet/ })).toBeChecked();
  await axe(page);
});

// The note waits for ticket 20 (the frame marks its links; old-frame.ts FRAME_MARKS_LINKS): until then
// publishing again writes the same frame, so nothing is said. Ticket 20 turns this into the note's test.
test("a body in the old mail frame says nothing until the frame marks its links", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const framed = `<!DOCTYPE html><html><body><table class="email-bg"><tr><td><p>Bülten</p><a href="https://yildizskylab.com/kvkk-metni.pdf">KVKK</a></td></tr></table></body></html>`;
  const old = bulletin(skynotify, { name: "Eski bülten", html: framed, htmlContent: framed });
  await page.goto(`/templates/edit/${old}`);
  await expect(page.getByRole("heading", { name: "Eski bülten" })).toBeVisible();
  await expect(page.getByText("eski çerçeveyle")).toHaveCount(0);
});

test("a reader reads the template in the editor's order, with nothing to write", async ({ page, skynotify, signIn }) => {
  await signIn("reader");
  const id = bulletin(skynotify, { operatorRequired: ["FullName"] });
  skynotify.addDraft(id, ME, { html_source: HTML.replace("Eylül", "Ekim"), html_content: HTML.replace("Eylül", "Ekim") });
  await page.goto(`/templates/show/${id}`);

  await expect(page.getByRole("heading", { name: "Eylül bülteni" })).toBeVisible();
  await expect(page.getByText(/^Gönderilen sürüm #1/)).toBeVisible();
  // What is sent, not the draft.
  await expect(preview(page, "Posta önizlemesi")).toContainText("Eylül");
  await expect(page.getByText("SKY LAB Eylül bülteni").first()).toBeVisible();
  const main = page.getByRole("main");
  for (const name of ["Yayımla", "Taslağı kaydet", "Şablonun öteki işlemleri", "Arşivle", "Geri al"]) {
    await expect(main.getByRole("button", { name })).toHaveCount(0);
  }
  await expect(page.getByRole("textbox", { name: "Şablon adı" })).toHaveCount(0);
  await axe(page);

  await page.getByRole("tab", { name: /^Değişkenler/ }).click();
  const required = page.getByRole("region", { name: "Zorunlu değişkenler" });
  await expect(required).toContainText("Postanın kime yazıldığı.");
  await expect(required.getByRole("button")).toHaveCount(0);
  await page.getByRole("tab", { name: /^Gönderilen içerik/ }).click();
  await expect(page.getByRole("switch", { name: /İçeriği açanları kaydet/ })).toBeDisabled();
  await axe(page);
  expect(skynotify.writes()).toHaveLength(0);
});

test("YK, who reads templates but does not write them, gets the read-only page from the list's link and no editor", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const id = bulletin(skynotify);
  await page.goto(`/templates/show/${id}`);
  await expect(page.getByRole("heading", { name: "Eylül bülteni" })).toBeVisible();
  await expect(page).toHaveURL(`/templates/show/${id}`);
  await expect(page.getByRole("button", { name: "Taslağı kaydet" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Şablonun öteki işlemleri" })).toHaveCount(0);
});

test("a writer creates a template from the RadioCard of its first source", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  await page.goto("/templates/create");
  const start = page.getByRole("radiogroup", { name: "İlk kaynak" });
  await expect(start.getByRole("radio")).toHaveCount(3);
  await expect(start.getByRole("radio", { name: /^JSX/ })).toBeChecked();
  await start.getByRole("radio", { name: /^HTML/ }).click();
  await page.getByLabel("Şablon adı").fill("Duyuru");
  await page.getByLabel("Konu").fill("Kulüpten duyuru");
  await expect(preview(page, "Posta önizlemesi")).not.toBeEmpty();
  await axe(page);

  await page.getByRole("button", { name: "Oluştur ve yayımla" }).click();
  await expect(page).toHaveURL(/\/templates\/edit\/[^/?]+$/);
  await expect(page.getByRole("status").filter({ hasText: "“Duyuru” oluşturuldu ve ilk sürümü yayımlandı." })).toBeVisible();
  await expect(page.getByRole("tab", { name: /HTML/ })).toContainText("Gönderilen");
  expect(skynotify.writes().filter((write) => write.method === "POST" && write.path === "/templates")).toHaveLength(1);
});

test("the menu asks before it takes a new template, in the panel", async ({ page, skynotify, signIn, place }) => {
  await signIn("writer");
  await page.goto("/templates/create");
  await page.getByRole("radio", { name: /^HTML/ }).click();
  expect(await asksFirst(page)).toBe(false);
  await page.getByLabel("Şablon adı").fill("Duyuru");
  await expect.poll(() => asksFirst(page)).toBe(place === "panel");

  const away = page.getByRole("link", { name: "Onaya sunduklarım" });
  await away.click();
  if (place === "panel") {
    await discardQuestion(page).getByRole("button", { name: "Vazgeç" }).click();
    await expect(discardQuestion(page)).toBeHidden();
    await expect(page.getByLabel("Şablon adı")).toHaveValue("Duyuru");
    await away.click();
    await discardQuestion(page).getByRole("button", { name: "Değişiklikleri sil" }).click();
  }
  await expect(page).toHaveURL("/mail-approvals");
  expect(skynotify.writes()).toEqual([]);
});

test("DK reads the template on the read-only page, with nothing to write", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  const id = bulletin(skynotify, { contentSensitive: true });
  await page.goto(`/templates/show/${id}`);
  await expect(page.getByRole("heading", { name: "Eylül bülteni" })).toBeVisible();
  for (const name of ["Yayımla", "Taslağı kaydet", "Şablonun öteki işlemleri", "Geri al"]) {
    await expect(page.getByRole("main").getByRole("button", { name })).toHaveCount(0);
  }
  await page.getByRole("tab", { name: /^Değişkenler/ }).click();
  await expect(page.getByRole("region", { name: "Zorunlu değişkenler" }).getByRole("button")).toHaveCount(0);
  await page.getByRole("tab", { name: /^Gönderilen içerik/ }).click();
  await expect(page.getByRole("switch", { name: /İçeriği açanları kaydet/ })).toBeDisabled();
  expect(skynotify.writes()).toHaveLength(0);
});

test("unsaved work is asked for before a link leaves the editor, one of the page's or of the menu's", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const id = bulletin(skynotify);
  const question = discardQuestion(page);
  const history = page.getByRole("link", { name: "Sürüm geçmişi" });
  await page.goto(`/templates/edit/${id}`);
  await writeSource(page, "html", HTML.replace("Eylül</h1>", "Ekim</h1>"));
  await expect(page.getByText("· kaydedilmedi")).toBeVisible();

  await history.click();
  await question.getByRole("button", { name: "Vazgeç" }).click();
  await expect(question).toBeHidden();
  await expect(page).toHaveURL(`/templates/edit/${id}`);
  expect(await sourceIn(page, "html")).toContain("Ekim</h1>");

  await page.getByRole("link", { name: "Onaya sunduklarım" }).click();
  await question.getByRole("button", { name: "Değişiklikleri sil" }).click();
  await expect(page).toHaveURL("/mail-approvals");

  // Nothing written, nothing asked
  await page.goto(`/templates/edit/${id}`);
  await history.click();
  await expect(page).toHaveURL(`/templates/history/${id}`);
});
