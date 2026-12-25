/**
 * A scheduled send's time, which is the club's whatever the browser's zone,
 * what its page says of it, and its change (skynotify-backend
 * docs/zamanlanmis-gonderim.md).
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { ApiError } from "./api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import {
  changeSchedule,
  editableUntil,
  goesAt,
  lateNote,
  neverWentOut,
  scheduleDays,
  scheduleInput,
  scheduleNotice,
  scheduleReason,
  scheduleRefusal,
  scheduleTime,
  scheduleWarning,
  sendWaits,
  timeRefusal,
  unanswered,
  type SendSchedule,
} from "./send-schedule";
import type { SendAudience } from "./sends";

const NOW = new Date("2026-12-23T09:00:00Z");
const ZONE = process.env.TZ;
afterEach(() => {
  if (ZONE === undefined) delete process.env.TZ;
  else process.env.TZ = ZONE;
});

describe("a send's time", () => {
  it("is the club's clock with its offset, in any browser's zone", () => {
    for (const zone of ["Europe/Istanbul", "America/New_York", "Asia/Tokyo", "UTC"]) {
      process.env.TZ = zone;
      assert.deepEqual(scheduleTime({ day: "2026-12-24", time: "10:00" }, NOW), { ok: true, at: "2026-12-24T10:00:00+03:00" });
      assert.deepEqual(scheduleTime({ day: "2027-01-01", time: "00:05" }, NOW), { ok: true, at: "2027-01-01T00:05:00+03:00" });
      assert.deepEqual(scheduleInput("2026-12-31T21:05:00Z"), { day: "2027-01-01", time: "00:05" });
      assert.deepEqual(scheduleDays(new Date("2026-12-23T22:30:00Z")), { first: "2026-12-24", last: "2027-01-23" });
    }
  });

  it("is not made of a missing or a broken day or time", () => {
    const problem = (day: string, time: string) => {
      const result = scheduleTime({ day, time }, NOW);
      return result.ok ? null : result.problem;
    };
    assert.equal(problem("", ""), "Gün ve saat seç.");
    assert.equal(problem("2026-12-24", ""), "Saat seç.");
    assert.equal(problem("", "10:00"), "Gün seç.");
    assert.equal(problem("2026-13-45", "10:00"), "Gün seç.");
    assert.equal(problem("2026-12-24", "25:00"), "Saat seç.");
    assert.equal(problem("yarın", "sabah"), "Gün ve saat seç.");
  });

  it("is not one already past; how soon is too soon is the server's to say", () => {
    // 12:00 in Istanbul.
    assert.deepEqual(scheduleTime({ day: "2026-12-23", time: "12:00" }, NOW), { ok: false, problem: "Bu saat geçti; ileri bir saat seç." });
    assert.deepEqual(scheduleTime({ day: "2026-12-22", time: "23:55" }, NOW), { ok: false, problem: "Bu saat geçti; ileri bir saat seç." });
    assert.equal(scheduleTime({ day: "2026-12-23", time: "12:05" }, NOW).ok, true);
  });

  it("warns of the server's maintenance hour", () => {
    assert.match(scheduleWarning({ day: "2026-12-24", time: "03:30" }) ?? "", /bakım/);
    for (const time of ["", "02:55", "04:00"]) assert.equal(scheduleWarning({ day: "2026-12-24", time }), null);
  });
});

describe("a refused time", () => {
  it("names the time the server would take", () => {
    assert.equal(timeRefusal(new ApiError(400, "schedule.too_soon", undefined, { earliest: "2026-12-23T09:10:00Z" })), "En erken 23 Ara 2026 12:10 (İstanbul saati) seçilebilir.");
    assert.equal(timeRefusal(new ApiError(400, "schedule.too_far", undefined, { latest: "2027-01-22T09:00:00Z" })), "En geç 22 Oca 2027 12:00 (İstanbul saati) seçilebilir.");
    // The database's time has seconds: what is named is a minute the server takes.
    assert.match(timeRefusal(new ApiError(400, "schedule.too_soon", undefined, { earliest: "2026-12-23T09:10:00.4Z" })) ?? "", /^En erken 23 Ara 2026 12:11 /);
    assert.match(timeRefusal(new ApiError(400, "schedule.too_far", undefined, { latest: "2027-01-22T09:00:59Z" })) ?? "", /^En geç 22 Oca 2027 12:00 /);
  });

  it("says the rule when the server names no time, and is not any other refusal", () => {
    assert.match(timeRefusal(new ApiError(400, "schedule.too_soon")) ?? "", /en az 10 dakika/);
    assert.equal(timeRefusal(new ApiError(409, "schedule.firing")), null);
  });

  it("is said with what the server adds about the content", () => {
    assert.equal(scheduleRefusal(new ApiError(422, "schedule.content_invalid", undefined, { error: "map has no entry" })), "Posta bu içerikle oluşturulamıyor. (map has no entry)");
    assert.equal(scheduleRefusal(new ApiError(400, "schedule.variables_missing", undefined, { missing: ["EventName"] })), "Eksik alan var: Etkinlik adı.");
    assert.equal(scheduleRefusal(new ApiError(409, "schedule.firing_soon")), "Gidişine 2 dakikadan az kaldı; artık değiştirilemez.");
    assert.equal(scheduleRefusal(new ApiError(409, "schedule.approved")), "Bu gönderim onaylandı; yalnız saati değişir. Metni değiştirmek için iptal edip yeniden kur.");
  });
});

describe("a request whose outcome is not known", () => {
  it("had no answer, or an error of the server's own; a refusal is known", () => {
    assert.equal(unanswered(new ApiError(0, "network")), "Sunucudan yanıt gelmedi.");
    assert.equal(unanswered(new ApiError(502, "http.502")), "Sunucu bir hatayla yanıt verdi (HTTP 502).");
    assert.match(unanswered(new ApiError(408, "http.408")) ?? "", /HTTP 408/);
    for (const status of [400, 401, 403, 404, 409, 422, 429]) assert.equal(unanswered(new ApiError(status, "x")), null);
  });
});

const LIST: SendAudience = { kind: "mailing_list", mail_list_id: "l", name: "Tüm üyeler", source: "internal", recipient_full_name: null, recipient_email: null };
const schedule = (rest: Partial<SendSchedule> = {}): SendSchedule => ({ scheduled_at: "2026-12-24T07:00:00Z", state: "scheduled", ...rest });
const send = (rest: Partial<SendSchedule> = {}, cancelled_at: string | null = null) => ({ schedule: schedule(rest), cancelled_at, audience: LIST });

describe("a scheduled send's page", () => {
  it("tells the one that waits from the one that went", () => {
    assert.equal(sendWaits(send()), true);
    assert.equal(sendWaits(send({ state: "firing" })), true);
    for (const state of ["scheduled", "firing", "fire_failed", "cancelled"] as const) assert.equal(neverWentOut(send({ state })), true);
    assert.equal(neverWentOut(send({ state: "fired" })), false);
    assert.equal(neverWentOut({ schedule: null }), false);
    assert.equal(neverWentOut({}), false);
  });

  it("says when it goes, on the club's clock", () => {
    assert.equal(scheduleNotice(send())?.title, "Gidiş: 24 Ara 2026 10:00 (İstanbul saati)");
  });

  it("says why it could not go yet, and when it is tried again", () => {
    const notice = scheduleNotice(send({ error: "keycloak_unavailable", next_attempt_at: "2026-12-24T07:05:00Z" }));
    assert.equal(notice?.tone, "warning");
    assert.match(notice?.text ?? "", /Kimlik sunucusu yanıt vermedi\. Sıradaki deneme: 24 Ara 2026 10:05/);
  });

  it("says a send that was given up reached no one, with the reason", () => {
    const notice = scheduleNotice(send({ state: "fire_failed", error: "audience_empty" }));
    assert.equal(notice?.tone, "danger");
    assert.match(notice?.text ?? "", /kimse yok \(hesap kapalı, e-posta yok ya da doğrulanmamış\)\. Kimseye posta gitmedi/);
    assert.equal(scheduleReason("membership_year_over"), "Seçilen üyelik yılı artık geçerli değil. Haberi yeniden gönder ve kitleyi yeniden seç.");
    assert.equal(scheduleReason("yeni_neden"), "Nedeni bilinmiyor.");
  });

  it("says a cancelled one was cancelled before it went, and nothing once it went or for a send that went at once", () => {
    assert.match(scheduleNotice(send({ state: "cancelled" }, "2026-12-23T10:00:00Z"))?.text ?? "", /gitmeden iptal edildi/);
    assert.equal(scheduleNotice(send({ state: "fired" })), null);
    assert.equal(scheduleNotice({ schedule: null, cancelled_at: null, audience: LIST }), null);
  });

  it("can be changed until 2 minutes before its time, not while it is tried again after it", () => {
    assert.equal(editableUntil(send()), Date.parse("2026-12-24T06:58:00Z"));
    assert.equal(editableUntil(send({ next_attempt_at: "2026-12-24T07:05:00Z" })), Date.parse("2026-12-24T06:58:00Z"));
    assert.match(lateNote(send(), Date.parse("2026-12-24T06:59:00Z")), /2 dakikadan az kaldı/);
    assert.match(lateNote(send(), Date.parse("2026-12-24T07:00:00Z")), /Gidiş saati geldi/);
  });

  it("goes at its time, or at its next attempt; one that does not wait goes at none", () => {
    assert.equal(goesAt(send()), Date.parse("2026-12-24T07:00:00Z"));
    assert.equal(goesAt(send({ next_attempt_at: "2026-12-24T07:05:00Z" })), Date.parse("2026-12-24T07:05:00Z"));
    for (const state of ["fired", "fire_failed", "cancelled"] as const) assert.equal(goesAt(send({ state })), null);
    assert.equal(goesAt({}), null);
  });

  it("sends a change to the schedule alone", async () => {
    const { api, calls } = scriptedClient(json(200, { id: "x" }));
    await changeSchedule(api, "x", { scheduled_at: "2026-12-25T10:00:00+03:00" });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/x/schedule`);
    assert.equal(calls[0].method, "PATCH");
  });
});
