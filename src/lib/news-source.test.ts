/**
 * A News send on its page: who it went to and its version in words, the
 * record's other sends, and "Eksik kalanlara gönder" — who is offered it and
 * on which sends, what its dialog says, the answer and the refusals.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api/errors";
import { json, scriptedClient, TEST_BASE_URL } from "./api/testing";
import {
  fetchNewsSends,
  newsTitle,
  newsVersionText,
  offersResend,
  resendMissing,
  resendPlan,
  resendRefusal,
  resendResultText,
  type NewsSource,
} from "./news-source";
import { accessOf } from "./roles";
import { sendControls } from "./send-controls";
import { sendAudienceLabel, type Send } from "./sends";

const ID = "e69521e9-b026-47a1-a96e-cce12f5b7bfd";
const READS = ["skynotify:access", "skynotify:mails:read"] as const;
/** ADMIN and YK. */
const DIRECT = accessOf([...READS, "skynotify:mails:write", "skynotify:mails:send"]).can;

const SOURCE: NewsSource = {
  kind: "news",
  ref: "news:bahar-kayitlari",
  slug: "bahar-kayitlari",
  version: 3,
  current_version: 4,
  current_state: "published",
  audience_type: "members",
  teams: [],
  resend_of: null,
};

function send(overrides: Partial<Send> = {}): Send {
  return {
    id: ID,
    created_at: "2026-12-02T10:00:00Z",
    sent_by: "someone",
    template_id: null,
    template_name: "Haber",
    template_key: "club.news",
    mail_list_id: null,
    mail_list_name: null,
    // As the API gives it: the first recipient, as a single mail's.
    audience: { kind: "single", mail_list_id: null, name: null, source: null, recipient_full_name: "Deneme Bir", recipient_email: "bir@example.test" },
    status: "sent",
    recipient_counts: { pending: 0, processing: 0, sent: 40, failed: 0 },
    content_access: "available",
    source: SOURCE,
    ...overrides,
  };
}

describe("a News send's audience", () => {
  it("is who it was for, not its first recipient", () => {
    assert.equal(sendAudienceLabel(send()).name, "Kayıtlı herkes");
    assert.equal(sendAudienceLabel(send()).detail, null);
    const teams = (...paths: string[]) => sendAudienceLabel(send({ source: { ...SOURCE, audience_type: "teams", teams: paths } })).name;
    assert.equal(teams("/UYELER/YAZILIM/WEBLAB", "/UYELER/YAZILIM/AIRLAB"), "WEBLAB, AIRLAB");
    assert.equal(teams("/UYELER/A", "/UYELER/B", "/UYELER/C", "/UYELER/D", "/UYELER/E"), "A, B, C +2 ekip");
  });

  it("leaves any other send's as it is", () => {
    assert.equal(sendAudienceLabel(send({ source: null })).name, "Deneme Bir");
  });

  it("does not take its controls away: it went to many", () => {
    const going = { recipient_counts: { pending: 5, processing: 0, sent: 1, failed: 0 } };
    assert.deepEqual(sendControls(send(going), { can: DIRECT, sub: "x" }), ["pause", "cancel"]);
    assert.deepEqual(sendControls(send({ ...going, source: null }), { can: DIRECT, sub: "x" }), []);
  });
});

describe("the record and its version", () => {
  it("says what was sent, and what the record is now when that differs", () => {
    assert.equal(newsVersionText(SOURCE), "v3 gönderildi · kayıt şimdi v4");
    assert.equal(newsVersionText({ ...SOURCE, current_version: 3 }), "v3 gönderildi");
    assert.equal(newsVersionText({ ...SOURCE, current_version: null, current_state: "not_published" }), "v3 gönderildi · kayıt yayında değil");
    assert.equal(newsVersionText({ ...SOURCE, current_version: null, current_state: "unavailable" }), "v3 gönderildi");
  });

  it("names the record by its title while the content is kept", () => {
    assert.equal(newsTitle(send({ body_variables: { Title: " Bahar kayıtları " } })), "Bahar kayıtları");
    assert.equal(newsTitle(send({ body_variables: null })), null);
  });

  it("reads the record's sends by its source", async () => {
    const { api, calls } = scriptedClient(json(200, [send()], { "X-Total-Count": "1" }));
    const page = await fetchNewsSends(api, SOURCE.ref);
    assert.equal(page.total, 1);
    assert.equal(calls[0]?.url, `${TEST_BASE_URL}/mail_tasks?source=news%3Abahar-kayitlari&_start=0&_end=100`);
  });
});

describe("Eksik kalanlara gönder", () => {
  it("is a direct sender's", () => {
    assert.equal(offersResend(send(), DIRECT), true);
    for (const roles of [READS, [...READS, "skynotify:mails:write"], [...READS, "skynotify:mails:send"], [...READS, "skynotify:mails:approve"]]) {
      assert.equal(offersResend(send(), accessOf([...roles]).can), false, roles.join(" "));
    }
  });

  it("is for a News send with nothing left to go out and its content kept, a cancelled one too", () => {
    assert.equal(offersResend(send({ source: null }), DIRECT), false);
    assert.equal(offersResend(send({ cancelled_at: "2026-12-02T11:00:00Z" }), DIRECT), true);
    // Going out, paused with some waiting, or a cancel's last mails.
    assert.equal(offersResend(send({ recipient_counts: { pending: 1, processing: 0, sent: 1, failed: 0 } }), DIRECT), false);
    assert.equal(offersResend(send({ cancelled_at: "2026-12-02T11:00:00Z", recipient_counts: { pending: 0, processing: 1, sent: 1, failed: 3 } }), DIRECT), false);
    for (const content_access of ["expired", "not_kept", "masked", undefined] as const) assert.equal(offersResend(send({ content_access }), DIRECT), false);
  });

  it("says who gets it, the version that goes when the record has another, and that a retry's recipients are not in it", () => {
    assert.deepEqual(resendPlan(send({ source: { ...SOURCE, current_version: 3 } })), ["Haberi hiç almamış olanlara gider."]);
    assert.deepEqual(resendPlan(send({ retryable: 2 })), [
      "Haberi hiç almamış olanlara gider.",
      "Kayıt şimdi v4. Giden sürüm: v3.",
      "Başarısız 2 alıcı dahil değil; onları yeniden dene.",
    ]);
    assert.equal(resendPlan(send({ source: { ...SOURCE, current_version: null, current_state: "not_published" } }))[1], "Kayıt artık yayında değil. Giden sürüm: v3.");
  });

  it("asks the backend for it, with no body", async () => {
    const { api, calls } = scriptedClient(json(201, { id: "yeni", queued: 3, failed: 0 }));
    assert.equal((await resendMissing(api, ID)).id, "yeni");
    assert.equal(calls[0]?.method, "POST");
    assert.equal(calls[0]?.url, `${TEST_BASE_URL}/news_sends/${ID}/resend-missing`);
  });

  it("says how many it went to", () => {
    assert.equal(resendResultText({ queued: 3, failed: 0 }), "Eksik kalan 3 alıcı sıraya alındı.");
    assert.equal(resendResultText({ queued: 3, failed: 1 }), "Eksik kalan 3 alıcı sıraya alındı. 1 alıcıya posta gidemiyor.");
    assert.equal(resendResultText({ queued: 0, failed: 0 }), "Ek gönderim oluşturuldu.");
  });

  it("says why it was refused, and names the extra send still going out", () => {
    const refusal = (status: number, code: string, params?: Record<string, unknown>) => resendRefusal(new ApiError(status, code, "x", params));
    assert.deepEqual(refusal(422, "news_send.no_recipients", { counts: {} }), { text: "Eksik kalan alıcı yok.", openId: null });
    assert.equal(refusal(422, "news_send.no_recipients", { counts: {}, failed: 2 }).text, "Eksik kalan 2 alıcının hiçbirine posta gidemiyor.");
    assert.deepEqual(refusal(409, "news_send.resend_open", { task_id: "ek" }), { text: "Bu kitleye bir ek gönderim sürüyor.", openId: "ek" });
    // The send itself: there is nowhere else to go.
    assert.deepEqual(refusal(409, "news_send.still_sending", { task_id: ID }), { text: "Gönderim daha bitmedi. Bitince yeniden dene.", openId: null });
    assert.equal(refusal(409, "news_send.content_cleared").text, "Gönderimin içeriği silindi; yeniden gönderilemez.");
    assert.equal(refusal(400, "news_send.team_unknown").text, "Kitledeki ekiplerden biri artık yok.");
  });
});
