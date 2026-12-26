/**
 * A send's history as its Geçmiş tab tells it (skynotify-backend B3,
 * `GET /mail_tasks/{id}/events`): who did what, when, and the numbers.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import { ERASED_PERSON, ERASED_SUBJECT } from "./people";
import { actorName, eventCounts, eventLine, eventScheduleNote, eventTime, eventTone, fetchSendEvents, waitedAfterApproval, type SendEvent } from "./send-events";

const SEND = "e69521e9-b026-47a1-a96e-cce12f5b7bfd";
const AYSE = { kind: "person", sub: "7d1c0000-0000-4000-8000-000000000001", name: "Ayşe Yılmaz" } as const;

const event = (kind: SendEvent["kind"], rest: Partial<SendEvent> = {}): SendEvent => ({ kind, at: "2026-11-25T10:05:00Z", ...rest });

describe("reading a send's history", () => {
  it("asks for the send's events", async () => {
    const { api, calls } = scriptedClient(json(200, [event("created", { actor: AYSE })]));
    const events = await fetchSendEvents(api, SEND);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/${SEND}/events`);
    assert.equal(events.length, 1);
  });

  it("reads a null answer as no events", async () => {
    const { api } = scriptedClient(json(200, null));
    assert.deepEqual(await fetchSendEvents(api, SEND), []);
  });

  it("reports a malformed id as the missing send it is, without asking", async () => {
    const { api, calls } = scriptedClient();
    await assert.rejects(fetchSendEvents(api, "nope"), (error: unknown) => error instanceof ApiError && error.status === 404);
    assert.equal(calls.length, 0);
  });
});

describe("who did it", () => {
  it("names a person, a service, and Notify", () => {
    assert.equal(actorName(AYSE), "Ayşe Yılmaz");
    assert.equal(actorName({ kind: "service", sub: "svc", name: "core" }), "core");
    assert.equal(actorName({ kind: "system", sub: null, name: null }), "Notify");
    assert.equal(actorName(null), "Notify");
  });

  it("says Silinmiş kullanıcı for an erased account", () => {
    assert.equal(actorName({ kind: "person", sub: "x", name: ERASED_PERSON, deleted: true }), ERASED_PERSON);
    assert.equal(actorName({ kind: "person", sub: ERASED_SUBJECT, name: null }), ERASED_PERSON);
  });

  it("does not invent a name Keycloak did not give in time", () => {
    assert.equal(actorName({ kind: "person", sub: "x", name: null }), "Adı bilinmiyor");
  });
});

describe("the event's line", () => {
  it("puts the person first for what they did", () => {
    assert.deepEqual(eventLine(event("created", { actor: AYSE })), { who: "Ayşe Yılmaz", what: "oluşturdu" });
    assert.deepEqual(eventLine(event("paused", { actor: AYSE, reason: "operator" })), { who: "Ayşe Yılmaz", what: "duraklattı" });
    assert.deepEqual(eventLine(event("resumed", { actor: AYSE })), { who: "Ayşe Yılmaz", what: "sürdürdü" });
    assert.deepEqual(eventLine(event("cancelled", { actor: AYSE })), { who: "Ayşe Yılmaz", what: "kalanları iptal etti" });
  });

  it("says what Notify did by itself without a name", () => {
    assert.deepEqual(eventLine(event("queued")), { who: null, what: "Sıraya alındı" });
    assert.deepEqual(eventLine(event("finished")), { who: null, what: "Bitti" });
    assert.deepEqual(eventLine(event("bounced")), { who: null, what: "Geri döndü" });
    assert.deepEqual(eventLine(event("retried")), { who: null, what: "Yeniden denendi" });
    assert.deepEqual(eventLine(event("paused", { reason: "failure_rate" })), { who: null, what: "Hatalar çoğaldı, kendiliğinden duraklatıldı" });
  });

  it("reads a Mail onayı step as the request's own history does", () => {
    assert.deepEqual(eventLine(event("approval_submitted", { actor: AYSE })), { who: "Ayşe Yılmaz", what: "onaya sundu" });
    assert.deepEqual(eventLine(event("approval_approved", { actor: AYSE })), { who: "Ayşe Yılmaz", what: "onayladı; gönderildi" });
  });
});

describe("a retry of the failures (motor 05)", () => {
  it("says who retried them, and that the mails that may have gone out went too", () => {
    assert.deepEqual(eventLine(event("retry_requested", { actor: AYSE })), { who: "Ayşe Yılmaz", what: "başarısızları yeniden denedi" });
    assert.deepEqual(eventLine(event("retry_requested", { actor: AYSE, reason: "with_uncertain" })), {
      who: "Ayşe Yılmaz",
      what: "gitmiş olabilecekler dahil başarısızları yeniden denedi",
    });
    assert.deepEqual(eventLine(event("retry_requested", { actor: null })), { who: null, what: "Başarısızlar yeniden denendi" });
  });

  it("tells how many went back", () => {
    assert.deepEqual(eventCounts(event("retry_requested", { counts: { requeued: 12 } })), ["12 alıcı yeniden sıraya alındı"]);
    assert.equal(eventTone(event("retry_requested")), "neutral");
  });
});

describe("the numbers", () => {
  it("tells only the numbers that are there", () => {
    assert.deepEqual(eventCounts(event("queued", { counts: { recipients: 1532 } })), ["1.532 alıcı"]);
    assert.deepEqual(eventCounts(event("finished", { counts: { sent: 10, failed: 0, skipped: 2, cancelled: 0, retries: 1 } })), [
      "10 gönderildi",
      "2 gönderilmedi",
      "1 alıcı yeniden denendi",
    ]);
    assert.deepEqual(eventCounts(event("cancelled", { counts: { cancelled: 5 } })), ["5 alıcıya gitmedi"]);
    assert.deepEqual(eventCounts(event("bounced", { counts: { bounced: 2 } })), ["2 alıcı: adres yok"]);
    assert.deepEqual(eventCounts(event("retried", { counts: { retries: 3 } })), ["3 deneme"]);
    assert.deepEqual(eventCounts(event("created")), []);
  });
});

describe("when", () => {
  it("is the moment, in the club's time", () => {
    assert.equal(eventTime(event("created")), "25 Kas 2026 13:05");
  });

  it("is a retry hour's first and last, the day said once", () => {
    assert.equal(eventTime({ at: "2026-11-25T10:05:00Z", until: "2026-11-25T10:50:00Z" }), "25 Kas 2026 13:05 – 13:50");
    assert.equal(eventTime({ at: "2026-11-25T20:30:00Z", until: "2026-11-25T21:10:00Z" }), "25 Kas 2026 23:30 – 26 Kas 2026 00:10");
  });
});

describe("the colour of a mark", () => {
  it("marks a pause, a cancel, a failure and the end", () => {
    assert.equal(eventTone(event("paused")), "warning");
    assert.equal(eventTone(event("cancelled")), "danger");
    assert.equal(eventTone(event("bounced")), "danger");
    assert.equal(eventTone(event("finished", { counts: { sent: 3 } })), "success");
    assert.equal(eventTone(event("finished", { counts: { sent: 3, failed: 1 } })), "warning");
    assert.equal(eventTone(event("created")), "neutral");
  });
});

describe("a schedule", () => {
  it("tells who set and changed it, with the time it was given", () => {
    const scheduled = event("scheduled", { actor: AYSE, scheduled_at: "2026-12-24T07:00:00Z" });
    assert.deepEqual(eventLine(scheduled), { who: "Ayşe Yılmaz", what: "zamanladı" });
    assert.equal(eventScheduleNote(scheduled), "Gidiş: 24 Ara 2026 10:00");
    assert.equal(eventLine(event("rescheduled", { actor: AYSE })).what, "değiştirdi");
  });

  it("tells that it went, or why it could not", () => {
    assert.deepEqual(eventLine(event("fired")), { who: null, what: "Zamanı geldi, sıraya alındı" });
    assert.deepEqual(eventCounts(event("fired", { counts: { recipients: 12 } })), ["12 alıcı"]);
    const failed = event("schedule_failed", { reason: "template_unavailable" });
    assert.equal(eventLine(failed).what, "Başlatılamadı");
    assert.equal(eventScheduleNote(failed), "Şablon arşivlenmiş.");
    assert.equal(eventTone(failed), "danger");
    assert.equal(eventScheduleNote(event("created")), null);
  });
});

describe("a send approved for a time of its own", () => {
  it("does not read its approval as the sending", () => {
    assert.equal(waitedAfterApproval([event("approval_approved"), event("approval_sent")]), true);
    assert.equal(waitedAfterApproval([event("approval_approved")]), false);
    const approved = event("approval_approved", { actor: AYSE });
    assert.doesNotMatch(eventLine(approved, { waited: true }).what, /gönder/i);
    assert.notEqual(eventLine(approved, { waited: true }).what, eventLine(approved).what);
  });
});
