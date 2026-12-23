/**
 * A detail page opened by an address whose id was broken by hand or by a mail
 * client says so and leads back to its list: there is nothing to try again.
 */
import { expect, test } from "./fixtures";
import type { Profile } from "./fixtures/session";

const PAGES: { path: string; back: string; list: string; profile?: Profile }[] = [
  { path: "/mail-tasks/show/bozuk", back: "Gönderimlere dön", list: "/mail-tasks" },
  { path: "/mail-approvals/show/bozuk", back: "Onaylara dön", list: "/mail-approvals" },
  { path: "/mail-approvals/edit/bozuk", back: "Onaylara dön", list: "/mail-approvals" },
  { path: "/templates/show/bozuk", back: "Şablonlara dön", list: "/templates" },
  { path: "/templates/edit/bozuk", back: "Şablonlara dön", list: "/templates", profile: "writer" },
  { path: "/templates/history/bozuk", back: "Şablonlara dön", list: "/templates" },
  { path: "/mailing-lists/show/bozuk", back: "Listelere dön", list: "/mailing-lists" },
  { path: "/mailing-lists/edit/bozuk", back: "Listelere dön", list: "/mailing-lists", profile: "listWriter" },
];

for (const { path, back, list, profile = "yk" } of PAGES) {
  test(`${path} says the link is broken and leads to the list`, async ({ page, skynotify, signIn }) => {
    void skynotify;
    await signIn(profile);
    await page.goto(path);

    await expect(page.getByText("Bağlantı geçersiz. Listeden yeniden aç.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Tekrar dene" })).toHaveCount(0);
    await page.getByRole("link", { name: back }).click();
    await expect(page).toHaveURL(new RegExp(`${list}$`));
  });
}
