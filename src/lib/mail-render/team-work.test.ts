/**
 * The mails of a team's work beside its three first task mails
 * (person-notices.test.ts): meetings, minutes, a task's due, polls, notes and
 * the leader's two. core has no sender for them yet, so the variables here are
 * the contract it writes one against. The inbox texts are in
 * inbox-texts.test.ts.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, renderComponent } from ".";
import { expandRanges, words } from "./testing";

/** The mail as its reader gets it, with the template's sample and what the case changes. */
async function received(key: string, changed: Record<string, unknown> = {}) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  const values = { ...template.meta.sample, TeamId: "g-weblab", ...changed };
  const html = fillSampleValues(expandRanges(result.html, values, "html"), values);
  const plain = fillSampleValues(expandRanges(result.plainText, values, "text"), values, { as: "text" });
  assert.doesNotMatch(html + plain, /\{\{|«|undefined/, `${key}: a value is missing`);
  return { subject: fillSampleValues(template.meta.subject, values, { as: "text" }), html, shown: words(html), plain };
}

const TEAM = "https://admin.yildizskylab.com/my-teams/g-weblab";
const TASK = ["TeamName", "TeamId", "TaskTitle", "TeamTaskId", "DueAt"];
const POLL = ["TeamName", "TeamId", "PollTitle", "PollId", "ClosesAt"];

const MAILS: Record<string, { subject: string; says: RegExp; page: string; variables: string[]; ids?: Record<string, string> }> = {
  "team.task.due-soon": {
    subject: "Web Geliştirme: görevin son tarihi yaklaşıyor",
    says: /Etkinlik sayfası taslağı görevinin son tarihi yaklaşıyor\. Ekip Web Geliştirme Son tarih 10\.01\.2027 23:59 → Görevi Aç/,
    page: `${TEAM}/tasks/t-1`,
    variables: TASK,
    ids: { TeamTaskId: "t-1" },
  },
  "team.task.changed": {
    subject: "Web Geliştirme: görevinin son tarihi değişti",
    says: /Etkinlik sayfası taslağı görevinin son tarihi değişti\. Ekip Web Geliştirme Yeni son tarih 10\.01\.2027 23:59 → Görevi Aç/,
    page: `${TEAM}/tasks/t-1`,
    variables: TASK,
    ids: { TeamTaskId: "t-1" },
  },
  "team.meeting.reminder": {
    subject: "Web Geliştirme: toplantı hatırlatması",
    says: /Toplantı Haftalık toplantı Başlangıç 05\.01\.2027 18:00 Yer B-201 Çevrim içi Bağlantı toplantı sayfasında → Toplantıyı Aç/,
    page: `${TEAM}/meetings/m-1`,
    variables: ["TeamName", "TeamId", "MeetingTitle", "MeetingId", "StartsAt", "Venue", "Online"],
    ids: { MeetingId: "m-1" },
  },
  "team.meeting.changed": {
    subject: "Web Geliştirme: toplantının saati ve yeri değişti",
    says: /Toplantının Saati ve Yeri Değişti Toplantı Haftalık toplantı Önceki başlangıç 05\.01\.2027 18:00 Başlangıç 05\.01\.2027 19:30 Önceki yer B-201 Yer B-301 Çevrim içi Bağlantı toplantı sayfasında → Toplantıyı Aç/,
    page: `${TEAM}/meetings/m-1`,
    variables: ["TeamName", "TeamId", "Change", "MeetingTitle", "MeetingId", "OldStartsAt", "StartsAt", "OldVenue", "Venue", "Online"],
    ids: { MeetingId: "m-1" },
  },
  "team.meeting.minutes-published": {
    subject: "Web Geliştirme: toplantı tutanağı yayımlandı",
    says: /Toplantı Haftalık toplantı Tarih 05\.01\.2027 18:00 → Tutanağı Aç/,
    page: `${TEAM}/meetings/m-1/minutes`,
    variables: ["TeamName", "TeamId", "MeetingTitle", "MeetingId", "StartsAt"],
    ids: { MeetingId: "m-1" },
  },
  "team.poll.opened": {
    subject: "Web Geliştirme: yeni oylama",
    says: /Oylama Sıradaki proje Kapanış 15\.01\.2027 21:00 → Oylamayı Aç/,
    page: `${TEAM}/polls/p-1`,
    variables: POLL,
    ids: { PollId: "p-1" },
  },
  "team.poll.closing": {
    subject: "Web Geliştirme: oylama kapanıyor",
    says: /Kapanana kadar oy verebilir, verdiğin oyu değiştirebilirsin\. Oylama Sıradaki proje Kapanış 15\.01\.2027 21:00 → Oylamayı Aç/,
    page: `${TEAM}/polls/p-1`,
    variables: POLL,
    ids: { PollId: "p-1" },
  },
  "team.notice.posted": {
    subject: "Web Geliştirme: yeni ekip notu",
    says: /Web Geliştirme çalışma alanına yeni bir not yazıldı\. → Notu Aç/,
    page: TEAM,
    variables: ["TeamName", "TeamId"],
  },
  "team.leader.weekly-digest": {
    subject: "Web Geliştirme: haftalık özet",
    says: /Hafta 04\.01\.2027 – 10\.01\.2027 Toplantı 2 Devam oranı %82 Eksik teslim 3 Dikkat isteyen üye 1 Uyarılar/,
    page: TEAM,
    variables: ["TeamName", "TeamId", "WeekStart", "WeekEnd", "MeetingCount", "AttendanceRate", "MissingCount", "AttentionCount", "Alerts"],
  },
  "team.status.reminder": {
    subject: "Web Geliştirme: ekip durumunu güncelle",
    says: /Son güncelleme 22\.12\.2026 → Durumu Güncelle/,
    page: TEAM,
    variables: ["TeamName", "TeamId", "LastStatusAt"],
  },
};

describe("the team work mails", () => {
  for (const [key, { subject, says, page, variables, ids }] of Object.entries(MAILS)) {
    it(`${key} says what happened, with a button to its page`, async () => {
      const mail = await received(key, ids);
      assert.equal(mail.subject, subject);
      assert.match(mail.shown, says);
      assert.ok(mail.html.includes(`href="${page}"`), "the button");
    });

    it(`${key} opens the team's own switch from the footer`, async () => {
      const { html } = await received(key);
      assert.ok(html.includes('href="https://my.yildizskylab.com/communication-preferences?kanal=email&amp;kategori=team:g-weblab:calisma"'), "the footer link");
    });

    it(`${key} takes only what it shows: no person, no written text, no online link`, () => {
      assert.deepEqual(findTemplate(key)?.meta.variables, variables);
    });
  }

  it("the meeting reminder leaves no empty row for a place or a link the meeting does not have", async () => {
    const { shown } = await received("team.meeting.reminder", { Venue: "", Online: false });
    assert.match(shown, /Başlangıç 05\.01\.2027 18:00 → Toplantıyı Aç/);
  });

  it("the changed meeting's mail names the change and only what it was", async () => {
    const off = await received("team.meeting.changed", { Change: "cancelled", OldStartsAt: "", OldVenue: "" });
    assert.equal(off.subject, "Web Geliştirme: toplantı iptal edildi");
    assert.match(off.shown, /Toplantı İptal Edildi Toplantı Haftalık toplantı Başlangıç 05\.01\.2027 19:30 Yer B-301 → Toplantıyı Aç/);
    const on = await received("team.meeting.changed", { Change: "restored", OldStartsAt: "", OldVenue: "", Venue: "", Online: false });
    assert.equal(on.subject, "Web Geliştirme: iptal edilen toplantı yapılacak");
    assert.match(on.shown, /Toplantı Yapılacak Toplantı Haftalık toplantı Başlangıç 05\.01\.2027 19:30 → Toplantıyı Aç/);
    const hour = await received("team.meeting.changed", { OldVenue: "" });
    assert.equal(hour.subject, "Web Geliştirme: toplantının saati değişti");
    assert.match(hour.shown, /Toplantının Saati Değişti .*Başlangıç 05\.01\.2027 19:30 Yer B-301/);
    const place = await received("team.meeting.changed", { OldStartsAt: "", Venue: "" });
    assert.equal(place.subject, "Web Geliştirme: toplantının yeri değişti");
    assert.match(place.shown, /Toplantının Yeri Değişti Toplantı Haftalık toplantı Başlangıç 05\.01\.2027 19:30 Önceki yer B-201 Çevrim içi/);
  });

  it("the closing poll's mail never tells whether its reader voted", async () => {
    // Its recipients stay in SkyNotify's records: the words must be true of everyone.
    const { shown, plain } = await received("team.poll.closing");
    for (const body of [shown, plain]) assert.doesNotMatch(body, /vermedin|vermemiş|oyunu bekl/i);
  });

  it("the digest tells no rate from a rate of none", async () => {
    assert.match((await received("team.leader.weekly-digest", { AttendanceRate: "0" })).shown, /Devam oranı %0/);
    assert.doesNotMatch((await received("team.leader.weekly-digest", { AttendanceRate: "" })).shown, /Devam oranı %/);
  });

  it("the digest words every alert, one it does not know too, and has no list without one", async () => {
    const words: Record<string, string> = {
      no_recent_meeting: "Uzun süredir toplantı yok",
      low_attendance: "Devam oranı düşük",
      attendance_drop: "Devam oranı düşüyor",
      low_on_time: "Zamanında teslim oranı düşük",
      no_leader: "Lider görevi boş ya da süresi dolmuş",
      no_status: "Ekip durumu uzun süredir yazılmadı",
      later_rule: "Ayrıntısı ekibin sayfasında",
    };
    const { shown } = await received("team.leader.weekly-digest", { Alerts: Object.keys(words).map((Code) => ({ Code })) });
    assert.ok(shown.includes(`Uyarılar ${Object.values(words).join(" ")} `), shown);
    assert.doesNotMatch((await received("team.leader.weekly-digest", { Alerts: [] })).shown, /Uyarılar/);
  });

  it("the status reminder says when none was written yet", async () => {
    assert.match((await received("team.status.reminder", { LastStatusAt: "" })).shown, /Son güncelleme Henüz yazılmadı/);
  });
});
