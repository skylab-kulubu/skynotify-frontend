/**
 * Ekran görüntüleri (yeniden yazımın eski|yeni karşılaştırması): her ana
 * ekran, rolüyle, zengin taklit veriyle, açık temada; masaüstü 1440, telefon
 * 390 genişlikte. Yalnız EKRAN_DIR verilince koşar, CI'da atlanır:
 *
 *   EKRAN_DIR=/yol yarn playwright test tests/e2e/ekran --workers=1
 *   EKRAN_SADECE='^0[1-3]' …   yalnız adı eşleşen çekimler
 *
 * Eski ekranlar bir dalda, yenileri ötekinde çekilir; yanyana.cjs ikisini
 * tek PNG'de birleştirir. Yeni bir çekim SHOTS'a eklenir (bilet 00'ın
 * dosyası; ekleme orkestratöre sorulur).
 */
import type { Page } from "@playwright/test";
import { test } from "../fixtures";
import type { MockSkyNotify } from "../fixtures/mock-api";
import type { Profile } from "../fixtures/session";
import { mockSuppressions, seedEkran, TEAMS, type Ekran } from "./veri";

const DIR = process.env.EKRAN_DIR ?? "";
const ONLY = process.env.EKRAN_SADECE ? new RegExp(process.env.EKRAN_SADECE) : null;

test.skip(!DIR, "EKRAN_DIR yok");

type Shot = Readonly<{
  name: string;
  profile: Profile;
  path: (ids: Ekran) => string;
  /** Before the page opens: routes the mock does not have, a switch the screen needs. */
  before?: (page: Page, skynotify: MockSkyNotify, ids: Ekran) => Promise<void>;
  /** After it opens: a search, a click. */
  prepare?: (page: Page, ids: Ekran) => Promise<void>;
  mobile?: boolean;
}>;

/** Serbest duyuru, konusu yazılmamış. */
async function bosKonu(page: Page) {
  await page.getByRole("radio", { name: /^Serbest/ }).click();
  await page.getByLabel("Konu").fill("");
}

async function gozdenGecir(page: Page) {
  await page.getByRole("button", { name: "Devam", exact: true }).click();
  await page.getByRole("button", { name: "Gönder…", exact: true }).waitFor();
}

const testSunucusu = async (_page: Page, skynotify: MockSkyNotify) => skynotify.openTestMails({ left: 12, skips: { "eski@example.test": "suppressed" } });

/** Etkinlik hatırlatması, ayrıntı bağlantısı boş: test penceresi, istenirse sonucuyla. Eski ekranda düğme yok. */
async function testPenceresi(page: Page, gonder: boolean) {
  await page.getByRole("radio", { name: /^Şablondan/ }).click();
  await page.getByRole("group", { name: "Şablon", exact: true }).getByRole("radio", { name: /Etkinlik hatırlatması/ }).check();
  await page.getByLabel("Etkinlik adı").fill("GECEKODU 2026");
  await gozdenGecir(page);
  const opener = page.getByRole("button", { name: "Test postası…", exact: true });
  if (!(await opener.count())) return;
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Test postası" });
  await dialog.getByLabel("Adresler").fill("elif.kaya@example.test\neski@example.test");
  if (!gonder) return;
  await dialog.getByRole("button", { name: "Gönder", exact: true }).click();
  await dialog.getByRole("list", { name: "Test sonucu" }).waitFor();
}

const taslaklar = async (_page: Page, skynotify: MockSkyNotify, ids: Ekran) => {
  skynotify.writeDraft({ body_variables: { Subject: "Mentorluk çağrısı" } });
  skynotify.writeDraft({ template_id: ids.event, recipients: [{ email: "ali.can@example.test", full_name: "Ali Can" }, { email: "elif.kaya@example.test", full_name: "Elif Kaya" }], body_variables: { EventName: "GECEKODU 2026" } });
  skynotify.writeDraft({ template_id: ids.free, mail_list_id: ids.gecekodu, body_variables: { Subject: "Bahar kayıtları açıldı" } });
};

/** Konu yazılır, taslak kaydedilir; istenirse öteki sekme de yazar. Eski ekranda taslak yok. */
async function taslakYaz(page: Page, oteki?: () => void) {
  await page.getByRole("radio", { name: /^Serbest/ }).click();
  await page.getByLabel("Konu").fill("Bahar kayıtları açıldı");
  await page.waitForTimeout(3000);
  if (!oteki) return;
  oteki();
  await page.getByLabel("Konu").fill("Bahar kayıtları başladı");
  await page.waitForTimeout(3000);
}

/** Öteki sekmenin yazdığı taslak için: çekimin taklit sunucusu. */
let sunucu: MockSkyNotify | null = null;
const taslakSunucusu = async (_page: Page, skynotify: MockSkyNotify) => {
  sunucu = skynotify;
  skynotify.openDrafts();
};
const otekiSekme = () => {
  for (const { id } of sunucu?.drafted() ?? []) sunucu?.writeDraft({ body_variables: { Subject: "Bahar dönemi" } }, id);
};

const csvKayitlari = async (_page: Page, skynotify: MockSkyNotify) =>
  skynotify.recordCsvDownloads([
    { id: 4, actor: { sub: "s-ayse", name: "Ayşe Yönetici" }, kind: "suppressions", task_id: null, row_count: 18, filters: { reason: "unsubscribed" }, created_at: "2026-12-22T14:05:00Z" },
    {
      id: 3,
      actor: { sub: "s-mert", name: "Mert Yönetici" },
      kind: "sends",
      task_id: null,
      row_count: 46,
      filters: { status: "failed", kind: ["bulk"], from: "2026-10-31T21:00:00Z", before: "2026-11-30T21:00:00Z", q: true },
      created_at: "2026-12-21T09:40:00Z",
    },
    { id: 2, actor: { sub: "s-ayse", name: "Ayşe Yönetici" }, kind: "recipients", task_id: "5c0de000-0000-4000-8000-000000000001", row_count: 312, filters: {}, created_at: "2026-12-20T17:12:00Z" },
    { id: 1, actor: { sub: "00000000-0000-4000-8000-000000000000", name: "Silinmiş kullanıcı" }, kind: "sends", task_id: null, row_count: 128, filters: {}, created_at: "2026-12-18T08:30:00Z" },
  ]);

const testKayitlari = async (_page: Page, skynotify: MockSkyNotify) =>
  skynotify.recordTestMails([
    { id: 3, actor: { sub: "s-ayse", name: "Ayşe Yönetici" }, kind: "send", template_id: "t-1", template_name: "Eylül bülteni", template_version_seq: 4, recipients: 3, queued: 2, created_at: "2026-12-22T14:05:00Z" },
    { id: 2, actor: { sub: "s-mert", name: "Mert Yönetici" }, kind: "news", template_id: "t-2", template_name: "Serbest Gönderim", template_version_seq: 12, recipients: 1, queued: 1, created_at: "2026-12-21T09:40:00Z" },
    { id: 1, actor: { sub: "00000000-0000-4000-8000-000000000000", name: "Silinmiş kullanıcı" }, kind: "send", template_id: "t-3", template_name: "Etkinlik hatırlatması", template_version_seq: 7, recipients: 5, queued: 5, created_at: "2026-12-18T08:30:00Z" },
  ]);

/** Bir listeye gönderim sürerken gönderim motoru; `sakin`: kuyruk ve bütçe boş. Eski ekranda bölüm yok. */
const motor = (sakin = false) => async (_page: Page, skynotify: MockSkyNotify) =>
  skynotify.tellEngine(
    sakin
      ? {}
      : {
          lanes: { bulk: { pending: 164, processing: 10, oldest_pending_seconds: 540 }, system: { pending: 6, processing: 1, oldest_pending_seconds: 8 } },
          budget: { minute: { used: 21, limit: 25, bulk_used: 17, bulk_limit: 17 }, day: { used: 2140, limit: 9000, bulk_used: 1720, bulk_limit: 6300 } },
          paused_sends: { operator: 0, failure_rate: 1 },
          uncertain_recipients: 2,
          retryable_recipients: 14,
          schedules: { waiting: 3, next_7_days: 2, next_at: "2026-12-24T07:00:00Z" },
          last_24_hours: { throttles: 1, failure_pauses: 1, retry_requests: 0, uncertain: 2, schedules_fired: 1, schedule_failures: 1 },
        },
  );

/** Özet'in kapalı bölümünü açar; eski ekranda bölüm yok. */
async function bolumuAc(page: Page, name: string) {
  const toggle = page.getByRole("button", { name });
  if (await toggle.count()) await toggle.click();
}

const SHOTS: readonly Shot[] = [
  { name: "01-ozet-yk", profile: "yk", path: () => "/" },
  { name: "01m-ozet-yk-telefon", profile: "yk", path: () => "/", mobile: true },
  { name: "02-gonderimler-yk", profile: "yk", path: () => "/mail-tasks" },
  { name: "03-gonderim-ayrinti-alicilar", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}` },
  { name: "04-gonderim-ayrinti-takip", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}?tab=takip` },
  { name: "05-gonderim-ayrinti-icerik", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}?tab=icerik` },
  { name: "06-gonderim-ayrinti-basarisiz", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.failedSend}` },
  { name: "06m-gonderim-ayrinti-telefon", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}`, mobile: true },
  { name: "07-yeni-gonderim-yk", profile: "yk", path: () => "/mail-tasks/create" },
  { name: "08-onaylar-yk", profile: "yk", path: () => "/mail-approvals" },
  { name: "09-onay-ayrinti-bekleyen", profile: "approver", path: (ids) => `/mail-approvals/show/${ids.pendingList}` },
  { name: "10-onaya-sunduklarim-uye", profile: "member", path: () => "/mail-approvals" },
  { name: "11-onay-ayrinti-geri-gonderilen-uye", profile: "member", path: (ids) => `/mail-approvals/show/${ids.returned}` },
  {
    name: "12-kisi-gecmisi",
    profile: "yk",
    path: () => "/people",
    prepare: async (page) => {
      await page.getByRole("searchbox", { name: "E-posta adresi" }).fill("ali.can@example.test");
      await page.getByRole("button", { name: "Ara", exact: true }).click();
    },
  },
  { name: "13-sablonlar-yk", profile: "yk", path: () => "/templates" },
  { name: "13w-sablonlar-yazar", profile: "writer", path: () => "/templates" },
  { name: "13m-sablonlar-telefon", profile: "writer", path: () => "/templates", mobile: true },
  // YK has no templates:write (Keycloak gives it to /ROLLER/SKYNOTIFY-TEMPLATE-WRITE): 14 is what YK sees there, 14w the editor.
  { name: "14-sablon-duzenle", profile: "yk", path: (ids) => `/templates/edit/${ids.bulletin}` },
  { name: "14w-sablon-duzenle-yazar", profile: "writer", path: (ids) => `/templates/edit/${ids.bulletin}` },
  { name: "15-sablon-gecmis", profile: "yk", path: (ids) => `/templates/history/${ids.bulletin}` },
  { name: "16-listeler-yk", profile: "yk", path: () => "/mailing-lists" },
  { name: "17-liste-ayrinti", profile: "yk", path: (ids) => `/mailing-lists/show/${ids.gecekodu}` },
  { name: "18-engellenenler-yk", profile: "yk", path: () => "/suppressions", before: (page) => mockSuppressions(page) },
  { name: "19-ozet-dk", profile: "dk", path: () => "/" },
  { name: "19a-ozet-dk-csv-indirmeleri", profile: "dk", path: () => "/", before: csvKayitlari, prepare: (page) => bolumuAc(page, "CSV indirmeleri") },
  { name: "19am-ozet-dk-csv-indirmeleri-telefon", profile: "dk", path: () => "/", mobile: true, before: csvKayitlari, prepare: (page) => bolumuAc(page, "CSV indirmeleri") },
  { name: "19b-ozet-dk-test-postalari", profile: "dk", path: () => "/", before: testKayitlari, prepare: (page) => bolumuAc(page, "Test postaları") },
  { name: "19bm-ozet-dk-test-postalari-telefon", profile: "dk", path: () => "/", mobile: true, before: testKayitlari, prepare: (page) => bolumuAc(page, "Test postaları") },
  { name: "19c-ozet-gonderim-motoru", profile: "yk", path: () => "/", before: motor() },
  { name: "19cm-ozet-gonderim-motoru-telefon", profile: "yk", path: () => "/", mobile: true, before: motor() },
  { name: "19d-ozet-gonderim-motoru-bos", profile: "yk", path: () => "/", before: motor(true) },
  { name: "20-ozet-lider", profile: "leader", path: () => "/" },
  { name: "20a-ozet-admin", profile: "adminGroup", path: () => "/" },
  {
    name: "20e-ekibime-gonder-ekip-koltugu",
    profile: "teamSeat",
    path: () => "/mail-tasks/create",
    before: async (_page, skynotify) => skynotify.setTeamAudiences([...TEAMS]),
  },
  { name: "20em-ekibime-gonder-telefon", profile: "teamSeat", path: () => "/mail-tasks/create", mobile: true, before: async (_page, skynotify) => skynotify.setTeamAudiences([...TEAMS]) },
  { name: "21-sablon-oku-dk", profile: "dk", path: (ids) => `/templates/show/${ids.bulletin}` },
  { name: "22-yeni-gonderim-icerik", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}` },
  { name: "23-gonderim-gecmis", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}?tab=gecmis` },
  { name: "24-otomatik-postalar", profile: "yk", path: () => "/mail-tasks?kind=system" },
  { name: "25-posta-takibi", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}/recipients/${ids.trackedSend}-0` },
  { name: "25m-posta-takibi-telefon", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.trackedSend}/recipients/${ids.trackedSend}-0`, mobile: true },
  { name: "26-posta-takibi-geri-donen", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.failedSend}/recipients/${ids.failedSend}-0` },
  { name: "27-gonderim-dugmesiz", profile: "yk", path: (ids) => `/mail-tasks/show/${ids.plainSend}` },
  { name: "28-bildirim-turleri", profile: "writer", path: () => "/templates/types" },
  { name: "28m-bildirim-turleri-telefon", profile: "writer", path: () => "/templates/types", mobile: true },
  { name: "29-bildirim-turu-yazar", profile: "writer", path: () => "/templates/types/event.reminder" },
  { name: "29m-bildirim-turu-telefon", profile: "writer", path: () => "/templates/types/event.reminder", mobile: true },
  { name: "30-bildirim-turu-okuyan", profile: "yk", path: () => "/templates/types/event.ticket-created" },
  {
    name: "31-bildirim-turu-karsilastir",
    profile: "writer",
    path: () => "/templates/types/event.reminder",
    prepare: async (page) => {
      for (const n of [1, 2]) await page.getByRole("checkbox", { name: `Karşılaştırmak için seç: sürüm #${n}` }).check();
      await page.getByRole("button", { name: "Seçilenleri karşılaştır" }).click();
    },
  },
  { name: "32-yeni-gonderim-konu-bos", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, prepare: (page) => bosKonu(page) },
  {
    name: "32a-gonderim-onayi-konu-bos",
    profile: "yk",
    path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`,
    prepare: async (page) => {
      await bosKonu(page);
      await gozdenGecir(page);
      await page.getByRole("button", { name: "Gönder…", exact: true }).click();
    },
  },
  { name: "33-gozden-gecir-test-postasi", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, before: testSunucusu, prepare: (page) => testPenceresi(page, false) },
  { name: "33a-test-postasi-sonuc", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, before: testSunucusu, prepare: (page) => testPenceresi(page, true) },
  { name: "33m-test-postasi-telefon", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, mobile: true, before: testSunucusu, prepare: (page) => testPenceresi(page, true) },
  { name: "34-gonderimler-taslaklar-dugmesi", profile: "yk", path: () => "/mail-tasks", before: taslaklar },
  { name: "34a-taslaklar", profile: "yk", path: () => "/mail-tasks/drafts", before: taslaklar },
  { name: "34m-taslaklar-telefon", profile: "yk", path: () => "/mail-tasks/drafts", mobile: true, before: taslaklar },
  { name: "35-yeni-gonderim-taslak-kaydedildi", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, before: taslakSunucusu, prepare: (page) => taslakYaz(page) },
  { name: "35m-yeni-gonderim-taslak-kaydedildi-telefon", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, mobile: true, before: taslakSunucusu, prepare: (page) => taslakYaz(page) },
  { name: "36-taslak-baska-sekmede-degisti", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, before: taslakSunucusu, prepare: (page) => taslakYaz(page, otekiSekme) },
  { name: "36m-taslak-baska-sekmede-degisti-telefon", profile: "yk", path: (ids) => `/mail-tasks/create?mail_list_id=${ids.gecekodu}`, mobile: true, before: taslakSunucusu, prepare: (page) => taslakYaz(page, otekiSekme) },
  {
    name: "03x-gonderim-satir-acik",
    profile: "yk",
    path: (ids) => `/mail-tasks/show/${ids.trackedSend}`,
    prepare: async (page) => {
      // Eski arayüz: satırın › açılımı (Posta takibinin eskideki karşılığı).
      const expander = page.getByRole("button", { name: /Ali Can/ }).first();
      if (await expander.count()) await expander.click();
    },
  },
];

for (const shot of SHOTS) {
  test(shot.name, async ({ page, skynotify, signIn }) => {
    test.skip(Boolean(ONLY && !ONLY.test(shot.name)), "seçilmedi");
    test.setTimeout(120_000);
    await page.setViewportSize(shot.mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(shot.profile);
    const ids = seedEkran(skynotify);
    if (shot.before) await shot.before(page, skynotify, ids);
    await page.goto(shot.path(ids));
    await page.waitForLoadState("networkidle");
    if (shot.prepare) {
      await shot.prepare(page, ids);
      await page.waitForLoadState("networkidle");
    }
    await page.waitForTimeout(1500);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    // The shell scrolls inside its content panel: grow the window to the tallest scroller, so the shot holds the whole page.
    const tallest = await page.evaluate(() =>
      Math.max(
        document.documentElement.scrollHeight,
        ...Array.from(document.querySelectorAll<HTMLElement>("*"))
          .filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight)
          .map((el) => el.scrollHeight + el.getBoundingClientRect().top + 40),
      ),
    );
    const width = shot.mobile ? 390 : 1440;
    await page.setViewportSize({ width, height: Math.min(Math.max(shot.mobile ? 844 : 900, Math.ceil(tallest)), 4200) });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${DIR}/${shot.name}.png`, fullPage: true });
  });
}
