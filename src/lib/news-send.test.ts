/**
 * "Haberden gönder": the address the panel and the site open, what the form
 * sends to skynotify-backend's /news_sends routes (06, 07), the live count's
 * breakdown and what stops a send.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api/errors";
import { json, scriptedClient, TEST_BASE_URL } from "./api/testing";
import { accessOf } from "./roles";
import { newsAudienceName } from "./news-audience";
import {
  audiencePicked,
  countFor,
  countParts,
  emptyNewsDraft,
  fetchNewsAvailability,
  fetchNewsCount,
  fetchNewsYear,
  mailLinks,
  newsAccess,
  noAccountNote,
  PICK_AUDIENCE,
  newsCountRequest,
  newsSendHref,
  newsFailure,
  newsSendRequest,
  newsSentText,
  previewNewsMail,
  readNewsSendQuery,
  scheduleNews,
  sendNews,
  sendProblems,
  teamOptions,
  testNewsMail,
  withoutAccountText,
  type NewsDraft,
  type NewsSendCount,
} from "./news-send";
import { COMMERCIAL_STATEMENT } from "./send-form/purpose";

const count = (overrides: Partial<NewsSendCount["counts"]> = {}, alreadySent: string | null = null): NewsSendCount => ({
  counts: {
    members: 180,
    followers: 12,
    total: 192,
    already_received: 0,
    skipped: { not_member: 0, not_visible: 0, disabled: 2, no_email: 1, unverified: 3, opted_out: 9, duplicate_email: 0, no_unsubscribe_url: 0 },
    ...overrides,
  },
  already_sent_task_id: alreadySent,
  source: { ref: "news:bahar-kayitlari", slug: "bahar-kayitlari", version: 3, kind: "duyuru" },
});

const YEAR = { season_id: "5e0f0000-0000-4000-8000-000000000026", label: "2026–2027" };
/** A draft its sender picked an audience for: everyone registered unless a test says. */
const pickedDraft = (audience: NewsDraft["audience"] = { type: "members", teams: [] }): NewsDraft => ({ ...emptyNewsDraft("bahar-kayitlari"), audience });

describe("the address", () => {
  it("is the send form with source=news and the slug", () => {
    assert.equal(newsSendHref("bahar-kayitlari"), "/mail-tasks/create?source=news&slug=bahar-kayitlari");
    assert.equal(newsSendHref("a b/c"), "/mail-tasks/create?source=news&slug=a+b%2Fc");
  });

  it("reads the slug, and says what is wrong with a bad one", () => {
    assert.equal(readNewsSendQuery(new URLSearchParams("mail_list_id=x")), null);
    assert.deepEqual(readNewsSendQuery(new URLSearchParams("source=news&slug=%20bahar-kayitlari%20")), { slug: "bahar-kayitlari" });
    assert.deepEqual(readNewsSendQuery(new URLSearchParams("source=news")), { slug: "" });
    const long = readNewsSendQuery(new URLSearchParams(`source=news&slug=${"a".repeat(201)}`));
    assert.ok(long && "problem" in long && long.problem.includes("200"));
  });
});

describe("who may do what", () => {
  // YK: Keycloak maps mails:write and mails:send together to ADMIN and YK; announcements:send left its seed.
  it("sends with skynotify:mails:write and skynotify:mails:send, prepares with skynotify:mails:write", () => {
    assert.deepEqual(newsAccess(accessOf(["skynotify:access", "skynotify:mails:write", "skynotify:mails:send"]).can), { prepare: true, send: true });
    assert.deepEqual(newsAccess(accessOf(["skynotify:access", "skynotify:announcements:send"]).can), { prepare: false, send: false });
    assert.deepEqual(newsAccess(accessOf(["skynotify:access", "skynotify:mails:send"]).can), { prepare: false, send: false });
    assert.deepEqual(newsAccess(accessOf(["skynotify:access", "skynotify:mails:read", "skynotify:system-mails:read", "skynotify:audit:read"]).can), { prepare: false, send: false });
    assert.deepEqual(newsAccess(accessOf(["skynotify:access", "skynotify:mails:write"]).can), { prepare: true, send: false });
    assert.deepEqual(newsAccess(accessOf(["skynotify:access", "skynotify:mails:read"]).can), { prepare: false, send: false });
  });
});

describe("what goes to the API", () => {
  const draft = {
    ...emptyNewsDraft("bahar-kayitlari"),
    audience: { type: "teams" as const, teams: ["g-airlab", "g-algolab"] },
    format: "summary" as const,
    subject: "  Kayıtlar açıldı  ",
    preheader: " ",
    statement: true,
  };

  it("sends the record, the audience, the format, trimmed texts and the statement", () => {
    assert.deepEqual(newsSendRequest(draft), {
      slug: "bahar-kayitlari",
      audience: { type: "teams", teams: ["g-airlab", "g-algolab"] },
      format: "summary",
      subject: "Kayıtlar açıldı",
      preheader: "",
      commercial_content_absent: true,
      tracking: false,
    });
    assert.deepEqual(newsSendRequest({ ...draft, audience: { type: "members", teams: ["g-airlab"] } }).audience, { type: "members", teams: [] });
    assert.equal(newsSendRequest({ ...draft, statement: false }).commercial_content_absent, false);
    assert.deepEqual(newsCountRequest(draft), { slug: "bahar-kayitlari", audience: { type: "teams", teams: ["g-airlab", "g-algolab"] } });
  });

  it("calls the routes skynotify-backend serves", async () => {
    const { api, calls } = scriptedClient(
      json(200, { available: true, read_more: "pages" }),
      json(200, { subject: "Duyuru: Kayıtlar", plain_text: "x", html: "<p>x</p>" }),
      json(200, count()),
      json(201, { id: "t1" }),
      json(201, { id: "s1", source: count().source, queued: 170, failed: 0, counts: count().counts }),
    );
    assert.deepEqual(await fetchNewsAvailability(api), { available: true, read_more: "pages" });
    assert.equal((await previewNewsMail(api, draft)).subject, "Duyuru: Kayıtlar");
    assert.equal((await fetchNewsCount(api, draft))?.counts.total, 192);
    assert.equal((await testNewsMail(api, draft)).id, "t1");
    assert.equal((await sendNews(api, draft)).id, "s1");
    assert.deepEqual(
      calls.map((call) => `${call.method} ${call.url.replace(TEST_BASE_URL, "")}`),
      ["GET /news_sends/availability", "POST /news_sends/preview", "POST /news_sends/count", "POST /news_sends/test", "POST /news_sends"],
    );
    assert.deepEqual(JSON.parse(calls[2].body ?? "{}"), newsCountRequest(draft));
  });
});

describe("the audience", () => {
  it("is nobody's until one is picked: nothing is counted, and nothing can be sent", async () => {
    const draft = { ...emptyNewsDraft("bahar-kayitlari"), statement: true };
    const { api, calls } = scriptedClient(json(200, { subject: "Kayıtlar", plain_text: "x", html: "<p>x</p>" }));
    assert.equal(audiencePicked(draft), false);
    assert.equal(newsCountRequest(draft), null);
    assert.equal(await fetchNewsCount(api, draft), null);
    assert.deepEqual(sendProblems(draft, null), [PICK_AUDIENCE]);
    await assert.rejects(async () => sendNews(api, draft));
    await assert.rejects(async () => scheduleNews(api, draft, "2026-12-26T10:00:00+03:00"));
    assert.equal(calls.length, 0);
    // The record itself is shown all the same.
    await previewNewsMail(api, draft);
    assert.deepEqual(JSON.parse(calls[0].body ?? "{}").audience, { type: "members", teams: [] });
  });

  it("names the year it was picked for, never teams with it", () => {
    const draft = pickedDraft({ type: "year_members", teams: ["g1"], year: YEAR });
    assert.deepEqual(newsSendRequest(draft).audience, { type: "year_members", teams: [], season_id: YEAR.season_id });
    assert.equal(audiencePicked(pickedDraft({ type: "year_members", teams: [] })), false);
    assert.equal(audiencePicked(pickedDraft({ type: "teams", teams: [] })), false);
  });

  it("offers the year's members only when the server counts a year", async () => {
    const { api, calls } = scriptedClient(
      json(200, count({ year: YEAR })),
      json(200, count()),
      json(400, { code: "validation.error" }),
      json(409, { code: "news_send.year_not_set" }),
    );
    assert.deepEqual(await fetchNewsYear(api, "bahar-kayitlari"), YEAR);
    assert.deepEqual(JSON.parse(calls[0].body ?? "{}"), { slug: "bahar-kayitlari", audience: { type: "year_members", teams: [] } });
    for (let i = 0; i < 3; i += 1) assert.equal(await fetchNewsYear(api, "bahar-kayitlari"), null);
  });

  it("tells a year that could not be read from one that is not open", async () => {
    const { api } = scriptedClient(json(503, { code: "news_send.audience_unavailable" }), json(503, { code: "news_send.not_enabled" }));
    await assert.rejects(fetchNewsYear(api, "bahar-kayitlari"), { code: "news_send.audience_unavailable" });
    assert.equal(await fetchNewsYear(api, "bahar-kayitlari"), null);
  });

  it("of a send already made is said by its own name", () => {
    assert.equal(newsAudienceName({ audience_type: "members", teams: [], year: null }), "Kayıtlı herkes");
    assert.equal(newsAudienceName({ audience_type: "year_members", teams: [], year: YEAR }), "2026–2027 yılı üyeleri");
    assert.equal(newsAudienceName({ audience_type: "year_members" }), "Yılın üyeleri");
    assert.equal(newsAudienceName({ audience_type: "teams", teams: ["/UYELER/ARGE/AIRLAB"] }), "AIRLAB");
    assert.equal(newsAudienceName({ audience_type: "teams", teams: ["g1"] }), "1 ekip");
    assert.equal(newsAudienceName({ audience_type: "teams", teams: ["g1", "g2"] }), "2 ekip");
    assert.equal(newsAudienceName({}), null);
  });
});

describe("the team picker", () => {
  it("offers the Keycloak groups under /UYELER, by name with the path as the hint", () => {
    const rows = [
      { id: "l1", name: "Tüm üyeler", external: false, groupPath: null, createdAt: "x", archivedAt: null },
      { id: "g1", name: "AIRLAB", external: true, groupPath: "/UYELER/ARGE/AIRLAB", createdAt: null, archivedAt: null },
      { id: "g2", name: "YK", external: true, groupPath: "/YONETIM/YK", createdAt: null, archivedAt: null },
      { id: "g3", name: "ALGOLAB", external: true, groupPath: "/UYELER/ARGE/ALGOLAB", createdAt: null, archivedAt: null },
    ];
    assert.deepEqual(teamOptions(rows), [
      { value: "g1", label: "AIRLAB", hint: "/UYELER/ARGE/AIRLAB" },
      { value: "g3", label: "ALGOLAB", hint: "/UYELER/ARGE/ALGOLAB" },
    ]);
  });
});

describe("the links in the mail", () => {
  it("are listed once each, as the review shows them", () => {
    const html = `<a href="https://yildizskylab.com/haberler/bahar?x=1&amp;y=2">Oku</a> <a class="c" href='https://yildizskylab.com/haberler/bahar?x=1&amp;y=2'>tekrar</a>
      <a href="https://my.yildizskylab.com/iletisim">Tercihler</a><a name="top">yok</a>`;
    assert.deepEqual(mailLinks(html), ["https://yildizskylab.com/haberler/bahar?x=1&y=2", "https://my.yildizskylab.com/iletisim"]);
  });
});

describe("the live count", () => {
  it("shows who it reaches and who it leaves out, the non-zero ones", () => {
    assert.deepEqual(countParts(count({ already_received: 40 })), [
      { key: "members", label: "Üyeler", value: 180 },
      { key: "followers", label: "Takipçiler", value: 12 },
      { key: "opted_out", label: "Tercihi kapalı", value: 9 },
      { key: "not_visible", label: "Görünürlük dışı", value: 0 },
      { key: "already_received", label: "Zaten aldı", value: 40 },
      { key: "unverified", label: "Doğrulanmamış", value: 3 },
      { key: "disabled", label: "Devre dışı", value: 2 },
      { key: "no_email", label: "Adresi yok", value: 1 },
    ]);
  });

  it("does not call everyone registered members", () => {
    assert.deepEqual(countParts(count(), "members")[0], { key: "members", label: "Kayıtlı kişiler", value: 180 });
    assert.deepEqual(countParts(count(), "year_members")[0], { key: "members", label: "Üyeler", value: 180 });
    assert.deepEqual(countParts(count({ without_account: 5 }), "year_members")[0], { key: "members", label: "Hesabı olan üyeler", value: 180 });
  });

  it("says who follows a team without being in one", () => {
    const { counts } = count();
    const following = { ...count(), counts: { ...counts, skipped: { ...counts.skipped, not_member: 4 } } };
    assert.deepEqual(countParts(following, "teams").find(({ key }) => key === "not_member"), { key: "not_member", label: "Ekipte değil", value: 4 });
  });

  it("tells this year's members without an account apart from who has one", () => {
    const mixed = { members: 1200, followers: 0, without_account: 5, total: 1205 };
    assert.deepEqual(withoutAccountText(count({ ...mixed, already_received: 0 })), { lead: "1.205 kişi: 1.200 hesabı olan, 5 hesabını açmamış üye", audience: null });
    // The number it goes to is no longer the audience's
    assert.deepEqual(withoutAccountText(count({ ...mixed, already_received: 185 })), { lead: null, audience: "Kitle: 1.200 hesabı olan, 5 hesabını açmamış üye" });
    assert.equal(withoutAccountText(count({ without_account: 0 })), null);
    assert.equal(withoutAccountText(count()), null);
  });

  it("says how many of the year's members an older core leaves out", () => {
    const { skipped } = count().counts;
    assert.equal(noAccountNote(count({ skipped: { ...skipped, no_account: 5 } })), "5 üye hesabını açmadığı için almayacak.");
    assert.equal(noAccountNote(count({ skipped: { ...skipped, no_account: 0 } })), null);
    assert.equal(noAccountNote(count({ without_account: 0, skipped: { ...skipped, no_account: 5 } })), "5 üye hesabını açmadığı için almayacak.");
    assert.equal(noAccountNote(count()), null);
  });
});

describe("what stops a send", () => {
  const ready = { ...pickedDraft(), statement: true };

  it("is nothing for a ready draft with people to reach", () => {
    assert.deepEqual(sendProblems(ready, count()), []);
  });

  it("is the statement box, unchecked", () => {
    assert.deepEqual(sendProblems({ ...ready, statement: false }, count()), [`Beyan kutusunu işaretle: “${COMMERCIAL_STATEMENT}”`]);
  });

  it("is a team audience with no team, or too many", () => {
    assert.match(sendProblems({ ...ready, audience: { type: "teams", teams: [] } }, count())[0], /en az bir ekip/);
    const many = Array.from({ length: 33 }, (_, i) => `g${i}`);
    assert.match(sendProblems({ ...ready, audience: { type: "teams", teams: many } }, count())[0], /en çok 32/);
  });

  it("is a subject or a preview text too long", () => {
    assert.match(sendProblems({ ...ready, subject: "a".repeat(201) }, count())[0], /Konu en çok 200/);
    assert.match(sendProblems({ ...ready, preheader: "a".repeat(301) }, count())[0], /Önizleme metni en çok 300/);
  });

  it("is the count not there yet, nobody to reach, or this audience already sent to", () => {
    assert.match(sendProblems(ready, null)[0], /sayı/);
    assert.match(sendProblems(ready, count({ members: 0, followers: 0, total: 0 }))[0], /kimse yok/);
    assert.match(sendProblems(ready, count({}, "task-1"))[0], /zaten gönderildi/);
  });
});

describe("the count a send reads", () => {
  const members = { ...pickedDraft(), statement: true };
  const teams = { ...members, audience: { type: "teams" as const, teams: ["g1"] } };

  it("is the count of the draft's audience", () => {
    assert.deepEqual(countFor(members, { ...members, subject: "Yeni konu" }, count()), count());
  });

  it("is none while the count is an older audience's: the send waits for the new one", () => {
    assert.equal(countFor(teams, members, count()), null);
    assert.equal(countFor({ ...teams, audience: { type: "teams", teams: ["g1", "g2"] } }, teams, count()), null);
    assert.match(sendProblems(teams, countFor(teams, members, count()))[0], /sayı/);
  });
});

describe("errors", () => {
  it("speak of the record and the send in Turkish", () => {
    assert.match(new ApiError(404, "news_send.not_found").message, /yayımlanmış/);
    assert.match(new ApiError(503, "news_send.not_enabled").message, /kapalı/);
    assert.match(new ApiError(409, "news_send.already_sent").message, /zaten/);
    assert.match(new ApiError(409, "news_send.cancel_finishing").message, /iptal edilen gönderimin/);
    assert.match(new ApiError(429, "news_send.test_rate_limited").message, /dakikada en çok 3/);
    assert.match(new ApiError(409, "mail_task.finished").message, /bitti/);
  });
});

describe("the inbox and the time of a News send", () => {
  const draft = { ...pickedDraft(), statement: true };
  const inbox = { ...draft, delivery: { email: false, inbox: true, title: "", summary: "", link: "" } };

  it("says nothing of the channels for mail alone", async () => {
    assert.deepEqual(newsCountRequest(draft), { slug: "bahar-kayitlari", audience: { type: "members", teams: [] } });
    const { api, calls } = scriptedClient(json(201, { id: "s", queued: 1, failed: 0, counts: count().counts }));
    await sendNews(api, draft);
    assert.deepEqual(JSON.parse(calls[0].body ?? ""), newsSendRequest(draft));
  });

  it("names them in the count and in the send, and leaves an empty text to the record", async () => {
    assert.deepEqual(newsCountRequest(inbox)?.channels, ["inbox"]);
    const { api, calls } = scriptedClient(json(201, { id: "s" }));
    await scheduleNews(api, inbox, "2026-12-26T10:00:00+03:00");
    assert.equal(calls[0].url, `${TEST_BASE_URL}/news_sends/scheduled`);
    const { channels, inbox: text, scheduled_at } = JSON.parse(calls[0].body ?? "");
    assert.deepEqual([channels, text, scheduled_at], [["inbox"], { title: "", summary: "", link: "" }, "2026-12-26T10:00:00+03:00"]);
  });

  it("does not go on the count of other channels", () => {
    assert.equal(countFor(inbox, draft, count()), null);
    assert.notEqual(countFor(inbox, { ...inbox }, count()), null);
  });

  it("stops without a channel, and only when no channel reaches anyone", () => {
    const none = count({ total: 5, already_received: 5 });
    assert.deepEqual(sendProblems({ ...draft, delivery: { ...draft.delivery, email: false } }, count()).slice(0, 1), ["En az bir kanal seç."]);
    assert.deepEqual(sendProblems(draft, none), ["Bu kitlede gönderilecek kimse yok."]);
    assert.deepEqual(sendProblems(inbox, { ...none, inbox: 12 }), []);
    assert.deepEqual(sendProblems(inbox, { ...count(), inbox: 0 }), ["Bu kitlede gönderilecek kimse yok."]);
    assert.deepEqual(sendProblems(inbox, { ...count({}, "x"), inbox: 3 }, { schedules: true }), ["Bu haber bu kitleye zaten gönderildi ya da zamanlandı."]);
  });

  it("says what went where", () => {
    const result = { id: "s", source: count().source, queued: 192, failed: 0, counts: count().counts };
    assert.equal(newsSentText(result, { email: true }), "Haber 192 alıcıya gönderilmek üzere kuyruğa alındı.");
    assert.equal(newsSentText({ ...result, inbox_counts: { written: 201, skipped: {} } }, { email: true }), "Haber 192 alıcıya gönderilmek üzere kuyruğa alındı. 201 kişinin kutusuna yazıldı.");
    assert.equal(newsSentText({ ...result, queued: 0, inbox_counts: { written: 201, skipped: {} } }, { email: false }), "Haber 201 kişinin kutusuna yazıldı.");
  });

  it("says that asking again is safe only when the answer was lost", () => {
    assert.match(newsFailure(new ApiError(502, "")), /Yeniden denersen ikinci kez gitmez/);
    assert.equal(newsFailure(new ApiError(503, "news_send.cms_unavailable")), "İçerik sistemine ulaşılamadı. Biraz sonra tekrar dene.");
    assert.equal(newsFailure(new ApiError(400, "send.inbox_invalid", undefined, { part: "title", reason: "contact" })), "Kutu başlığı e-posta adresi ya da telefon numarası içeremez.");
  });
});
