/**
 * Authoring modes coexist (ADR-0046): a source added in another mode starts
 * from the Main source's rendered HTML and deletes nothing, and making it the
 * Main source is a deliberate, previewed choice that leaves the other source
 * exactly as it was.
 */
import { expect, preview, sourceIn, test, writeSource } from "./fixtures";

const JSX = `import * as React from "react";
import { Heading, Paragraph, Shell } from "./theme";
import { v } from "./go";

export default function Duyuru() {
  return (
    <Shell preview="Bu haftanın duyurusu">
      <Heading>Merhaba {v("FirstName")}</Heading>
      <Paragraph>JSX ile yazılmış metin</Paragraph>
    </Shell>
  );
}
`;

test("making the HTML source main keeps the JSX source as it was", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const { id } = skynotify.addTemplate({
    name: "Haftalık duyuru",
    subject: "Bu hafta SKY LAB'de, {{.FirstName}}",
    mainMode: "jsx",
    jsx: JSX,
    htmlContent: "<p>stored render</p>",
    plainText: "stored render",
  });

  await page.goto(`/templates/edit/${id}`);
  await expect(preview(page, "Posta önizlemesi")).toContainText("JSX ile yazılmış metin");
  await expect(page.getByRole("tab", { name: /JSX/ })).toContainText("Gönderilen");

  // A new HTML source starts from the Main source's render, not from nothing.
  await page.getByRole("tab", { name: /HTML/ }).click();
  await page.getByRole("button", { name: "HTML kaynağı ekle" }).click();
  const started = await sourceIn(page, "html");
  expect(started).toContain("<!DOCTYPE html PUBLIC");
  expect(started).toContain("JSX ile yazılmış metin");

  const edited = started.replace("JSX ile yazılmış metin", "HTML ile düzeltilmiş metin");
  await writeSource(page, "html", edited);
  await expect(preview(page, "Posta önizlemesi")).toContainText("HTML ile düzeltilmiş metin");
  // The tab names the source that is not saved yet
  await expect(page.getByRole("tab", { name: /HTML/ })).toContainText("Kaydedilmedi");
  await expect(page.getByRole("tab", { name: /JSX/ })).not.toContainText("Kaydedilmedi");

  // Choosing it shows what will be sent, and waits for a confirmation.
  await page.getByRole("button", { name: "Gönderilen kaynak yap" }).click();
  const dialog = page.getByRole("dialog", { name: "HTML kaynağını gönderilen kaynak yap" });
  await expect(preview(page, "Gönderilecek posta")).toContainText("HTML ile düzeltilmiş metin");
  await expect(dialog).toContainText("JSX kaynağı olduğu gibi kalır");
  await expect(dialog).toContainText("kaydedilmemiş değişiklikler buna girmez");
  expect(skynotify.writes()).toHaveLength(0);
  await dialog.getByRole("button", { name: "Gönderilen kaynak yap" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Gönderilen kaynak artık HTML" })).toBeVisible();

  // One draft: the new mode and its render, with the JSX source left for the API to keep.
  const [change] = skynotify.writes();
  expect(change.path).toBe(`/templates/${id}/drafts`);
  expect(change.body).toMatchObject({ main_mode: "html", html_source: edited, html_content: edited });
  expect(change.body).not.toHaveProperty("jsx_source");
  const draft = skynotify.versionsOf(id)[0];
  expect(draft).toMatchObject({ main_mode: "html", html_source: edited, jsx_source: JSX, published_at: null });
  expect(skynotify.row(id).html_content).toBe("<p>stored render</p>");

  await expect(page.getByRole("tab", { name: /HTML/ })).toContainText("Gönderilen");
  await page.getByRole("tab", { name: /JSX/ }).click();
  expect(await sourceIn(page, "jsx")).toBe(JSX);

  // Opened again, the draft has both sources.
  await page.reload();
  await expect(page.getByRole("tab", { name: /HTML/ })).toContainText("Gönderilen");
  await expect(preview(page, "Posta önizlemesi")).toContainText("HTML ile düzeltilmiş metin");
  await page.getByRole("tab", { name: /JSX/ }).click();
  expect(await sourceIn(page, "jsx")).toBe(JSX);
});

// Story 35: stopping halfway through an edit. A source that does not compile
// is never saved, so a half-written experiment is set aside — that source
// alone — and the rest of the work is saved.
test("a half-written source is set aside so the rest can be saved", async ({ page, skynotify, signIn }) => {
  await signIn("writer");
  const html = "<!DOCTYPE html><html><body><p>Merhaba {{.FirstName}}</p></body></html>";
  const { id } = skynotify.addTemplate({
    name: "Haftalık duyuru",
    subject: "Eski konu",
    mainMode: "html",
    html,
    jsx: JSX,
    htmlContent: html,
    plainText: "Merhaba",
  });

  await page.goto(`/templates/edit/${id}`);
  await expect(preview(page, "Posta önizlemesi")).toContainText("Merhaba");
  await page.getByLabel("Konu").fill("Yeni konu");
  await page.getByRole("tab", { name: /JSX/ }).click();
  await writeSource(page, "jsx", "export default () => <Text>");
  await expect(page.getByRole("alert").filter({ hasText: "Önizleme oluşturulamadı" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bu kaynaktaki değişiklikleri geri al" })).toBeVisible();

  await page.getByRole("button", { name: "Taslağı kaydet" }).click();
  const refusal = page.getByRole("alert").filter({ hasText: "Kaydedilmedi" });
  await expect(refusal).toContainText("JSX kaynağı oluşturulamadı");
  expect(skynotify.writes()).toHaveLength(0);

  await refusal.getByRole("button", { name: "JSX kaynağındaki değişiklikleri geri al" }).click();
  expect(await sourceIn(page, "jsx")).toBe(JSX);
  await page.getByRole("button", { name: "Taslağı kaydet" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Taslak kaydedildi" })).toBeVisible();
  expect(skynotify.versionsOf(id)[0]).toMatchObject({ subject: "Yeni konu", jsx_source: JSX, html_source: html, published_at: null });
});
