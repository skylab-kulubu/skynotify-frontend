/**
 * One axe check per main screen, role and theme, against WCAG 2.2 AA (the
 * tags account-center uses), with the mock API's made-up data: a template, a
 * list, a send to it with each recipient's mail, an approval waiting on it,
 * and one blocked address.
 *
 * Left out, one place: the mail preview frames (MailPreview). They hold the
 * mail's own HTML, not the panel's, and run no script but their page's own,
 * so axe cannot enter them (the run stalls). Each frame element
 * carries its title.
 *
 * The screens are in three blocks: B, C and the last round, which adds the
 * pages the first two left out (a new list, a list's edit, a request
 * submitted again, a send to a Forms form, the gates and the missing page)
 * and the people they did not open them as (YK, ADMIN, the team leader on
 * Şablonlar, the approver who reads the sends).
 *
 * In the admin panel the same screens are checked under the panel's page,
 * with the module's own stylesheet; signing in is the panel's there.
 */
import type { Locator, Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, MEMBER, type Profile } from "./fixtures/session";
import { TEAMS } from "./ekran/veri";

const TEMPLATE = "Etkinlik hatırlatması";
const LIST = "GECEKODU katılımcıları";

function seed(skynotify: MockSkyNotify) {
  const template = skynotify.addTemplate({
    name: TEMPLATE,
    key: "event.reminder",
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>{{.EventName}} yarın.</p>",
    htmlContent: "<p>{{.EventName}} yarın.</p>",
    plainText: "{{.EventName}} yarın.",
  });
  skynotify.addNotificationType({
    key: "event.reminder",
    category: "events",
    inbox: { title: "{{.EventName}} yarın", summary: "Yerini almayı unutma.", link: "/events" },
    sample_variables: { EventName: "GECEKODU" },
  });
  const list = skynotify.addList({ name: LIST, recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }] });
  const send = skynotify.addSend({ templateId: template.id, listId: list, variables: { EventName: "GECEKODU" } });
  // News sends on, so Haberden gönder shows its form rather than its error card.
  skynotify.setNewsAvailability({ available: true, read_more: "home" });
  const approval = skynotify.addApproval({ templateId: template.id, listId: list, variables: { EventName: "GECEKODU" }, submitter: MEMBER });
  const rejected = skynotify.addApproval({
    templateId: template.id,
    listId: list,
    variables: { EventName: "GECEKODU" },
    submitter: MEMBER,
    state: "rejected",
    decided: { kind: "rejected", actor: APPROVER, note: "Tarih yanlış." },
  });
  const formSend = skynotify.addSend({
    templateId: template.id,
    recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }, { full_name: "Ali Can", email: "ali@ornek.com" }],
    variables: { EventName: "GECEKODU" },
    form: { form_source_id: "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", form_id: "3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f607", name: "GECEKODU başvuru formu", recipient_count: 2, prepared_at: "2026-11-20T08:30:00Z" },
  });
  skynotify.setSuppressions({
    rows: [
      {
        id: "s1",
        address: "kayip@ornek.com",
        reason: "bounce",
        stream: "all",
        source: "dsn",
        reason_code: "5.1.1",
        count: 2,
        first_seen: "2026-11-20T09:00:00Z",
        last_seen: "2026-11-24T09:00:00Z",
        exempt_flagged_at: null,
      },
    ],
  });
  return { template: template.id, list, send, approval, rejected, formSend };
}

type Ids = ReturnType<typeof seed>;
type Theme = "light" | "dark";

type Screen = Readonly<{
  name: string;
  /** Who opens it: each is checked; null for a page before signing in. */
  profiles: readonly (Profile | null)[];
  path: (ids: Ids) => string;
  ready: (page: Page) => Locator;
  /** A page of the site's sign-in: the admin panel has its own. */
  siteOnly?: true;
  /** Light by default; a screen whose dark theme has been gone through gives `["light", "dark"]`. */
  themes?: readonly Theme[];
  /** What the screen needs of the mock beyond the shared seed, such as the team seat's Teams. */
  before?: (skynotify: MockSkyNotify) => void;
}>;

const BOTH: readonly Theme[] = ["light", "dark"];

/** A list's first row: its rows come after the page's heading, with their own data, and fade in. */
const firstRow = (page: Page, table: string) => page.getByRole("table", { name: table }).locator('[data-slot="data-list-row"]').first();
/** A send's page is drawn once its recipients are: they load after the send. */
const sendReady = (page: Page) => firstRow(page, "Alıcılar");

const SCREENS: readonly Screen[] = [
  // --- B: gönderim, posta takibi, kişi geçmişi, engellenen adresler ---
  { name: "Gönderim", profiles: ["sender", "dk"], path: (ids) => `/mail-tasks/show/${ids.send}`, ready: sendReady, themes: BOTH },
  {
    name: "Posta takibi",
    profiles: ["sender", "dk"],
    path: (ids) => `/mail-tasks/show/${ids.send}/recipients/${ids.send}-0`,
    ready: (page) => page.getByRole("heading", { name: "Ayşe Yılmaz", level: 1 }),
    themes: BOTH,
  },
  { name: "Raporlar", profiles: ["yk", "dk"], path: () => "/reports", ready: (page) => firstRow(page, "Gönderim raporları"), themes: BOTH },
  { name: "Kişi geçmişi", profiles: ["watcher", "dk"], path: () => "/people", ready: (page) => page.getByRole("searchbox", { name: "E-posta adresi" }), themes: BOTH },
  {
    name: "Engellenen adresler",
    profiles: ["bounceKeeper", "dk"],
    path: () => "/suppressions",
    ready: (page) => page.getByRole("button", { name: "kayip@ornek.com için işlemler" }),
    themes: BOTH,
  },
  // --- B sonu ---

  // --- C: kabuk, özet, gönderimler, yeni gönderim, onaylar, şablonlar, listeler ---
  { name: "Giriş", profiles: [null], path: () => "/login", ready: (page) => page.getByRole("button", { name: "SKY LAB ile giriş yap" }), themes: ["light", "dark"], siteOnly: true },
  { name: "Ana sayfa", profiles: ["sender", "yk", "dk"], path: () => "/", ready: (page) => page.getByRole("main").getByText(TEMPLATE).first(), themes: ["light", "dark"] },
  {
    name: "Ana sayfa (kilit ve haber kartı)",
    profiles: ["approverOnly", "mailsWriteOnly", "bounceKeeper"],
    path: () => "/",
    ready: (page) => page.getByRole("main").getByText(/Gönderim yetkin yok|Haber hazırlayabilirsin/),
    themes: ["light", "dark"],
  },
  { name: "Şablonlar", profiles: ["writer", "dk"], path: () => "/templates", ready: (page) => page.getByRole("main").getByText(TEMPLATE).filter({ visible: true }).first(), themes: ["light", "dark"] },
  { name: "Şablon", profiles: ["writer", "dk"], path: (ids) => `/templates/show/${ids.template}`, ready: (page) => page.getByRole("heading", { name: TEMPLATE }), themes: ["light", "dark"] },
  { name: "Şablonu düzenle", profiles: ["writer"], path: (ids) => `/templates/edit/${ids.template}`, ready: (page) => page.getByRole("heading", { name: TEMPLATE }), themes: ["light", "dark"] },
  { name: "Yeni şablon", profiles: ["writer"], path: () => "/templates/create", ready: (page) => page.getByRole("main").getByRole("heading").first(), themes: ["light", "dark"] },
  {
    name: "Sürüm geçmişi",
    profiles: ["writer", "dk"],
    path: (ids) => `/templates/history/${ids.template}`,
    // The versions load after the template the heading needs.
    ready: (page) => firstRow(page, "Sürümler"),
    themes: ["light", "dark"],
  },
  { name: "Listeler", profiles: ["sender", "dk", "listWriter"], path: () => "/mailing-lists", ready: (page) => page.getByRole("main").getByText(LIST).first(), themes: ["light", "dark"] },
  {
    name: "Liste",
    profiles: ["sender", "dk", "listWriter"],
    path: (ids) => `/mailing-lists/show/${ids.list}`,
    ready: (page) => page.getByRole("main").getByText("ayse@ornek.com").filter({ visible: true }).first(),
    themes: ["light", "dark"],
  },
  { name: "Gönderimler", profiles: ["sender", "yk", "dk", "newsPreparer"], path: () => "/mail-tasks", ready: (page) => page.getByRole("main").getByText(TEMPLATE).first(), themes: ["light", "dark"] },
  { name: "Yeni gönderim", profiles: ["sender", "yk"], path: () => "/mail-tasks/create", ready: (page) => page.getByRole("main").getByText(LIST).first(), themes: ["light", "dark"] },
  { name: "Yeni gönderim (lider)", profiles: ["leader"], path: () => "/mail-tasks/create", ready: (page) => page.getByRole("region", { name: "Kime" }), themes: ["light", "dark"] },
  {
    // Who prepares News but composes nothing lands on the News form itself.
    name: "Haberden gönder",
    profiles: ["mailsWriteOnly"],
    path: () => "/mail-tasks/create?source=news",
    ready: (page) => page.getByRole("heading", { name: "Haberden gönder", level: 1 }),
    themes: ["light", "dark"],
  },
  {
    // Who also composes (YK) lands on the send form with Haber picked on Kime.
    name: "Haberden gönder (gönderim formunda)",
    profiles: ["yk"],
    path: () => "/mail-tasks/create?source=news",
    ready: (page) => page.getByRole("region", { name: "Kime" }).getByLabel("Haberin adresi"),
    themes: ["light", "dark"],
  },
  { name: "Onaylar", profiles: ["approver", "yk", "dk"], path: () => "/mail-approvals", ready: (page) => page.getByRole("main").getByText(TEMPLATE).first(), themes: ["light", "dark"] },
  {
    name: "Ekibime gönder",
    profiles: ["teamSeat"],
    path: () => "/mail-tasks/create",
    ready: (page) => page.getByRole("region", { name: "Kime" }),
    themes: ["light", "dark"],
    before: (skynotify) => skynotify.setTeamAudiences([...TEAMS]),
  },
  {
    name: "Onaya sunduklarım (ekip koltuğu)",
    profiles: ["teamSeat"],
    path: () => "/mail-approvals",
    ready: (page) => page.getByText("Henüz isteğin yok."),
    themes: ["light", "dark"],
    before: (skynotify) => skynotify.setTeamAudiences([...TEAMS]),
  },
  { name: "Onaya sunduklarım", profiles: ["leader"], path: () => "/mail-approvals", ready: (page) => page.getByText("Henüz isteğin yok."), themes: ["light", "dark"] },
  { name: "Onay", profiles: ["approver", "dk", "member"], path: (ids) => `/mail-approvals/show/${ids.approval}`, ready: (page) => page.getByRole("main").getByText(TEMPLATE).first(), themes: ["light", "dark"] },
  // --- C sonu ---

  // --- Son tur: eksik sayfalar ve kişiler ---
  { name: "Gönderim (YK ve ADMIN)", profiles: ["yk", "adminGroup"], path: (ids) => `/mail-tasks/show/${ids.send}`, ready: sendReady, themes: BOTH },
  {
    name: "Gönderim (Forms formunun yanıtlayanlarına)",
    profiles: ["yk", "dk"],
    path: (ids) => `/mail-tasks/show/${ids.formSend}`,
    ready: sendReady,
    themes: BOTH,
  },
  {
    name: "Posta takibi (YK)",
    profiles: ["yk"],
    path: (ids) => `/mail-tasks/show/${ids.send}/recipients/${ids.send}-0`,
    ready: (page) => page.getByRole("heading", { name: "Ayşe Yılmaz", level: 1 }),
    themes: BOTH,
  },
  { name: "Kişi geçmişi (YK)", profiles: ["yk"], path: () => "/people", ready: (page) => page.getByRole("searchbox", { name: "E-posta adresi" }), themes: BOTH },
  {
    name: "Engellenen adresler (YK ve ADMIN)",
    profiles: ["yk", "adminGroup"],
    path: () => "/suppressions",
    ready: (page) => page.getByRole("button", { name: "kayip@ornek.com için işlemler" }),
    themes: BOTH,
  },
  {
    name: "Şablonlar (lider ve onaycı)",
    profiles: ["leader", "approver"],
    path: () => "/templates",
    ready: (page) => page.getByRole("main").getByText(TEMPLATE).filter({ visible: true }).first(),
    themes: BOTH,
  },
  { name: "Şablon (lider)", profiles: ["leader"], path: (ids) => `/templates/show/${ids.template}`, ready: (page) => page.getByRole("heading", { name: TEMPLATE }), themes: BOTH },
  { name: "Listeler (YK)", profiles: ["yk"], path: () => "/mailing-lists", ready: (page) => page.getByRole("main").getByText(LIST).first(), themes: BOTH },
  { name: "Yeni liste", profiles: ["listWriter"], path: () => "/mailing-lists/create", ready: (page) => page.getByRole("heading", { name: "Yeni liste", level: 1 }), themes: BOTH },
  {
    name: "Listeyi düzenle",
    profiles: ["listWriter"],
    path: (ids) => `/mailing-lists/edit/${ids.list}`,
    ready: (page) => page.getByRole("main").getByRole("heading", { level: 1 }),
    themes: BOTH,
  },
  {
    name: "İsteği yeniden sun",
    profiles: ["member"],
    path: (ids) => `/mail-approvals/edit/${ids.rejected}`,
    ready: (page) => page.getByRole("heading", { name: "İsteği yeniden sun", level: 1 }),
    themes: BOTH,
  },
  {
    name: "Bu sayfayı görme yetkin yok",
    profiles: ["dk"],
    path: () => "/mail-tasks/create",
    ready: (page) => page.getByRole("heading", { name: "Bu sayfayı görme yetkin yok" }),
    themes: BOTH,
  },
  { name: "Erişimin yok", profiles: ["teamSeat"], path: () => "/", ready: (page) => page.getByRole("heading", { name: "Erişimin yok" }), themes: BOTH, siteOnly: true },
  { name: "Bulunamadı", profiles: ["yk"], path: () => "/olmayan-sayfa", ready: (page) => page.getByRole("main").getByRole("heading").first(), themes: BOTH },
  // --- Son tur sonu ---

  { name: "Bildirim türleri", profiles: ["writer", "dk"], path: () => "/templates/types", ready: (page) => firstRow(page, "Bildirim türleri"), themes: BOTH },
  {
    name: "Bildirim türü",
    profiles: ["writer", "dk"],
    path: () => "/templates/types/event.reminder",
    ready: (page) => page.getByTestId("inbox-preview"),
    themes: BOTH,
  },
];

/** The mock API's calls not yet answered, counted from now on. */
function openCalls(page: Page): () => number {
  const open = new Set<Request>();
  page.on("request", (request) => {
    if (request.url().startsWith(E2E_API_URL)) open.add(request);
  });
  const answered = (request: Request) => void open.delete(request);
  page.on("requestfinished", answered);
  page.on("requestfailed", answered);
  return () => open.size;
}

/**
 * Waits for the screen to come to rest before its colours are judged: every
 * API call answered and skylcn's entrance animations over (a list's rows fade
 * in after their data; a half-faded row reads as low contrast), and both
 * still so two frames on. A scene's drawing moves for ever and is not waited for.
 */
async function settled(page: Page, open: () => number) {
  await expect(async () => {
    expect(open()).toBe(0);
    const moving = await page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return document.getAnimations().filter((animation) => animation.playState === "running" && animation.effect?.getComputedTiming().endTime !== Infinity).length;
    });
    expect(moving).toBe(0);
    expect(open()).toBe(0);
  }).toPass({ intervals: [50, 100, 250] });
}

for (const screen of SCREENS) {
  const pattern = screen.path({ template: ":template", list: ":list", send: ":send", approval: ":approval", rejected: ":rejected", formSend: ":formSend" });
  for (const profile of screen.profiles) {
    for (const theme of screen.themes ?? ["light"]) {
      test(`${screen.name} (${pattern}, ${profile ?? "girişsiz"}, ${theme}) passes axe's WCAG 2.2 AA checks`, async ({ page, skynotify, signIn, place }) => {
        test.skip(place === "panel" && screen.siteOnly === true, "the panel signs people in");
        const ids = seed(skynotify);
        screen.before?.(skynotify);
        const open = openCalls(page);
        await page.emulateMedia({ colorScheme: theme });
        if (profile) await signIn(profile);
        await page.goto(screen.path(ids));
        await expect(screen.ready(page)).toBeVisible();
        await settled(page, open);
        const accessibility = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .exclude("iframe:not([data-render-sandbox])")
          .analyze();
        expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
      });
    }
  }
}
