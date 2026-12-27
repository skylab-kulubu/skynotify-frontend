/**
 * Lists (spec §8.12, ticket 14): a table of lists whose row opens the list;
 * a writer makes one, adds and removes recipients, renames and archives it,
 * and brings it back; YK starts a send to it; a club group and an archived
 * list are read only; DK reads and writes nothing. axe checks the pages here
 * (the shared accessibility file is ticket 16's).
 */
import type { Page } from "@playwright/test";
import { asksFirst, expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import type { MockSkyNotify } from "./fixtures/mock-api";

async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

function seed(skynotify: MockSkyNotify) {
  const gecekodu = skynotify.addList({
    name: "GECEKODU katılımcıları",
    recipients: [
      { full_name: "Ali Can", email: "ali@ornek.com" },
      { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
    ],
  });
  const group = skynotify.addList({ name: "YK", source: "keycloak", groupPath: "/YK", recipients: [{ full_name: "Deniz Ak", email: "deniz@ornek.com" }] });
  return { gecekodu, group };
}

const main = (page: Page) => page.getByRole("main");

test("a list writer makes a list, adds and removes a recipient, renames it, archives it and brings it back", async ({ page, skynotify, signIn }) => {
  await signIn("listWriter");
  seed(skynotify);
  await page.goto("/mailing-lists");
  await expect(page.getByRole("table", { name: "Listeler" }).getByRole("columnheader")).toContainText(["Liste", "Kaynak", "Oluşturuldu"]);
  await expect(page.getByRole("row").filter({ hasText: "YK" })).toContainText("/YK");
  await axe(page);

  await page.getByRole("main").getByRole("button", { name: "Yeni liste" }).first().click();
  await page.getByLabel("Liste adı").fill("Robotik takımı");
  await page.getByRole("button", { name: "Oluştur" }).click();
  await expect(page).toHaveURL(/\/mailing-lists\/show\//);
  await expect(page.getByRole("heading", { name: "Robotik takımı" })).toBeVisible();
  await expect(main(page).getByText("İç liste")).toBeVisible();

  // An empty list offers its first recipient.
  await expect(main(page).getByText("Bu listede henüz alıcı yok.")).toBeVisible();
  await main(page).getByRole("table", { name: "Alıcılar" }).getByRole("button", { name: "Alıcı ekle" }).click();
  const add = page.getByRole("dialog", { name: "Alıcı ekle" });
  await add.getByLabel("Ad soyad").fill("Zeynep Kara");
  await add.getByLabel("E-posta").fill("zeynep@ornek.com");
  await add.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Zeynep Kara (zeynep@ornek.com) listede." })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "zeynep@ornek.com" })).toBeVisible();
  await axe(page);

  await page.getByRole("button", { name: "Zeynep Kara alıcısını listeden çıkar" }).click();
  await page.getByRole("dialog", { name: "Listeden çıkar" }).getByRole("button", { name: "Çıkar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "listeden çıkarıldı" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "zeynep@ornek.com" })).toHaveCount(0);

  // On a wide screen ⋯ holds only what the header does not: the first item the keyboard reaches is Adı değiştir.
  await page.getByRole("button", { name: "Listenin öteki işlemleri" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Adı değiştir", "Arşivle"]);
  await page.getByRole("menuitem", { name: "Adı değiştir" }).click();
  await page.getByLabel("Liste adı").fill("Robotik takımı 2026");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByRole("heading", { name: "Robotik takımı 2026" })).toBeVisible();

  await page.getByRole("button", { name: "Listenin öteki işlemleri" }).click();
  await page.getByRole("menuitem", { name: "Arşivle" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Arşivle", exact: true }).click();
  await expect(page).toHaveURL(/\/mailing-lists$/);
  const notice = page.getByRole("status").filter({ hasText: "“Robotik takımı 2026” arşivlendi." });
  await expect(notice).toBeVisible();

  // From Arşivli, the row's ⋯ brings it back.
  await page.getByRole("group", { name: "Gösterilen listeler" }).getByRole("button", { name: "Arşivli" }).click();
  await page.getByRole("button", { name: "“Robotik takımı 2026” listesinin işlemleri" }).click();
  await page.getByRole("menuitem", { name: "Geri al" }).click();
  await expect(page.getByRole("status").filter({ hasText: "geri alındı" })).toBeVisible();
});

test("a list writer finds a recipient on the page by name, and a club group offers nothing to change", async ({ page, skynotify, signIn }) => {
  await signIn("listWriter");
  const { gecekodu, group } = seed(skynotify);
  await page.goto(`/mailing-lists/show/${gecekodu}`);
  await page.getByRole("searchbox", { name: "Alıcı ara" }).fill("ayşe");
  await expect(page.getByRole("row").filter({ hasText: "ayse@ornek.com" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "ali@ornek.com" })).toHaveCount(0);

  await page.goto(`/mailing-lists/show/${group}`);
  await expect(main(page).getByText("Kulüp grubunun üyelerinden oluşur; burada değiştirilemez.")).toBeVisible();
  for (const name of ["Alıcı ekle", "Listenin öteki işlemleri", "Deniz Ak alıcısını listeden çıkar"]) {
    await expect(main(page).getByRole("button", { name })).toHaveCount(0);
  }
  await page.goto("/mailing-lists");
  await expect(page.getByRole("button", { name: "“YK” listesinin işlemleri" })).toHaveCount(0);
});

test("YK reads a list and starts a send to it with the list chosen, and changes nothing", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { gecekodu } = seed(skynotify);
  await page.goto("/mailing-lists");
  await expect(page.getByRole("button", { name: "Yeni liste" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /listesinin işlemleri/ })).toHaveCount(0);
  await page.getByRole("link", { name: "GECEKODU katılımcıları" }).click();
  await expect(page).toHaveURL(`/mailing-lists/show/${gecekodu}`);
  for (const name of ["Alıcı ekle", "Listenin öteki işlemleri", "Ali Can alıcısını listeden çıkar"]) {
    await expect(main(page).getByRole("button", { name })).toHaveCount(0);
  }
  await axe(page);
  await main(page).getByRole("button", { name: "Bu listeye gönder" }).click();
  await expect(page).toHaveURL(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  expect(skynotify.writes()).toHaveLength(0);
});

test("DK reads the lists and a list, with nothing to write or send", async ({ page, skynotify, signIn }) => {
  await signIn("dk");
  seed(skynotify);
  await page.goto("/mailing-lists");
  await page.getByRole("link", { name: "GECEKODU katılımcıları" }).click();
  await expect(page.getByRole("row").filter({ hasText: "ali@ornek.com" })).toBeVisible();
  for (const name of ["Alıcı ekle", "Listenin öteki işlemleri", "Bu listeye gönder"]) {
    await expect(main(page).getByRole("button", { name }).or(main(page).getByRole("link", { name }))).toHaveCount(0);
  }
  expect(skynotify.writes()).toHaveLength(0);
});

test("on a phone the lists and a list keep the name, without sideways scrolling", async ({ page, skynotify, signIn }) => {
  await signIn("listWriter");
  const { gecekodu } = seed(skynotify);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/mailing-lists", `/mailing-lists/show/${gecekodu}`]) {
    await page.goto(path);
    await expect(main(page).getByText("GECEKODU katılımcıları").first()).toBeVisible();
    if (path !== "/mailing-lists") {
      // The name keeps its room: on a phone the writer's actions fold into ⋯.
      const box = await page.getByRole("heading", { level: 1 }).boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(150);
      await page.getByRole("button", { name: "Listenin öteki işlemleri" }).click();
      await expect(page.getByRole("menuitem")).toHaveText(["Bu listeye gönder", "Alıcı ekle", "Adı değiştir", "Arşivle"]);
      await page.keyboard.press("Escape");
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

test("where the page goes to the sign-in by itself, a list's name and a new recipient are asked for first", async ({ page, skynotify, signIn, place }) => {
  const goesByItself = place === "panel";
  await signIn("listWriter");
  const { gecekodu } = seed(skynotify);
  await page.goto(`/mailing-lists/edit/${gecekodu}`);
  await expect(page.getByLabel("Liste adı")).toHaveValue("GECEKODU katılımcıları");
  expect(await asksFirst(page)).toBe(false);
  await page.getByLabel("Liste adı").fill("GECEKODU 2026");
  await expect.poll(() => asksFirst(page)).toBe(goesByItself);

  // While it is saved the menu asks another question, and lets go of it once the list is saved
  const saving = skynotify.hold("PATCH", `/mailing_lists/${gecekodu}`, "answer");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await saving.reached;
  if (goesByItself) {
    await page.getByRole("link", { name: "Onaya sunduklarım" }).click();
    await expect(page.getByRole("alertdialog", { name: "İşlem sürüyor. Sayfadan çıkılsın mı?" })).toBeVisible();
  }
  saving.release();
  await expect(page).toHaveURL(`/mailing-lists/show/${gecekodu}`);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await page.goto(`/mailing-lists/show/${gecekodu}`);
  await main(page).getByRole("button", { name: "Alıcı ekle" }).first().click();
  const add = page.getByRole("dialog", { name: "Alıcı ekle" });
  await expect(add).toBeVisible();
  expect(await asksFirst(page)).toBe(false);
  await add.getByLabel("Ad soyad").fill("Zeynep Kara");
  await expect.poll(() => asksFirst(page)).toBe(goesByItself);
  await add.getByRole("button", { name: "İptal" }).click();
  await expect.poll(() => asksFirst(page)).toBe(false);
});

test("a list shows the sends that went to it, for whoever reads sends", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { gecekodu, group } = seed(skynotify);
  const template = (name: string) => skynotify.addTemplate({ name, subject: name, mainMode: "html", htmlContent: "<p>Merhaba</p>", plainText: "Merhaba" }).id;
  const [bulletin, reminder] = [template("Eylül bülteni"), template("Etkinlik hatırlatması")];
  const sent = skynotify.addSend({ templateId: bulletin, listId: gecekodu, createdAt: "2026-09-21T09:00:00Z" });
  skynotify.addSend({ templateId: reminder, listId: gecekodu, createdAt: "2026-09-20T09:00:00Z", status: "failed" });
  skynotify.addSend({ templateId: bulletin, listId: group, createdAt: "2026-09-22T09:00:00Z" });

  await page.goto(`/mailing-lists/show/${gecekodu}`);
  const parts = page.getByRole("group", { name: "Listenin bölümleri" });
  await parts.getByRole("button", { name: "Gönderimler" }).click();
  await expect(page).toHaveURL(/tab=gonderimler$/);
  const table = page.getByRole("table", { name: "Gönderimler" });
  await expect(table.getByRole("columnheader")).toContainText(["Gönderim", "Durum", "Teslim", "Tarih"]);
  await expect(table.getByRole("columnheader", { name: "Kime" })).toHaveCount(0);
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row").nth(1)).toContainText("Eylül bülteni");
  await expect(table.getByRole("row").nth(1)).toContainText("Gönderildi");
  await expect(table.getByRole("row").nth(2)).toContainText("Sorunlu");
  await axe(page);
  await table.getByRole("link", { name: "Eylül bülteni" }).click();
  await expect(page).toHaveURL(new RegExp(`/mail-tasks/show/${sent}$`));
  // Back lands on the list's sends; Alıcılar shows its people again.
  await page.goBack();
  await expect(table).toBeVisible();
  await parts.getByRole("button", { name: "Alıcılar" }).click();
  await expect(page).toHaveURL(new RegExp(`/mailing-lists/show/${gecekodu}$`));
  await expect(page.getByRole("table", { name: "Alıcılar" })).toContainText("Ali Can");

  // By keyboard the focus stays on the choice, whichever part it shows.
  await parts.getByRole("button", { name: "Gönderimler" }).press("Enter");
  await expect(table).toBeVisible();
  await expect(parts.getByRole("button", { name: "Gönderimler" })).toBeFocused();
  await parts.getByRole("button", { name: "Alıcılar" }).press("Enter");
  await expect(page.getByRole("table", { name: "Alıcılar" })).toBeVisible();
  await expect(parts.getByRole("button", { name: "Alıcılar" })).toBeFocused();

  // A club group's too; on a phone nothing scrolls sideways.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/mailing-lists/show/${group}?tab=gonderimler`);
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByText("22 Eyl 2026 12:00", { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test("a list nothing went to says so, and who does not read sends is offered none", async ({ page, skynotify, signIn }) => {
  await signIn("yk");
  const { gecekodu } = seed(skynotify);
  await page.goto(`/mailing-lists/show/${gecekodu}?tab=gonderimler`);
  await expect(main(page).getByText("Bu listeye gönderim yok.")).toBeVisible();

  await signIn("listWriter");
  await page.goto(`/mailing-lists/show/${gecekodu}?tab=gonderimler`);
  await expect(page.getByRole("table", { name: "Alıcılar" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Listenin bölümleri" })).toHaveCount(0);
});

test("adding someone from the list's sends goes to its recipients", async ({ page, skynotify, signIn }) => {
  await signIn("readingListWriter");
  const { gecekodu } = seed(skynotify);
  await page.goto(`/mailing-lists/show/${gecekodu}?tab=gonderimler`);
  await main(page).getByRole("button", { name: "Alıcı ekle" }).click();
  await expect(page.getByRole("dialog", { name: "Alıcı ekle" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/mailing-lists/show/${gecekodu}$`));
});

test("a writer pastes many people at once: whoever is on the list is left out, what is missing is asked for, what fails stays", async ({ page, skynotify, signIn }) => {
  await signIn("listWriter");
  const { gecekodu } = seed(skynotify);
  await page.goto(`/mailing-lists/show/${gecekodu}`);
  await main(page).getByRole("button", { name: "Alıcı ekle" }).first().click();
  const add = page.getByRole("dialog", { name: "Alıcı ekle" });
  await add.getByRole("button", { name: "Toplu ekle" }).click();
  await expect(add.getByLabel("Kişileri yapıştır")).toBeFocused();
  await axe(page);
  await add.getByLabel("Kişileri yapıştır").fill("ALI@ornek.com\nEce Ak <ece@ornek.com>\nveli@ornek.com\nCan Er\tcan@ornek.com\nCan Er\tCAN@ornek.com\nCan E\tcan@ornek.com");
  await add.getByRole("button", { name: "Devam" }).click();
  await expect(add.getByRole("status")).toHaveText("1 kişi zaten listede; atlandı.");
  await expect(add.getByLabel("1. kişinin adı soyadı")).toBeFocused();
  await expect(add.getByLabel(/kişinin e-posta adresi$/)).toHaveCount(4);

  // A bare address has no name, and the list holds no one twice: nothing is added yet.
  await add.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(add.getByText("Ad soyad gir.")).toBeVisible();
  await expect(add.getByLabel("2. kişinin adı soyadı")).toBeFocused();
  await expect(add.getByText("Bu adres 3. satırda da var.")).toBeVisible();
  await axe(page);
  await add.getByLabel("2. kişinin adı soyadı").fill("Veli Su");
  await add.getByRole("button", { name: "4. kişiyi çıkar" }).click();

  // The second person's answer is lost: the first is on the list, the rest wait in the rows.
  let asked = 0;
  await page.route("**/recipients", (route) => (route.request().method() === "POST" && ++asked === 2 ? route.fulfill({ status: 503, body: "{}" }) : route.fallback()));
  await add.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(add.getByRole("status")).toHaveText("1 kişi listeye eklendi, 1 kişi zaten listedeydi.");
  // Why it stopped is said with it, above the rows left.
  await expect(add.getByRole("alert")).toBeVisible();
  const top = (box: { y: number } | null) => box!.y;
  expect(top(await add.getByRole("alert").boundingBox())).toBeLessThan(top(await add.getByLabel("1. kişinin adı soyadı").boundingBox()));
  await expect(add.getByLabel(/kişinin e-posta adresi$/)).toHaveCount(2);
  await add.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(add).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "3 kişi listeye eklendi, 1 kişi zaten listedeydi." })).toBeVisible();
  for (const email of ["ece@ornek.com", "veli@ornek.com", "can@ornek.com"]) await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(1);
  // The name the list had for the one left out is as it was.
  await expect(page.getByRole("row").filter({ hasText: "ali@ornek.com" })).toContainText("Ali Can");
});

test("while people are read or added the fields are closed, so no change is lost", async ({ page, skynotify, signIn }) => {
  await signIn("listWriter");
  const { gecekodu } = seed(skynotify);
  await page.goto(`/mailing-lists/show/${gecekodu}`);
  await main(page).getByRole("button", { name: "Alıcı ekle" }).first().click();
  const add = page.getByRole("dialog", { name: "Alıcı ekle" });
  await add.getByRole("button", { name: "Toplu ekle" }).click();
  let answer = () => {};
  let held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/recipients**", async (route) => {
    await held;
    await route.fallback();
  });
  await add.getByLabel("Kişileri yapıştır").fill("Ece Ak <ece@ornek.com>\nVeli Su <veli@ornek.com>");
  await add.getByRole("button", { name: "Devam" }).click();
  await expect(add.getByLabel("Kişileri yapıştır")).toBeDisabled();
  answer();
  await expect(add.getByLabel("1. kişinin adı soyadı")).toBeFocused();

  held = new Promise<void>((resolve) => (answer = resolve));
  await add.getByLabel("1. kişinin adı soyadı").press("Enter");
  await expect(add.getByRole("button", { name: "Ekleniyor… 0 / 2" })).toBeDisabled();
  for (const field of [add.getByLabel("1. kişinin adı soyadı"), add.getByRole("button", { name: "2. kişiyi çıkar" }), add.getByRole("button", { name: "Kişi ekle" })]) {
    await expect(field).toBeDisabled();
  }
  // The focus is not left on a closed field, nor outside the dialog.
  expect(await add.evaluate((dialog) => dialog.contains(document.activeElement) && !document.activeElement?.matches(":disabled"))).toBe(true);
  answer();
  await expect(add).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "2 kişi listeye eklendi." })).toBeVisible();
});

test("pasting only people on the list adds no one and says so", async ({ page, skynotify, signIn }) => {
  await signIn("listWriter");
  const { gecekodu } = seed(skynotify);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/mailing-lists/show/${gecekodu}`);
  await page.getByRole("button", { name: "Listenin öteki işlemleri" }).click();
  await page.getByRole("menuitem", { name: "Alıcı ekle" }).click();
  const add = page.getByRole("dialog", { name: "Alıcı ekle" });
  await add.getByRole("button", { name: "Toplu ekle" }).click();
  await add.getByLabel("Kişileri yapıştır").fill("ali@ornek.com, ayse@ornek.com");
  await add.getByRole("button", { name: "Devam" }).click();
  await expect(add).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Kimse eklenmedi, 2 kişi zaten listedeydi." })).toBeVisible();
});
