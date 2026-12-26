/**
 * Mail onayı (ticket 20): a member who sends nothing submits a send from the
 * send form; an approver approves it as it is, edits it and sends or returns
 * the edit, or rejects it with a reason; the submitter accepts or declines a
 * returned edit and resubmits a rejected request. An expired request is
 * final, and a template published again since a request is explained rather
 * than refused without a word. A request may go to several people, decided
 * once, each person getting a send of their own (ticket 22). The API is the
 * mock's (ticket 19's rules, ticket 21's for people).
 */
import type { Page } from "@playwright/test";
import { expect, preview, test } from "./fixtures";
import { OTHER_OPERATOR, type MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER, VIEWER } from "./fixtures/session";

/** free.basic as the Template seed publishes it, trimmed to what the form reads. */
function freeBasic(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "jsx",
    jsx: "export default () => null;",
    htmlContent:
      '<!DOCTYPE html><html><body style="font-family:sans-serif"><p style="display:none">{{.Subject}}</p>' +
      '{{if .Heading}}<h1>{{.Heading}}</h1>{{end}}<div class="t-body">{{safeHTML .BodyHtml}}</div>' +
      '{{if .CtaUrl}}<a href="{{.CtaUrl}}">{{if .CtaLabel}}{{.CtaLabel}}{{end}}</a>{{end}}' +
      "<p>Merhaba {{.FullName}}, bu e-postayı SKY LAB üyesi olduğun için alıyorsun.</p></body></html>",
    plainText: "{{safeHTML .BodyHtml}}",
  });
}

function reminder(skynotify: MockSkyNotify) {
  return skynotify.addTemplate({
    name: "Etkinlik hatırlatması",
    key: "event.reminder",
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: '<p>Merhaba {{.FullName}}, {{.EventName}} yarın.</p><p><a href="{{.DetailsUrl}}">Ayrıntılar</a></p>',
    plainText: "Merhaba {{.FullName}}, {{.EventName}} yarın.",
    operatorRequired: ["EventName"],
  });
}

const PARTICIPANTS = [
  { full_name: "Ali Can", email: "ali@ornek.com" },
  { full_name: "Zeynep Kaya", email: "zeynep@ornek.com" },
  { full_name: "Mert Demir", email: "mert@ornek.com" },
];

const SUBMITTED = {
  Subject: "GECEKODU başvuruları açıldı",
  Heading: "",
  BodyHtml: "<p>Başvurular <strong>5 Nisan</strong>&#39;a kadar açık.</p>",
  CtaUrl: "",
  CtaLabel: "",
};

const body = (page: Page) => page.getByRole("textbox", { name: "Gövde" });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const decision = (page: Page) => page.getByRole("region", { name: "Karar" });
const notice = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const menu = (page: Page) => page.getByRole("complementary", { name: "Gezinme" });
const listRadio = (page: Page, name: string) =>
  page.getByRole("group", { name: "Liste", exact: true }).getByRole("radio", { name: new RegExp(name) });
/** A fact about the request, by its term: its definition. */
const fact = (page: Page, term: string) => page.locator("dt", { hasText: new RegExp(`^${term}$`) }).locator("xpath=following-sibling::dd[1]");
/** The request's people, one to a line. */
const people = (page: Page) => page.getByRole("region", { name: /^Kişiler/ });
/** The send form's steps (Kime, İçerik, Gözden geçir): Devam, and from İçerik back to Kime. */
const next = (page: Page) => page.getByRole("button", { name: "Devam", exact: true }).click();
const changeAudience = (page: Page) => page.getByRole("button", { name: "Değiştir", exact: true }).click();

/** A request by the member, for free.basic to a list of three. */
function submitted(skynotify: MockSkyNotify, overrides: Partial<Parameters<MockSkyNotify["addApproval"]>[0]> = {}) {
  const free = freeBasic(skynotify);
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  const id = skynotify.addApproval({ templateId: free.id, listId, variables: SUBMITTED, submitter: MEMBER, ...overrides });
  return { id, free, listId };
}

test("a member who sends nothing submits from the send form, held to the Required variables, and lands on the request", async ({ page, skynotify, signIn }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn("member");
  const free = freeBasic(skynotify);
  reminder(skynotify);
  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });

  await page.goto(`/mail-tasks/create?mail_list_id=${gecekodu}`);
  await changeAudience(page);
  await expect(listRadio(page, "GECEKODU katılımcıları")).toBeChecked();
  await expect(page.getByText("Bu listeye doğrudan gönderme yetkin yok")).toBeVisible();
  await next(page);

  // A Required variable left empty keeps it from going for approval, as it would a send.
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: /Etkinlik hatırlatması/ }).check();
  await next(page);
  await expect(page.getByText("Etkinlik adı boş bırakılamaz.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Etkinlik adı")).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("radio", { name: /^Serbest duyuru/ }).click();
  await page.getByLabel("Konu").fill("GECEKODU başvuruları açıldı");
  await body(page).click();
  await page.keyboard.type("Başvurular açıldı.");
  await next(page);
  await expect(page.getByText("Bu listeye doğrudan gönderme yetkin yok")).toBeVisible();
  await expect(page.getByRole("button", { name: "Gönder…", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Onaya sun…" }).click();
  const confirm = dialog(page, "Onaya sun");
  await expect(confirm).toContainText("Serbest duyuru “GECEKODU başvuruları açıldı”");
  await expect(confirm).toContainText("“GECEKODU katılımcıları” listesi (3 kişi)");
  await expect(confirm).toContainText("7 gün içinde karar verilmezse süresi dolar ve gönderilmez.");
  await confirm.getByRole("button", { name: "Onaya sun", exact: true }).click();

  await expect(page).toHaveURL(/\/mail-approvals\/show\/5d1e7c2a-/);
  await expect(notice(page, "Onaya sunuldu")).toHaveText(
    "Onaya sunuldu: Serbest duyuru “GECEKODU başvuruları açıldı”, “GECEKODU katılımcıları” listesine. Bir onaycı onaylayınca gönderilir.",
  );
  await expect(decision(page)).toContainText("Onaycıların kararı bekleniyor");
  await expect(decision(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByText("Onay bekliyor", { exact: true })).toBeVisible();
  await expect(preview(page, "İsteğin önizlemesi").locator(".t-body")).toHaveText("Başvurular açıldı.");
  await expect(preview(page, "İsteğin önizlemesi")).toContainText(`Merhaba ${MEMBER.name}`);

  expect(skynotify.approvalRequests().map((request) => [request.path, request.body])).toEqual([
    [
      "/mail_approvals",
      {
        template_id: free.id,
        mail_list_id: gecekodu,
        body_variables: { Subject: "GECEKODU başvuruları açıldı", Heading: "", BodyHtml: "<p>Başvurular açıldı.</p>", CtaUrl: "", CtaLabel: "" },
      },
    ],
  ]);
  expect(skynotify.sendRequests()).toEqual([]);

  // Their own requests, in the menu.
  await menu(page).getByRole("link", { name: "Onaya sunduklarım" }).click();
  await expect(page).toHaveURL(/\/mail-approvals/);
  await expect(page.getByRole("heading", { name: "Onaya sunduklarım" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tümü" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "İsteklerim" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "GECEKODU başvuruları açıldı" }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("a sender who may send can still submit several people as one request, the rows checked as a send's and the API's refusal put on its row", async ({ page, skynotify, signIn }) => {
  await signIn("individual");
  const { id } = reminder(skynotify);

  await page.goto("/mail-tasks/create");
  await page.getByLabel("1. kişinin adı soyadı").fill("Ali Can");
  await page.getByLabel("1. kişinin e-posta adresi").fill("ali@ornek.com");
  await page.getByRole("button", { name: "Kişi ekle" }).click();
  await page.getByLabel("2. kişinin e-posta adresi").fill("ALI@ornek.com");
  await page.getByRole("button", { name: "Kişi ekle" }).click();
  await page.getByLabel("3. kişinin adı soyadı").fill("Zeynep Kaya");
  await page.getByLabel("3. kişinin e-posta adresi").fill("zeynep@ornek.com");

  // The same address in another case is caught as a send would catch it.
  await next(page);
  await expect(page.getByText("Bu adres 1. satırda da var; herkese bir kez gönderilir.")).toBeVisible();
  await page.getByLabel("2. kişinin adı soyadı").fill("Mert Demir");
  await page.getByLabel("2. kişinin e-posta adresi").fill("mert@ornek.com");
  await next(page);
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: /Etkinlik hatırlatması/ }).check();
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await expect(page.getByRole("button", { name: "Gönder…", exact: true })).toBeVisible();

  // An address the API refuses is marked on its row, and the form goes back to Kime for it.
  skynotify.refuseApproval("submit", {
    status: 400,
    body: { code: "validation.error", message: "x", params: { errors: [{ field: "recipients[2].email", code: "invalid_email" }] } },
  });
  await page.getByRole("button", { name: "Onaya sun…" }).click();
  const confirm = dialog(page, "Onaya sun");
  await expect(confirm).toContainText("3 kişi, her biri ayrı bir gönderim");
  await expect(confirm).toContainText("Ali Can, Mert Demir, Zeynep Kaya");
  await confirm.getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "onaya sunulamadı" })).toContainText("Bazı adresler kabul edilmedi: işaretli kişileri düzelt.");
  await expect(page.getByLabel("3. kişinin e-posta adresi")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("3. kişinin e-posta adresi")).toBeFocused();
  await expect(page.getByText("Bu geçerli bir e-posta adresi değil.")).toBeVisible();
  // The mark stays on the refused address while other rows and fields change, the form's own problems beside it.
  await page.getByLabel("1. kişinin adı soyadı").fill("Ali Can Yıldız");
  await next(page);
  await page.getByLabel("Etkinlik adı").fill("");
  await next(page);
  await expect(page.getByText("Etkinlik adı boş bırakılamaz.", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await changeAudience(page);
  await expect(page.getByLabel("3. kişinin e-posta adresi")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("1. kişinin adı soyadı").fill("Ali Can");
  await page.getByLabel("3. kişinin e-posta adresi").fill("zeynep.kaya@ornek.com");
  await expect(page.getByText("Bu geçerli bir e-posta adresi değil.")).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "onaya sunulamadı" })).toHaveCount(0);
  await next(page);
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);

  await page.getByRole("button", { name: "Onaya sun…" }).click();
  await dialog(page, "Onaya sun").getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  await expect(notice(page, "Onaya sunuldu")).toHaveText("Onaya sunuldu: “Etkinlik hatırlatması”, 3 kişiye. Bir onaycı onaylayınca gönderilir.");
  expect(skynotify.approvalRequests().at(-1)!.body).toEqual({
    template_id: id,
    recipients: [
      { email: "ali@ornek.com", full_name: "Ali Can" },
      { email: "mert@ornek.com", full_name: "Mert Demir" },
      { email: "zeynep.kaya@ornek.com", full_name: "Zeynep Kaya" },
    ],
    body_variables: { EventName: "GECEKODU", DetailsUrl: "" },
  });
  expect(skynotify.sendRequests()).toEqual([]);

  await expect(fact(page, "Kime")).toHaveText("Ali Can, Mert Demir, Zeynep Kaya");
  await expect(fact(page, "Kişi sayısı")).toHaveText("3");
  await expect(people(page).getByRole("listitem")).toHaveText([/Ali Can\s*ali@ornek.com/, /Mert Demir\s*mert@ornek.com/, /Zeynep Kaya\s*zeynep.kaya@ornek.com/]);
  await expect(page.getByText("Önizleme ilk kişi, Ali Can <ali@ornek.com> için; herkes kendi adıyla alır.")).toBeVisible();
  await expect(preview(page, "İsteğin önizlemesi")).toContainText("Merhaba Ali Can");
});

test("one person goes for approval among the recipients too, and a missing role is named", async ({ page, skynotify, signIn }) => {
  await signIn("individual");
  const { id } = reminder(skynotify);
  skynotify.refuseApproval("submit", {
    status: 403,
    body: { code: "server.forbidden", message: "forbidden", params: { missing_roles: ["skynotify:templates:read"] } },
  });

  await page.goto("/mail-tasks/create");
  await page.getByLabel("1. kişinin adı soyadı").fill("Ali Can");
  await page.getByLabel("1. kişinin e-posta adresi").fill("ali@ornek.com");
  await next(page);
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: /Etkinlik hatırlatması/ }).check();
  await page.getByLabel("Etkinlik adı").fill("GECEKODU");
  await next(page);
  await page.getByRole("button", { name: "Onaya sun…" }).click();
  await expect(dialog(page, "Onaya sun")).toContainText("Ali Can <ali@ornek.com>");
  await dialog(page, "Onaya sun").getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "onaya sunulamadı" })).toContainText("Bu hesap şablonları okuyamadığı için onaya sunamaz. Erişim için kulüp yönetimine başvur.");

  await page.getByRole("button", { name: "Onaya sun…" }).click();
  await dialog(page, "Onaya sun").getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(notice(page, "Onaya sunuldu")).toHaveText("Onaya sunuldu: “Etkinlik hatırlatması”, ali@ornek.com adresine. Bir onaycı onaylayınca gönderilir.");
  expect(skynotify.approvalRequests().at(-1)!.body).toEqual({
    template_id: id,
    recipients: [{ email: "ali@ornek.com", full_name: "Ali Can" }],
    body_variables: { EventName: "GECEKODU", DetailsUrl: "" },
  });
  await expect(fact(page, "Kime")).toHaveText(/^Ali Can\s*ali@ornek.com$/);
  await expect(people(page)).toHaveCount(0);
  await expect(page.getByText("Önizleme Ali Can <ali@ornek.com> için.")).toBeVisible();
});

test("more than 100 people are pointed to a mailing list", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  freeBasic(skynotify);

  await page.goto("/mail-tasks/create");
  await page.getByRole("radio", { name: "Kişiler", exact: true }).click();
  await expect(page.getByText("Onaya en çok 100 kişi sunulur.")).toBeVisible();
  await page.getByRole("button", { name: "Toplu ekle" }).click();
  await page.getByLabel("Kişileri yapıştır").fill(Array.from({ length: 101 }, (_, index) => `kisi${index + 1}@ornek.com`).join("\n"));
  await page.getByRole("button", { name: "Listeye ekle" }).click();
  await expect(page.getByText("101 kişi")).toBeVisible();

  // Held on Kime, before anything else is written.
  await next(page);
  await expect(page.getByText("Onaya en çok 100 kişi sunulur; burada 101 kişi var. Daha kalabalık bir gönderim için bir liste seç.")).toBeFocused();
  await expect(page.locator('[aria-current="step"]')).toHaveText(/Kime/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(skynotify.approvalRequests()).toEqual([]);
});

test("an approver reads every person of a request, approves it once, and finds each person's send", async ({ page, skynotify, signIn, linkTo }) => {
  await signIn("approver");
  const free = freeBasic(skynotify);
  const everyone = [...PARTICIPANTS, { full_name: "", email: "ece@ornek.com" }];
  const id = skynotify.addApproval({ templateId: free.id, recipients: everyone, variables: SUBMITTED, submitter: MEMBER });

  await page.goto("/mail-approvals");
  const row = page.getByRole("row").filter({ hasText: "Serbest Gönderim" });
  await expect(row).toContainText("Ali Can, Zeynep Kaya");
  await expect(row).toContainText("+2 kişi");
  await row.getByRole("link", { name: SUBMITTED.Subject }).click();

  await expect(fact(page, "Kime")).toHaveText(/^Ali Can, Zeynep Kaya, Mert Demir\s*\+1 kişi$/);
  await expect(fact(page, "Kişi sayısı")).toHaveText("4");
  await expect(people(page).getByRole("listitem")).toHaveCount(4);
  await expect(people(page).getByRole("listitem").last()).toHaveText(/ece@ornek.com/);
  await expect(page.getByText("Önizleme ilk kişi, Ali Can <ali@ornek.com> için")).toBeVisible();
  await expect(preview(page, "İsteğin önizlemesi")).toContainText("Merhaba Ali Can");
  await expect(people(page).getByRole("link")).toHaveCount(0);

  await decision(page).getByRole("button", { name: "Onayla ve gönder…" }).click();
  const confirm = dialog(page, "Onayla ve gönder");
  await expect(confirm).toContainText("4 kişi, her biri ayrı bir gönderim");
  await expect(confirm).toContainText("Ali Can, Zeynep Kaya, Mert Demir, ece@ornek.com");
  await confirm.getByRole("button", { name: "Onayla ve gönder" }).click();

  await expect(notice(page, "Onaylandı")).toBeVisible();
  await expect(decision(page)).toContainText("Onaylandı ve gönderildi");
  await expect(decision(page)).toContainText("Her kişiye ayrı bir gönderim açıldı: 4 gönderim.");
  await expect(decision(page).getByRole("link", { name: "Gönderimleri gör" })).toHaveAttribute("href", "#recipients");
  const sends = skynotify.approval(id).task_ids;
  expect(sends).toHaveLength(4);
  expect(skynotify.approvalRequests().map((request) => request.path)).toEqual([`/mail_approvals/${id}/approve`]);
  const links = people(page).getByRole("link");
  await expect(links).toHaveCount(4);
  for (const [index, send] of sends.entries()) {
    await expect(links.nth(index)).toHaveAttribute("href", linkTo(`/mail-tasks/show/${send}`));
  }
  await expect(people(page).getByRole("link", { name: "ece@ornek.com: gönderimi gör" })).toHaveAttribute("href", linkTo(`/mail-tasks/show/${sends[3]}`));
  await expect(page.getByRole("list").filter({ hasText: "onayladı; gönderildi" }).getByRole("link", { name: "Gönderimleri gör" })).toHaveAttribute(
    "href",
    "#recipients",
  );

  // Each person's send is a send to them alone.
  await links.nth(1).click();
  await expect(page).toHaveURL(`/mail-tasks/show/${sends[1]}`);
  await expect(page.getByText("zeynep@ornek.com").first()).toBeVisible();
});

test("resubmitting a request to several people, and starting a new one from it, carries every person", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const free = freeBasic(skynotify);
  const rejected = skynotify.addApproval({
    templateId: free.id,
    recipients: PARTICIPANTS,
    variables: SUBMITTED,
    submitter: MEMBER,
    state: "rejected",
    decided: { kind: "rejected", actor: APPROVER, note: "Tarih yanlış." },
  });
  const expired = skynotify.addApproval({
    templateId: free.id,
    recipients: PARTICIPANTS,
    variables: SUBMITTED,
    submitter: MEMBER,
    submittedAgo: 8 * 24 * 3600_000,
    deadlineIn: -24 * 3600_000,
  });
  const asSubmitted = PARTICIPANTS.map(({ full_name, email }) => ({ email, full_name }));

  await page.goto(`/mail-approvals/show/${rejected}`);
  await decision(page).getByRole("button", { name: "Düzenleyip yeniden sun" }).click();
  await expect(page.getByText(/^Kime:\s*Kişiler\s*3 kişi$/)).toBeVisible();
  await changeAudience(page);
  await expect(page.getByRole("radio", { name: "Kişiler", exact: true })).toBeChecked();
  for (const [index, person] of PARTICIPANTS.entries()) {
    await expect(page.getByLabel(`${index + 1}. kişinin adı soyadı`)).toHaveValue(person.full_name);
    await expect(page.getByLabel(`${index + 1}. kişinin e-posta adresi`)).toHaveValue(person.email);
  }
  await next(page);
  await next(page);
  await page.getByRole("button", { name: "Yeniden onaya sun…" }).click();
  await expect(dialog(page, "Yeniden onaya sun")).toContainText("3 kişi, her biri ayrı bir gönderim");
  await dialog(page, "Yeniden onaya sun").getByRole("button", { name: "Yeniden onaya sun" }).click();
  await expect(page).toHaveURL(`/mail-approvals/show/${rejected}`);
  await expect(notice(page, "Yeniden onaya sunuldu")).toContainText("3 kişiye");
  const resubmit = skynotify.approvalRequests().at(-1)!;
  expect([resubmit.path, resubmit.body]).toEqual([
    `/mail_approvals/${rejected}/resubmit`,
    { template_id: free.id, recipients: asSubmitted, body_variables: SUBMITTED },
  ]);

  await page.goto(`/mail-approvals/show/${expired}`);
  await decision(page).getByRole("button", { name: "Aynı değerlerle yeni gönderim" }).click();
  await changeAudience(page);
  await expect(page.getByLabel("3. kişinin e-posta adresi")).toHaveValue("mert@ornek.com");
  await next(page);
  await next(page);
  await page.getByRole("button", { name: "Onaya sun…" }).click();
  await dialog(page, "Onaya sun").getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  const copy = skynotify.approvalRequests().at(-1)!;
  expect([copy.path, copy.body]).toEqual(["/mail_approvals", { template_id: free.id, recipients: asSubmitted, body_variables: SUBMITTED }]);
});

test("a request to one person reads as one, and approving it opens one send", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id: templateId } = reminder(skynotify);
  const id = skynotify.addApproval({
    templateId,
    recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }],
    variables: { EventName: "GECEKODU", DetailsUrl: "" },
    submitter: MEMBER,
  });

  await page.goto("/mail-approvals");
  await expect(page.getByRole("row").filter({ hasText: "Etkinlik hatırlatması" })).toContainText("Ali Can");
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(fact(page, "Kime")).toHaveText(/^Ali Can\s*ali@ornek.com$/);
  await expect(page.getByText("Önizleme Ali Can <ali@ornek.com> için.")).toBeVisible();
  await decision(page).getByRole("button", { name: "Onayla ve gönder…" }).click();
  await expect(dialog(page, "Onayla ve gönder")).toContainText("Ali Can <ali@ornek.com>");
  await dialog(page, "Onayla ve gönder").getByRole("button", { name: "Onayla ve gönder" }).click();
  await expect(decision(page).getByRole("link", { name: "Gönderimi gör" })).toHaveAttribute("href", /\/mail-tasks\/show\/b1c2d3e4-/);
});

// A team leader composes and submits for approval but does not read the
// send list: their menu is their own requests, where the home screen leads
// them, and the templates they read; a new send is in the top bar.
test("one who may compose but not read the sends lands on their own requests, with a new send at hand", async ({ page, skynotify, signIn, place }) => {
  await signIn("member");
  submitted(skynotify);

  await page.goto("/");
  await expect(page).toHaveURL("/mail-approvals");
  await expect(page.getByText("Bu sayfayı görme yetkin yok")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Yeni gönderim" })).toBeVisible();
  // On the site the top bar's button; the panel's top bar is its own, so the module has it first in its menu
  await expect(menu(page).getByRole("link", { name: "Yeni gönderim" })).toHaveCount(place === "panel" ? 1 : 0);
  await expect(menu(page).getByRole("link", { name: "Onaya sunduklarım" })).toHaveAttribute("aria-current", "page");
  await expect(menu(page).getByRole("link", { name: "Şablonlar" })).toBeVisible();
  for (const name of ["Özet", "Gönderimler"]) await expect(menu(page).getByRole("link", { name })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Onaya sunduklarım" })).toBeVisible();
  await expect(page.getByRole("link", { name: SUBMITTED.Subject }).first()).toBeVisible();
  await page.getByRole("button", { name: "Yeni gönderim" }).click();
  await expect(page).toHaveURL("/mail-tasks/create");
});

test("on the icon rail Onaylar still says how many requests wait", async ({ page, skynotify, signIn, place }) => {
  test.skip(place === "panel", "the sidebar is the panel's");
  await signIn("approver");
  submitted(skynotify);

  await page.goto("/");
  await expect(menu(page).getByRole("link", { name: "Onaylar (1 bekleyen)" })).toBeVisible();
  await page.keyboard.press("Control+b");
  await expect(menu(page).getByRole("link", { name: "Onaylar (1 bekleyen)", exact: true })).toBeVisible();
});

test("an approver finds a pending request in the menu and the list, and approves it as it is", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = submitted(skynotify);

  await page.goto("/");
  await expect(menu(page).getByRole("link", { name: /^Onaylar/ })).toContainText("1");
  await menu(page).getByRole("link", { name: /^Onaylar/ }).click();
  await expect(page.getByRole("heading", { name: "Onaylar" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Kararını bekleyen/ })).toHaveAttribute("aria-pressed", "true");
  const row = page.getByRole("row").filter({ hasText: "Serbest Gönderim" });
  await expect(row).toContainText(MEMBER.name);
  await expect(row).toContainText("GECEKODU katılımcıları");
  await expect(row).toContainText("6 gün");
  await expect(row).toContainText("Onay bekliyor");
  await row.getByRole("link", { name: SUBMITTED.Subject }).click();

  await expect(page).toHaveURL(`/mail-approvals/show/${id}`);
  await expect(decision(page)).toContainText("Kararını bekliyor");
  await expect(decision(page)).toContainText("6 gün kaldı");

  // The approval mail's PreviewUrl lands on the preview, focus and all.
  await page.goto(`/mail-approvals/show/${id}#preview`);
  await expect(page.getByRole("region", { name: "Önizleme" })).toBeFocused();
  await expect(preview(page, "İsteğin önizlemesi").locator(".t-body")).toHaveText("Başvurular 5 Nisan'a kadar açık.");
  await expect(page.getByText("listedeki herkes kendi adıyla alır")).toBeVisible();

  await decision(page).getByRole("button", { name: "Onayla ve gönder…" }).click();
  const confirm = dialog(page, "Onayla ve gönder");
  await expect(confirm).toContainText("“GECEKODU katılımcıları” listesi (3 kişi)");
  await confirm.getByRole("button", { name: "Onayla ve gönder" }).click();

  await expect(notice(page, "Onaylandı")).toHaveText("Onaylandı: gönderime alındı.");
  await expect(decision(page)).toContainText("Onaylandı ve gönderildi");
  await expect(decision(page).getByRole("link", { name: "Gönderimi gör" })).toHaveAttribute("href", /\/mail-tasks\/show\/b1c2d3e4-/);
  await expect(page.getByRole("list").filter({ hasText: "onayladı; gönderildi" })).toContainText("Zeynep Arslan onayladı; gönderildi");
  await expect(menu(page).getByRole("link", { name: "Onaylar", exact: true })).toBeVisible();

  const request = skynotify.approvalRequests().at(-1)!;
  expect([request.path, request.body]).toEqual([`/mail_approvals/${id}/approve`, null]);
  expect(skynotify.approval(id).body_variables).toEqual(SUBMITTED);
  expect(skynotify.approval(id).task_ids).toEqual([expect.stringMatching(/^b1c2d3e4-/)]);
});

test("an approver edits a request and returns it; the submitter sees the edit beside their own and accepts it", async ({ page, skynotify, signIn, context }) => {
  await signIn("approver");
  const { id } = submitted(skynotify);

  await page.goto(`/mail-approvals/show/${id}`);
  await decision(page).getByRole("button", { name: "Düzenle" }).click();
  await expect(page.getByLabel("Konu")).toHaveValue("GECEKODU başvuruları açıldı");
  await expect(body(page)).toContainText("Başvurular 5 Nisan'a kadar açık.");

  // Nothing changed: there is nothing to return.
  await decision(page).getByRole("button", { name: "İsteyene geri gönder…" }).click();
  await expect(page.getByText("Hiçbir alanı değiştirmedin")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByLabel("Konu").fill("GECEKODU 2026 başvuruları açıldı");
  await decision(page).getByRole("button", { name: "İsteyene geri gönder…" }).click();
  const confirm = dialog(page, "İsteyene geri gönder");
  const changed = confirm.getByRole("row").filter({ hasText: "Konu" });
  await expect(changed).toContainText("GECEKODU başvuruları açıldı");
  await expect(changed).toContainText("GECEKODU 2026 başvuruları açıldı");
  await expect(confirm.getByRole("region", { name: "Sunulan" })).toContainText("GECEKODU başvuruları açıldı");
  await expect(confirm.getByRole("region", { name: "Düzenlenmiş" })).toContainText("GECEKODU 2026 başvuruları açıldı");
  await expect(preview(page, "Düzenlenmiş").locator(".t-body")).toHaveText("Başvurular 5 Nisan'a kadar açık.");
  await confirm.getByLabel("İsteyene not (isteğe bağlı)").fill("Yılı ekledim.");
  await confirm.getByRole("button", { name: "İsteyene geri gönder" }).click();

  await expect(notice(page, "İsteyene geri gönderildi")).toBeVisible();
  await expect(decision(page)).toContainText("İsteyenin kararı bekleniyor");
  const returned = skynotify.approvalRequests().at(-1)!;
  expect([returned.path, returned.body]).toEqual([
    `/mail_approvals/${id}/return`,
    { body_variables: { ...SUBMITTED, Subject: "GECEKODU 2026 başvuruları açıldı" }, note: "Yılı ekledim." },
  ]);

  await context.clearCookies();
  await signIn("member");
  await page.goto("/mail-approvals");
  await page.getByRole("button", { name: /^Kararını bekleyen/ }).click();
  await expect(page).toHaveURL("/mail-approvals?state=returned");
  await page.getByRole("row").filter({ hasText: "İsteyene döndü" }).getByRole("link", { name: "GECEKODU 2026 başvuruları açıldı" }).click();

  await expect(decision(page)).toContainText("Zeynep Arslan düzenleyip sana geri gönderdi");
  await expect(decision(page)).toContainText("Onaycının notu: “Yılı ekledim.”");
  const theirs = decision(page).getByRole("row").filter({ hasText: "Konu" });
  await expect(theirs).toContainText("GECEKODU başvuruları açıldı");
  await expect(theirs).toContainText("GECEKODU 2026 başvuruları açıldı");
  await expect(decision(page).getByRole("region", { name: "Senin sunduğun" })).toContainText("GECEKODU başvuruları açıldı");
  await expect(decision(page).getByRole("region", { name: "Onaycının düzenlemesi" })).toContainText("GECEKODU 2026 başvuruları açıldı");

  await decision(page).getByRole("button", { name: "Kabul et ve gönder…" }).click();
  await dialog(page, "Kabul et ve gönder").getByRole("button", { name: "Kabul et ve gönder" }).click();
  await expect(notice(page, "Düzenlemeyi kabul ettin")).toHaveText("Düzenlemeyi kabul ettin: gönderime alındı.");
  await expect(decision(page)).toContainText("Onaylandı ve gönderildi");
  // The member reads no sends: there is no link to one.
  await expect(decision(page).getByRole("link", { name: "Gönderimi gör" })).toHaveCount(0);
  const history = page.getByRole("list").filter({ hasText: "alanları düzenledi" });
  await expect(history).toContainText("Konu: “GECEKODU başvuruları açıldı” → “GECEKODU 2026 başvuruları açıldı”");
  await expect(history).toContainText(`${MEMBER.name} düzenlemeyi kabul etti; gönderildi`);
  expect(skynotify.approvalRequests().at(-1)!.path).toBe(`/mail_approvals/${id}/accept`);
  expect(skynotify.approval(id).state).toBe("approved");
});

test("a rejection takes a reason, which the submitter reads before editing and resubmitting", async ({ page, skynotify, signIn, context }) => {
  await signIn("approver");
  const { id, free, listId } = submitted(skynotify);

  await page.goto(`/mail-approvals/show/${id}`);
  await decision(page).getByRole("button", { name: "Reddet…" }).click();
  const reject = dialog(page, "Reddet");
  await reject.getByRole("button", { name: "Reddet" }).click();
  await expect(reject.getByText("Gerekçe yaz: isteyen bunu görecek.")).toBeVisible();
  expect(skynotify.approvalRequests()).toEqual([]);
  await reject.getByLabel("Ret gerekçesi").fill("Tarih yanlış: son gün 7 Nisan.");
  await reject.getByRole("button", { name: "Reddet" }).click();
  await expect(notice(page, "Reddedildi")).toBeVisible();
  await expect(decision(page)).toContainText("Zeynep Arslan: “Tarih yanlış: son gün 7 Nisan.”");
  expect(skynotify.approvalRequests().at(-1)!.body).toEqual({ reason: "Tarih yanlış: son gün 7 Nisan." });

  await context.clearCookies();
  await signIn("member");
  await page.goto("/mail-approvals?state=rejected");
  await expect(page.getByRole("row").filter({ hasText: "Reddedildi" })).toContainText("“Tarih yanlış: son gün 7 Nisan.”");
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(decision(page)).toContainText("İsteğin reddedildi");
  await decision(page).getByRole("button", { name: "Düzenleyip yeniden sun" }).click();

  await expect(page).toHaveURL(`/mail-approvals/edit/${id}`);
  await expect(page.getByRole("heading", { name: "İsteği yeniden sun" })).toBeVisible();
  await expect(page.getByText("Gerekçe: Tarih yanlış: son gün 7 Nisan.")).toBeVisible();
  await expect(page.getByLabel("Konu")).toHaveValue("GECEKODU başvuruları açıldı");
  await changeAudience(page);
  await expect(listRadio(page, "GECEKODU katılımcıları")).toBeChecked();
  await next(page);
  await expect(body(page)).toContainText("Başvurular 5 Nisan'a kadar açık.");
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Başvurular 7 Nisan'a kadar açık.");
  await next(page);
  await page.getByRole("button", { name: "Yeniden onaya sun…" }).click();
  await dialog(page, "Yeniden onaya sun").getByRole("button", { name: "Yeniden onaya sun" }).click();

  await expect(page).toHaveURL(`/mail-approvals/show/${id}`);
  await expect(notice(page, "Yeniden onaya sunuldu")).toContainText("7 günlük süre yeniden başladı.");
  await expect(page.getByText("Onay bekliyor", { exact: true })).toBeVisible();
  await expect(page.getByRole("list").filter({ hasText: "yeniden onaya sundu" })).toContainText("Gövde: “Başvurular 5 Nisan'a kadar açık.” → “Başvurular 7 Nisan'a kadar açık.”");
  const resubmit = skynotify.approvalRequests().at(-1)!;
  expect([resubmit.path, resubmit.body]).toEqual([
    `/mail_approvals/${id}/resubmit`,
    { template_id: free.id, mail_list_id: listId, body_variables: { ...SUBMITTED, BodyHtml: "<p>Başvurular 7 Nisan&#39;a kadar açık.</p>" } },
  ]);
});

test("an expired request offers no action, and its submitter starts a new one from it", async ({ page, skynotify, signIn, context }) => {
  await signIn("approver");
  const { id, free, listId } = submitted(skynotify, { submittedAgo: 8 * 24 * 3600_000, deadlineIn: -24 * 3600_000 });

  await page.goto("/mail-approvals");
  await expect(page.getByText("Kararını bekleyen istek yok.").filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Tümü" }).click();
  await expect(page).toHaveURL("/mail-approvals?state=all");
  await page.getByRole("row").filter({ hasText: "Süresi doldu" }).getByRole("link", { name: SUBMITTED.Subject }).click();

  await expect(decision(page)).toContainText("7 gün içinde karar verilmedi; gönderilmedi.");
  await expect(decision(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Onayla|Düzenle|Reddet/ })).toHaveCount(0);

  await context.clearCookies();
  await signIn("member");
  await page.goto(`/mail-approvals/show/${id}`);
  await expect(decision(page).getByRole("button")).toHaveCount(1);
  await decision(page).getByRole("button", { name: "Aynı değerlerle yeni gönderim" }).click();
  await expect(page).toHaveURL(`/mail-tasks/create?from_approval=${id}`);
  await expect(page.getByText("“Serbest Gönderim” isteğinin değerleriyle dolduruldu")).toBeVisible();
  await expect(page.getByLabel("Konu")).toHaveValue("GECEKODU başvuruları açıldı");
  await next(page);
  await page.getByRole("button", { name: "Onaya sun…" }).click();
  await dialog(page, "Onaya sun").getByRole("button", { name: "Onaya sun", exact: true }).click();
  await expect(page).toHaveURL(/\/mail-approvals\/show\//);
  expect(page.url()).not.toContain(id);
  const request = skynotify.approvalRequests().at(-1)!;
  expect([request.path, request.body]).toEqual(["/mail_approvals", { template_id: free.id, mail_list_id: listId, body_variables: SUBMITTED }]);
});

test("a template published again since the request is explained, and only rejecting is offered", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id, free } = submitted(skynotify);

  await page.goto(`/mail-approvals/show/${id}`);
  await expect(decision(page).getByRole("button", { name: "Onayla ve gönder…" })).toBeVisible();
  // Published behind the page's back: the approval is refused and said why.
  skynotify.publishAs(free.id, OTHER_OPERATOR, { subject: "{{.Subject}} (yeni)" });
  await decision(page).getByRole("button", { name: "Onayla ve gönder…" }).click();
  await dialog(page, "Onayla ve gönder").getByRole("button", { name: "Onayla ve gönder" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "yeni sürümü" })).toHaveText(
    "Bu istek sunulduktan sonra şablonun yeni sürümü yayımlandı; olduğu gibi gönderilemez. Reddet; isteyen yeni sürümle yeniden sunabilir.",
  );
  await expect(decision(page)).toContainText("“Serbest Gönderim” şablonunun yeni sürümü yayımlandı; bu istek olduğu gibi gönderilemez.");
  await expect(decision(page).getByRole("button", { name: "Onayla ve gönder…" })).toHaveCount(0);
  await expect(decision(page).getByRole("button", { name: "Düzenle" })).toHaveCount(0);
  await expect(decision(page).getByRole("button", { name: "Reddet…" })).toBeVisible();
  await expect(page.getByText("Sunulduktan sonra yeni sürümü yayımlandı")).toBeVisible();
  expect(skynotify.approval(id).state).toBe("pending");
});

test("an approval refused because someone else is acting on the request says so and reads it again, the edit kept", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { id } = submitted(skynotify);
  skynotify.refuseApproval("approve", { status: 409, body: { code: "mail_approval.busy", message: "busy" } });

  await page.goto(`/mail-approvals/show/${id}`);
  await decision(page).getByRole("button", { name: "Düzenle" }).click();
  await page.getByLabel("Konu").fill("GECEKODU 2026 başvuruları açıldı");
  await decision(page).getByRole("button", { name: "Düzenlemeyle gönder…" }).click();
  await dialog(page, "Düzenlemeyle gönder").getByRole("button", { name: "Düzenlemeyle gönder" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "başka biri" })).toHaveText(
    "Şu anda başka biri bu istek üzerinde işlem yapıyor. İstek yeniden yüklendi; son hâline bakıp tekrar dene.",
  );
  const reads = skynotify.requests.filter((request) => request.method === "GET" && request.path === `/mail_approvals/${id}`);
  expect(reads.length).toBeGreaterThan(1);
  await expect(page.getByLabel("Konu")).toHaveValue("GECEKODU 2026 başvuruları açıldı");

  await decision(page).getByRole("button", { name: "Düzenlemeyle gönder…" }).click();
  await dialog(page, "Düzenlemeyle gönder").getByRole("button", { name: "Düzenlemeyle gönder" }).click();
  await expect(notice(page, "Düzenlemeyle onaylandı")).toBeVisible();
  const approved = skynotify.approvalRequests().at(-1)!;
  expect(approved.body).toEqual({ body_variables: { ...SUBMITTED, Subject: "GECEKODU 2026 başvuruları açıldı" } });
  await expect(page.getByRole("list").filter({ hasText: "alanları düzenledi" })).toContainText(
    "Zeynep Arslan alanları düzenledi",
  );
});

test("the submitter declines a returned edit, sees the decision, and resubmits from their own values", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const edit = "GECEKODU 2026: başvurular açık";
  const { id, free, listId } = submitted(skynotify, {
    state: "returned",
    variables: { ...SUBMITTED, Subject: edit },
    deadlineIn: 6 * 24 * 3600_000,
    decided: [
      { kind: "edited", actor: APPROVER, changes: [{ field: "variable", name: "Subject", before: SUBMITTED.Subject, after: edit }] },
      { kind: "returned", actor: APPROVER, note: "Konuyu kısalttım." },
    ],
  });

  await page.goto(`/mail-approvals/show/${id}`);
  await decision(page).getByRole("button", { name: "Kabul etme…" }).click();
  const decline = dialog(page, "Düzenlemeyi kabul etme");
  await decline.getByLabel("Neden (isteğe bağlı)").fill("Konu böyle kalsın.");
  await decline.getByRole("button", { name: "Düzenlemeyi kabul etme" }).click();

  await expect(notice(page, "Düzenlemeyi kabul etmedin")).toHaveText(
    "Düzenlemeyi kabul etmedin: kendi değerlerinle yeniden sunabilirsin.",
  );
  await expect(decision(page)).toContainText("Onaycının düzenlemesini kabul etmedin");
  await expect(page.getByText("Düzenleme kabul edilmedi", { exact: true })).toBeVisible();
  const history = page.getByRole("list").filter({ hasText: "düzenlemeyi kabul etmedi" });
  await expect(history).toContainText(`${MEMBER.name} düzenlemeyi kabul etmedi`);
  await expect(history).toContainText("Not: “Konu böyle kalsın.”");
  const declined = skynotify.approvalRequests().at(-1)!;
  expect([declined.path, declined.body]).toEqual([`/mail_approvals/${id}/decline`, { note: "Konu böyle kalsın." }]);
  expect(skynotify.sendRequests()).toEqual([]);

  // An older link to one state still narrows the list, as a filter to take off.
  await page.goto("/mail-approvals?state=declined");
  await expect(page.getByRole("row").filter({ hasText: "Düzenleme kabul edilmedi" })).toHaveCount(1);
  await page.getByRole("button", { name: /Düzenlemesi kabul edilmeyen/ }).click();
  await expect(page).toHaveURL("/mail-approvals");
  await expect(page.getByRole("button", { name: "Tümü" })).toHaveAttribute("aria-pressed", "true");

  // The form starts from what the submitter sent, not the edit they refused.
  await page.goto(`/mail-approvals/show/${id}`);
  await decision(page).getByRole("button", { name: "Düzenleyip yeniden sun" }).click();
  await expect(page.getByText("Onaycının düzenlemesini kabul etmedin (“Konu böyle kalsın.”)")).toBeVisible();
  await expect(page.getByLabel("Konu")).toHaveValue(SUBMITTED.Subject);
  await next(page);
  await page.getByRole("button", { name: "Yeniden onaya sun…" }).click();
  await dialog(page, "Yeniden onaya sun").getByRole("button", { name: "Yeniden onaya sun" }).click();
  await expect(page).toHaveURL(`/mail-approvals/show/${id}`);
  const resubmit = skynotify.approvalRequests().at(-1)!;
  expect([resubmit.path, resubmit.body]).toEqual([
    `/mail_approvals/${id}/resubmit`,
    { template_id: free.id, mail_list_id: listId, body_variables: SUBMITTED },
  ]);
});

test("an approver narrows the list to the requests they submitted", async ({ page, skynotify, signIn }) => {
  await signIn("approver");
  const { free, listId } = submitted(skynotify);
  skynotify.addApproval({ templateId: free.id, listId, variables: { ...SUBMITTED, Subject: "Kendi duyurum" }, submitter: APPROVER, submittedAgo: 3600_000 });

  await page.goto("/mail-approvals");
  await expect(page.getByRole("button", { name: /^Kararını bekleyen/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("row").filter({ hasText: "Onay bekliyor" })).toHaveCount(2);
  await page.getByRole("button", { name: "İsteklerim" }).click();
  await expect(page).toHaveURL("/mail-approvals?state=all&mine=true");
  await expect(page.getByRole("row").filter({ hasText: "Onay bekliyor" })).toHaveCount(1);
  // Their own requests show when they were submitted, not who asked (spec §8.6).
  await expect(page.getByRole("row").filter({ hasText: "Kendi duyurum" })).toHaveCount(1);
  // The mock lists an approver's own only when asked with mine=true, as the API does.
  await expect(page.getByRole("row").filter({ hasText: MEMBER.name })).toHaveCount(0);
});

test("someone without an approver's role sees only their own requests", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const free = freeBasic(skynotify);
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  skynotify.addApproval({ templateId: free.id, listId, variables: SUBMITTED, submitter: MEMBER });
  const theirs = skynotify.addApproval({ templateId: free.id, listId, variables: { ...SUBMITTED, Subject: "Başkasının" }, submitter: VIEWER });

  await page.goto("/mail-approvals");
  await expect(page.getByRole("heading", { name: "Onaya sunduklarım" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Onay bekliyor" })).toHaveCount(1);
  await expect(page.getByRole("row").filter({ hasText: "Başkasının" })).toHaveCount(0);
  expect(skynotify.requests.find((request) => request.method === "GET" && request.path === "/mail_approvals")).toBeTruthy();

  await page.goto(`/mail-approvals/show/${theirs}`);
  await expect(page.getByText("İstek bulunamadı")).toBeVisible();
});

test("the submitter of an approved request reads how many it did not reach, and why no opens are shown", async ({ page, skynotify, signIn }) => {
  await signIn("member");
  const free = freeBasic(skynotify);
  const listId = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: PARTICIPANTS });
  const result = { sent: 9, skipped: 1, failed: 0, pending: 0, tracking: null };
  const request = (more: Record<string, unknown>) =>
    skynotify.addApproval({ templateId: free.id, listId, variables: SUBMITTED, submitter: MEMBER, state: "approved", decided: { kind: "approved", actor: APPROVER }, result: { ...result, ...more } });
  const small = request({ undelivered: 2, returned: 2, tracking_withheld: true });
  const older = request({});

  await page.goto(`/mail-approvals/show/${small}`);
  const outcome = page.getByRole("region", { name: "Sonuç" });
  await expect(outcome.locator("dl > div")).toHaveText(["Ulaştı7", "Ulaşmadı22 kalıcı ret", "Gönderilmedi1", "Açılma ve tıklama10 kişiden az, gösterilmiyor"]);

  await page.goto(`/mail-approvals/show/${older}`);
  await expect(outcome.locator("dl > div")).toHaveText(["Ulaştı9", "Ulaşmadı0geri dönen bilinmiyor", "Gönderilmedi1"]);
});
