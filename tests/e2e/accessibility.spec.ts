/**
 * One axe check per main screen, against WCAG 2.2 AA (the tags
 * account-center uses), with the mock API's made-up data: a template, a
 * list, a send to it and an approval waiting on it.
 *
 * Left out, one place: the mail preview frames (MailPreview, `sandbox=""`).
 * They hold the mail's own HTML, not the panel's, and their sandbox runs no
 * script, so axe cannot enter them (the run stalls). Each frame element
 * carries its title.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_API_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { MEMBER, type Profile } from "./fixtures/session";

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
  const list = skynotify.addList({ name: LIST, recipients: [{ full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" }] });
  const send = skynotify.addSend({ templateId: template.id, listId: list, variables: { EventName: "GECEKODU" } });
  const approval = skynotify.addApproval({ templateId: template.id, listId: list, variables: { EventName: "GECEKODU" }, submitter: MEMBER });
  return { template: template.id, list, send, approval };
}

type Ids = ReturnType<typeof seed>;

/** Engellenen adresler reads routes the mock does not answer: one bounce. */
async function mockSuppressions(page: Page) {
  await page.route(`${E2E_API_URL}/suppressions**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/suppressions/bounces")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ days: 30, sent: 0, hard: 0, soft: 0, delay: 0, hard_rate: 0, reader: [] }) });
    }
    const bounce = {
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
    };
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "X-Total-Count": "1" }, body: JSON.stringify([bounce]) });
  });
}

const SCREENS: { name: string; profile: Profile | null; path: (ids: Ids) => string; ready: (page: Page) => Locator }[] = [
  { name: "Giriş", profile: null, path: () => "/login", ready: (page) => page.getByRole("button", { name: "SKY LAB ile giriş yap" }) },
  { name: "Ana sayfa", profile: "sender", path: () => "/", ready: (page) => page.getByRole("main").getByText(TEMPLATE).first() },
  { name: "Şablonlar", profile: "writer", path: () => "/templates", ready: (page) => page.getByRole("main").getByText(TEMPLATE).filter({ visible: true }).first() },
  { name: "Şablon", profile: "writer", path: (ids) => `/templates/show/${ids.template}`, ready: (page) => page.getByRole("heading", { name: TEMPLATE }) },
  { name: "Şablonu düzenle", profile: "writer", path: (ids) => `/templates/edit/${ids.template}`, ready: (page) => page.getByRole("heading", { name: TEMPLATE }) },
  { name: "Yeni şablon", profile: "writer", path: () => "/templates/create", ready: (page) => page.getByRole("main").getByRole("heading").first() },
  {
    name: "Sürüm geçmişi",
    profile: "writer",
    path: (ids) => `/templates/history/${ids.template}`,
    ready: (page) => page.getByRole("heading", { name: "Sürüm geçmişi", level: 1 }),
  },
  { name: "Listeler", profile: "sender", path: () => "/mailing-lists", ready: (page) => page.getByRole("main").getByText(LIST).first() },
  { name: "Liste", profile: "sender", path: (ids) => `/mailing-lists/show/${ids.list}`, ready: (page) => page.getByRole("main").getByText("ayse@ornek.com").filter({ visible: true }).first() },
  { name: "Gönderimler", profile: "sender", path: () => "/mail-tasks", ready: (page) => page.getByRole("main").getByText(TEMPLATE).first() },
  { name: "Yeni gönderim", profile: "sender", path: () => "/mail-tasks/create", ready: (page) => page.getByRole("main").getByText(LIST).first() },
  { name: "Gönderim", profile: "sender", path: (ids) => `/mail-tasks/show/${ids.send}`, ready: (page) => page.getByRole("heading", { name: TEMPLATE }) },
  { name: "Onaylar", profile: "approver", path: () => "/mail-approvals", ready: (page) => page.getByRole("main").getByText(TEMPLATE).first() },
  { name: "Onay", profile: "approver", path: (ids) => `/mail-approvals/show/${ids.approval}`, ready: (page) => page.getByRole("main").getByText(TEMPLATE).first() },
  { name: "Kişi geçmişi", profile: "watcher", path: () => "/people", ready: (page) => page.getByRole("searchbox", { name: "E-posta adresi" }) },
  {
    name: "Engellenen adresler",
    profile: "bounceKeeper",
    path: () => "/suppressions",
    ready: (page) => page.getByRole("button", { name: "kayip@ornek.com engelini kaldır" }),
  },
];

for (const screen of SCREENS) {
  const pattern = screen.path({ template: ":template", list: ":list", send: ":send", approval: ":approval" });

  test(`${screen.name} (${pattern}) passes axe's WCAG 2.2 AA checks`, async ({ page, skynotify, signIn }) => {
    const ids = seed(skynotify);
    await mockSuppressions(page);
    if (screen.profile) await signIn(screen.profile);
    await page.goto(screen.path(ids));
    await expect(screen.ready(page)).toBeVisible();
    // Colours are judged once skylcn's entrance animations have settled.
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    const accessibility = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .exclude('iframe[sandbox=""]')
      .analyze();
    expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
  });
}
