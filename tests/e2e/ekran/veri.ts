/**
 * Ekran görüntüleri için zengin taklit veri (yeniden yazım, eski|yeni
 * karşılaştırması). Bütün kişiler uydurmadır; adresler example.test.
 */
import type { Page } from "@playwright/test";
import { E2E_API_URL } from "../fixtures/env";
import type { MockSkyNotify, TrackingFixture } from "../fixtures/mock-api";
import { APPROVER, MEMBER, VIEWER } from "../fixtures/session";

const people = (names: string[]) =>
  names.map((full_name) => ({
    full_name,
    email: `${full_name
      .toLocaleLowerCase("tr-TR")
      .replace(/ç/g, "c")
      .replace(/ğ/g, "g")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ş/g, "s")
      .replace(/ü/g, "u")
      .replace(/\s+/g, ".")}@example.test`,
  }));

const GECEKODU = people([
  "Ali Can", "Zeynep Kaya", "Mert Demir", "Ece Ak", "Burak Şahin", "Elif Yıldız", "Can Öztürk", "Selin Aydın",
  "Emre Koç", "Deniz Arslan", "Merve Çelik", "Oğuz Kara",
]);
const YK = people(["Ayşe Yılmaz", "Kerem Polat", "İpek Tan", "Hakan Er", "Naz Uçar"]);

const SUBMITTED = {
  Subject: "GECEKODU başvuruları açıldı",
  Heading: "Başvurular açık",
  BodyHtml: "<p>Başvurular <strong>5 Nisan</strong>&#39;a kadar açık. Formu doldurman yeterli.</p>",
  CtaUrl: "https://forms.example.test/gecekodu",
  CtaLabel: "Başvur",
};

export type Ekran = Readonly<{
  bulletin: string;
  event: string;
  free: string;
  loginCode: string;
  archivedTemplate: string;
  gecekodu: string;
  ykGroup: string;
  archivedList: string;
  trackedSend: string;
  plainSend: string;
  failedSend: string;
  queuedSend: string;
  pendingList: string;
  pendingPeople: string;
  returned: string;
  rejected: string;
  approved: string;
}>;

const day = (d: number, h = 9) => new Date(Date.UTC(2026, 8, d, h, 15)).toISOString();

/** The Teams a team seat leads (GET /me/team_audiences, setTeamAudiences): a Team and one Sub-team. */
export const TEAMS = [
  {
    id: "7a1c2e3f-0000-4000-8000-000000000001",
    path: "/EKIPLER/ALGOLAB",
    code: "ALGOLAB",
    display_name: { tr: "AlgoLab" },
    parent_id: null,
    depth: 0,
    category: "team:7a1c2e3f-0000-4000-8000-000000000001:duyuru",
    recipient_count: 42,
  },
  {
    id: "7a1c2e3f-0000-4000-8000-000000000002",
    path: "/EKIPLER/ALGOLAB/YARISMA",
    code: "YARISMA",
    display_name: { tr: "Yarışma ekibi" },
    parent_id: "7a1c2e3f-0000-4000-8000-000000000001",
    depth: 1,
    category: "team:7a1c2e3f-0000-4000-8000-000000000002:duyuru",
    recipient_count: 12,
  },
] as const;

const TRACKING: TrackingFixture = {
  summary: {
    retained: false,
    report: {
      tracked_recipients: 11,
      untracked_by_reason: { no_account: 1 },
      unique_opens: 8,
      unique_likely_human_opens: 6,
      automated_only_recipients: 2,
      unique_clickers: 3,
      // B-2 (önerilen): her izlenen bağlantının postadaki yazısı, hedefi ve rolü.
      clicks_by_link: [
        { id: 11, position: 0, clicks: 5, unique_clickers: 3, url: "https://yildizskylab.com/haber/eylul-bulteni", label: "Haberi oku", label_source: "text", role: "content" },
        { id: 12, position: 1, clicks: 1, unique_clickers: 1, url: "https://yildizskylab.com/etkinlik/gecekodu?ref=bulten", label: "Etkinlik sayfası", label_source: "text", role: "content" },
        { id: 13, position: 2, clicks: 2, unique_clickers: 2, url: "https://yildizskylab.com/haber/eylul-bulteni", label: "Kapak görseli", label_source: "alt", role: "content" },
      ],
      series: [
        { at: "2026-09-20T09:00:00Z", interval: "hour", likely_human_opens: 3, automated_opens: 2, likely_human_clicks: 2, automated_clicks: 0 },
        { at: "2026-09-20T10:00:00Z", interval: "hour", likely_human_opens: 2, automated_opens: 0, likely_human_clicks: 3, automated_clicks: 0 },
        { at: "2026-09-21T00:00:00Z", interval: "day", likely_human_opens: 1, automated_opens: 0, likely_human_clicks: 1, automated_clicks: 0 },
      ],
    },
  },
  recipients: GECEKODU.map((p, i) => ({
    id: `q-${p.email}`,
    recipient_sub: null,
    recipient_full_name: p.full_name,
    recipient_email: p.email,
    tracked: i !== 11,
    tracking_skip_reason: i === 11 ? "no_account" : null,
    first_open_at: i < 8 ? "2026-09-20T09:05:00Z" : null,
    first_likely_human_open_at: i < 6 ? "2026-09-20T09:05:00Z" : null,
    likely_human_open_source: i < 6 ? "pixel" : null,
    open_count: i < 8 ? 1 + (i % 3) : 0,
    last_clicked_at: i < 3 ? "2026-09-20T10:10:00Z" : null,
    automated_only: i === 6 || i === 7,
    source_classes: i < 8 ? ["browser"] : [],
    clicked_links:
      i < 3
        ? [
            { link_id: 11, position: 0, clicks: 1 + (i % 2), last_clicked_at: "2026-09-20T10:10:00Z", url: "https://yildizskylab.com/haber/eylul-bulteni", label: "Haberi oku", role: "content" },
            ...(i === 0 ? [{ link_id: 12, position: 1, clicks: 1, last_clicked_at: "2026-09-20T10:12:00Z", url: "https://yildizskylab.com/etkinlik/gecekodu?ref=bulten", label: "Etkinlik sayfası", role: "content" }] : []),
          ]
        : [],
  })),
};

export function seedEkran(skynotify: MockSkyNotify): Ekran {
  const bulletin = skynotify.addTemplate({
    name: "Eylül bülteni",
    subject: "SKY LAB Eylül bülteni",
    mainMode: "html",
    html: "<h1>Eylül</h1><p>Merhaba {{.FullName}}, bu ay kulüpte neler oldu?</p>",
    htmlContent:
      '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px"><h1>Eylül bülteni</h1><p>Merhaba {{.FullName}}, bu ay kulüpte neler oldu?</p><p><a href="https://example.test/haber">Haberi oku</a></p></body></html>',
    plainText: "Merhaba {{.FullName}}, bu ay kulüpte neler oldu?",
  });
  const event = skynotify.addTemplate({
    name: "Etkinlik hatırlatması",
    key: "event.reminder",
    system: true,
    subject: "{{.EventName}} yarın",
    mainMode: "html",
    html: "<p>…</p>",
    htmlContent: '<p>Merhaba {{.FullName}}, {{.EventName}} yarın.</p><p><a href="{{.DetailsUrl}}">Ayrıntılar</a></p>',
    plainText: "Merhaba {{.FullName}}, {{.EventName}} yarın.",
    operatorRequired: ["EventName"],
  });
  const free = skynotify.addTemplate({
    name: "Serbest Gönderim",
    key: "free.basic",
    subject: "{{.Subject}}",
    mainMode: "jsx",
    jsx: "export default () => null;",
    htmlContent:
      '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px"><p style="display:none">{{.Subject}}</p>' +
      '{{if .Heading}}<h1>{{.Heading}}</h1>{{end}}<div class="t-body">{{safeHTML .BodyHtml}}</div>' +
      '{{if .CtaUrl}}<a href="{{.CtaUrl}}">{{if .CtaLabel}}{{.CtaLabel}}{{end}}</a>{{end}}' +
      "<p>Merhaba {{.FullName}}, bu e-postayı SKY LAB üyesi olduğun için alıyorsun.</p></body></html>",
    plainText: "{{safeHTML .BodyHtml}}",
  });
  const loginCode = skynotify.addTemplate({
    name: "Giriş kodu",
    key: "keycloak.login-code",
    system: true,
    subject: "Giriş kodun",
    mainMode: "html",
    htmlContent: "<p>Kodun: {{.Code}}</p>",
    plainText: "Kodun: {{.Code}}",
    requiredVariables: [{ name: "Code", reason: "Giriş kodu olmadan posta işe yaramaz" }],
  });
  skynotify.addTemplate({
    name: "Bilet oluşturuldu",
    key: "event.ticket-created",
    system: true,
    subject: "{{.EventName}} biletin",
    mainMode: "html",
    htmlContent: "<p>Biletin hazır.</p>",
    plainText: "Biletin hazır.",
  });
  skynotify.addNotificationType({
    key: "event.reminder",
    category: "events",
    inbox: { title: "{{.EventName}} yarın", summary: "{{.StartsAt}}, {{.Location}}", link: "/events/{{.EventId}}" },
    sample_variables: { EventName: "GECEKODU 2026", StartsAt: "12 Ekim 18.00", Location: "Davutpaşa Kongre Merkezi", EventId: "gecekodu-2026" },
  });
  skynotify.changeNotificationType("event.reminder", {
    inbox: { title: "{{.EventName}} yarın başlıyor", summary: "{{.StartsAt}}, {{.Location}}. Biletini yanına al.", link: "/events/{{.EventId}}" },
  });
  skynotify.addNotificationType({ key: "event.ticket-created", required: true, inbox: { title: "{{.EventName}} biletin hazır", summary: "", link: "/tickets" }, sample_variables: { EventName: "GECEKODU 2026" } });
  skynotify.addNotificationType({ key: "account.club-address", category: "account", default_channels: ["inbox"], inbox: { title: "Kulüp adresin açıldı", summary: "", link: "" }, sample_variables: {} });
  skynotify.addTemplate({
    name: "Form yanıtı",
    key: "forms.mail",
    system: true,
    subject: "{{.FormTitle}} yanıtın alındı",
    mainMode: "html",
    htmlContent: "<p>Yanıtın alındı.</p>",
    plainText: "Yanıtın alındı.",
  });
  const archivedTemplate = skynotify.addTemplate({
    name: "2025 Bahar duyurusu",
    subject: "Bahar dönemi",
    mainMode: "html",
    htmlContent: "<p>Bahar</p>",
    plainText: "Bahar",
  }).id;
  skynotify.archiveTemplate(archivedTemplate);
  skynotify.addDraft(bulletin.id, { kind: "operator", sub: VIEWER.sub, name: VIEWER.name }, { subject: "SKY LAB Eylül bülteni (taslak)" });

  const gecekodu = skynotify.addList({ name: "GECEKODU katılımcıları", recipients: GECEKODU });
  const ykGroup = skynotify.addList({ name: "YK", source: "keycloak", groupPath: "/YK", recipients: YK });
  skynotify.addList({ name: "Tüm üyeler", source: "keycloak", groupPath: "/UYELER", recipients: [...GECEKODU, ...YK] });
  const archivedList = skynotify.addList({ name: "2025 Bahar katılımcıları", recipients: GECEKODU.slice(0, 4) });
  skynotify.archiveList(archivedList);

  // Sends over the month: the summary's chart and the list.
  for (let d = 1; d <= 22; d += 1) {
    if (d % 3 === 0) continue;
    skynotify.addSend({ templateId: loginCode.id, recipients: [GECEKODU[d % GECEKODU.length]], createdAt: day(d, 7) });
  }
  skynotify.addSend({ templateId: bulletin.id, listId: ykGroup, createdAt: day(8) });
  const failedSend = skynotify.addSend({
    templateId: event.id,
    recipients: GECEKODU.slice(0, 3),
    status: "failed",
    variables: { EventName: "GECEKODU açılış", DetailsUrl: "https://example.test/e/1" },
    createdAt: day(15, 12),
  });
  skynotify.setRecipient(`${failedSend}-0`, {
    status: "failed",
    failure_class: "permanent",
    error: "550 5.1.1 <ali.can@example.test>: Recipient address rejected: User unknown",
    attempts: 1,
    sent_at: "2026-09-15T12:15:20Z",
    undelivered: true,
    tracked: false,
    tracking_skip_reason: "transactional",
    events: [
      { kind: "queued", at: "2026-09-15T12:15:01Z" },
      { kind: "sent", at: "2026-09-15T12:15:20Z" },
      { kind: "bounced", at: "2026-09-15T12:16:05Z", bounce_kind: "hard", status: "5.1.1", smtp_code: 550, source: "dsn" },
      { kind: "suppressed", at: "2026-09-15T12:16:05Z", source: "dsn", reason_code: "5.1.1" },
    ],
  });
  skynotify.setEvents(failedSend, [
    { kind: "created", at: "2026-09-15T09:15:00Z", actor: { kind: "service", name: "service-account-core" } },
    { kind: "queued", at: "2026-09-15T09:15:01Z", actor: null, counts: { recipients: 3 } },
    { kind: "retried", at: "2026-09-15T09:20:00Z", until: "2026-09-15T10:10:00Z", actor: null, counts: { retries: 3 } },
    { kind: "finished", at: "2026-09-15T10:15:00Z", actor: null, counts: { sent: 0, failed: 3, skipped: 0, retries: 3 } },
  ]);
  const trackedSend = skynotify.addSend({ templateId: bulletin.id, listId: gecekodu, sentBy: VIEWER.sub, createdAt: day(20) });
  skynotify.trackSend(trackedSend, TRACKING);
  // Ali Can'ın postası (B-1, önerilen): her açılma ve tıklama saatiyle.
  skynotify.setRecipient(`${trackedSend}-0`, {
    sent_at: "2026-09-20T09:15:40Z",
    events: [
      { kind: "queued", at: "2026-09-20T09:15:01Z" },
      { kind: "sent", at: "2026-09-20T09:15:40Z" },
      { kind: "open", at: "2026-09-20T09:15:52Z", source_class: "apple_proxy_likely", automated_likely: true },
      { kind: "open", at: "2026-09-20T12:05:10Z", source_class: "browser", automated_likely: false },
      { kind: "click", at: "2026-09-20T12:06:02Z", source_class: "browser", automated_likely: false, link: { id: 11, url: "https://yildizskylab.com/haber/eylul-bulteni", label: "Haberi oku", label_source: "text", role: "content" } },
      { kind: "click", at: "2026-09-20T12:07:30Z", source_class: "browser", automated_likely: false, link: { id: 12, url: "https://yildizskylab.com/etkinlik/gecekodu?ref=bulten", label: "Etkinlik sayfası", label_source: "text", role: "content" } },
      { kind: "open", at: "2026-09-21T08:40:00Z", source_class: "mail_client", automated_likely: false },
    ],
  });
  // Takip edilmeyen alıcı.
  skynotify.setRecipient(`${trackedSend}-11`, { tracked: false, tracking_skip_reason: "no_account" });
  const operator = { kind: "person", sub: VIEWER.sub, name: "Deneme Operatör" };
  skynotify.setEvents(trackedSend, [
    { kind: "created", at: "2026-09-20T09:15:00Z", actor: operator },
    { kind: "queued", at: "2026-09-20T09:15:01Z", actor: null, counts: { recipients: 12 } },
    { kind: "finished", at: "2026-09-20T09:16:30Z", actor: null, counts: { sent: 12, failed: 0, skipped: 0 } },
  ]);
  skynotify.addSend({ templateId: free.id, recipients: [YK[0]], variables: { Subject: "Toplantı notları", BodyHtml: "<p>Ekte.</p>" }, createdAt: day(21, 14) });
  // Düğmesiz, takipli bir posta: bağlantı bölümü ve Tıkladı sütunu hiç görünmez.
  const plainSend = skynotify.addSend({
    templateId: free.id,
    listId: ykGroup,
    variables: { Subject: "YK toplantısı perşembe 18.00", BodyHtml: "<p>Gündem ekte değil, toplantıda konuşulacak.</p>" },
    createdAt: day(21, 9),
  });
  skynotify.trackSend(plainSend, {
    summary: {
      retained: false,
      report: { tracked_recipients: 5, untracked_by_reason: {}, unique_opens: 4, unique_likely_human_opens: 3, automated_only_recipients: 1, unique_clickers: 0, clicks_by_link: [], series: [] },
    },
    recipients: YK.map((p, i) => ({
      id: `q-${p.email}`,
      recipient_sub: null,
      recipient_full_name: p.full_name,
      recipient_email: p.email,
      tracked: true,
      tracking_skip_reason: null,
      first_open_at: i < 4 ? "2026-09-21T09:20:00Z" : null,
      first_likely_human_open_at: i < 3 ? "2026-09-21T09:20:00Z" : null,
      likely_human_open_source: i < 3 ? "pixel" : null,
      open_count: i < 4 ? 1 : 0,
      last_clicked_at: null,
      automated_only: i === 3,
      source_classes: i < 4 ? ["mail_client"] : [],
      clicked_links: [],
    })),
  });
  const queuedSend = skynotify.addSend({
    templateId: free.id,
    listId: gecekodu,
    status: "pending",
    variables: { Subject: "Yarınki oturum", BodyHtml: "<p>Saat 18.00.</p>" },
    createdAt: day(22, 16),
  });

  const pendingList = skynotify.addApproval({ templateId: free.id, listId: gecekodu, variables: SUBMITTED, submitter: MEMBER, submittedAgo: 3 * 3600_000 });
  const pendingPeople = skynotify.addApproval({
    templateId: event.id,
    recipients: GECEKODU.slice(0, 4),
    variables: { EventName: "Tanışma toplantısı", DetailsUrl: "https://example.test/e/2" },
    submitter: MEMBER,
    submittedAgo: 26 * 3600_000,
  });
  const returned = skynotify.addApproval({
    templateId: free.id,
    listId: gecekodu,
    variables: { ...SUBMITTED, Subject: "Kodlama gecesi" },
    submitter: MEMBER,
    state: "returned",
    submittedAgo: 50 * 3600_000,
    decided: [
      {
        kind: "edited",
        actor: APPROVER,
        changes: [{ field: "variable", name: "Subject", before: "Kodlama gecesi", after: "Kodlama gecesi: 12 Ekim" }],
      },
      { kind: "returned", actor: APPROVER, note: "Tarihi konuya ekledim." },
    ],
  });
  const rejected = skynotify.addApproval({
    templateId: free.id,
    recipients: GECEKODU.slice(0, 3),
    variables: { ...SUBMITTED, Subject: "Ders notları" },
    submitter: MEMBER,
    state: "rejected",
    submittedAgo: 80 * 3600_000,
    decided: { kind: "rejected", actor: APPROVER, note: "Tarih yanlış." },
  });
  const approved = skynotify.addApproval({
    templateId: free.id,
    listId: gecekodu,
    variables: { ...SUBMITTED, Subject: "Hoş geldin toplantısı" },
    submitter: MEMBER,
    state: "approved",
    submittedAgo: 120 * 3600_000,
    decided: { kind: "approved", actor: APPROVER },
  });

  return {
    bulletin: bulletin.id,
    event: event.id,
    free: free.id,
    loginCode: loginCode.id,
    archivedTemplate,
    gecekodu,
    ykGroup,
    archivedList,
    trackedSend,
    plainSend,
    failedSend,
    queuedSend,
    pendingList,
    pendingPeople,
    returned,
    rejected,
    approved,
  };
}

const SUPPRESSIONS = [
  { id: "s1", address: "eski.adres@example.test", reason: "bounce", stream: "all", source: "dsn", reason_code: "5.1.1", count: 3, first_seen: "2026-08-02T10:00:00Z", last_seen: "2026-09-18T10:00:00Z", exempt_flagged_at: null },
  { id: "s2", address: "kapali.kutu@example.test", reason: "bounce", stream: "all", source: "smtp", reason_code: "5.2.1", count: 1, first_seen: "2026-09-10T10:00:00Z", last_seen: "2026-09-10T10:00:00Z", exempt_flagged_at: "2026-09-12T08:00:00Z" },
  { id: "s3", address: "cikis.yapan@example.test", reason: "unsubscribed", stream: "duyuru", source: "link", reason_code: null, count: 1, first_seen: "2026-09-05T10:00:00Z", last_seen: "2026-09-05T10:00:00Z", exempt_flagged_at: null },
];
const SOFT = [
  { address: "dolu.kutu@example.test", count: 4, last_bounced_at: "2026-09-21T09:30:00Z", last_code: "5.2.2" },
  { address: "kural@example.test", count: 3, last_bounced_at: "2026-09-19T12:00:00Z", last_code: "5.7.1" },
];

/** Engellenen adresler: the mock has no such routes, so each screen answers them itself (soft-bounces.spec.ts). */
export async function mockSuppressions(page: Page) {
  await page.route(`${E2E_API_URL}/suppressions**`, (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, total?: number) =>
      route.fulfill({ status: 200, contentType: "application/json", headers: total === undefined ? {} : { "X-Total-Count": String(total) }, body: JSON.stringify(body) });
    if (url.pathname.endsWith("/suppressions/bounces")) {
      return json({ days: 30, sent: 1240, hard: 6, soft: 11, delay: 3, hard_rate: 0.0048, reader: [{ mailbox: "bounce@example.test", mode: "on", last_polled_at: "2026-09-23T05:50:00Z", last_error: null }] });
    }
    if (url.pathname.endsWith("/suppressions/soft-bounces")) return json(SOFT, SOFT.length);
    if (url.pathname.endsWith("/suppressions/reactivations")) return json([], 0);
    return json(SUPPRESSIONS, SUPPRESSIONS.length);
  });
}
