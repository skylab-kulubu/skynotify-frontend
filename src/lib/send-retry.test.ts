/**
 * Retrying a send's failures: who sees the button and its N, what the
 * dialog says goes back and what stays, the uncertain rows only to who
 * oversees every send, the answer and the refusals in words, and a row's
 * reason and retries as badges.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import { accessOf } from "./roles";
import {
  FAILURE_CLASS_LABEL,
  failuresText,
  leftText,
  mayRetry,
  offersUncertain,
  retryButton,
  retryableUncertain,
  retryErrorText,
  retryFailed,
  retryPlan,
  retryResultText,
  rowRetryBadges,
  uncertainCount,
  type FailureCounts,
  type RetryViewer,
} from "./send-retry";
import type { Send } from "./sends";

const SENDER = "31ef736f-72da-4a40-8791-d523199cf9f0";
const WRITER = accessOf(["skynotify:access", "skynotify:mails:read", "skynotify:mails:write"]).can;
const APPROVER = accessOf(["skynotify:access", "skynotify:mails:read", "skynotify:mails:approve"]).can;
/** YK: a direct sender (mails:write and mails:send). */
const ANNOUNCER = accessOf(["skynotify:access", "skynotify:mails:read", "skynotify:mails:write", "skynotify:mails:send"]).can;
const WATCHER = accessOf(["skynotify:access", "skynotify:mails:read"]).can;

const NONE: FailureCounts = { transient: 0, permanent: 0, suppressed: 0, preference: 0, reserved: 0, render: 0, cancelled: 0, uncertain: 0 };

function send(overrides: Partial<Send> = {}): Send {
  return {
    id: "40000000-0000-4000-8000-00000000000a",
    created_at: "2026-12-02T10:00:00Z",
    sent_by: SENDER,
    template_id: null,
    template_name: "Aralık bülteni",
    template_key: null,
    mail_list_id: null,
    mail_list_name: null,
    audience: { kind: "mailing_list", mail_list_id: "l", name: "GECEKODU üyeleri", source: "internal", recipient_full_name: null, recipient_email: null },
    status: "failed",
    recipient_counts: { pending: 0, processing: 0, sent: 4, failed: 6 },
    failures: { ...NONE, transient: 3, permanent: 1, suppressed: 1, uncertain: 1 },
    uncertain: 1,
    retryable: 2,
    retry_rounds: 0,
    ...overrides,
  };
}

describe("a send's failures by class", () => {
  it("counts every class that occurs, the one a retry takes back first", () => {
    assert.equal(failuresText({ ...NONE, uncertain: 1, permanent: 2, transient: 3, preference: 4, cancelled: 5 }), "3 geçici hata · 2 kalıcı ret · 4 tercihi kapalı ya da izni yok · 5 iptal · 1 gitmiş olabilir");
    assert.equal(failuresText(NONE), "");
  });

  it("counts a class it does not know as diğer, so the parts add up, and offers no retry for it", () => {
    const failures = { ...NONE, permanent: 2, greylisted: 3, quarantined: 1 };
    assert.equal(failuresText(failures), "2 kalıcı ret · 4 diğer");
    const value = send({ failures, uncertain: 0, retryable: 0, retryable_uncertain: 0 });
    assert.equal(label(value, { can: APPROVER, sub: SENDER }), null);
    assert.deepEqual(retryPlan(send({ failures: { ...failures, transient: 1 }, uncertain: 0, retryable: 1 }), true), { count: 1, stays: "2 kalıcı ret · 4 diğer" });
  });
});

const label = (value: Send, viewer: RetryViewer) => retryButton(value, viewer)?.label ?? null;

describe("who sees Başarısızları yeniden dene", () => {
  it("the sender with mails:write, on their own send", () => {
    assert.equal(label(send(), { can: WRITER, sub: SENDER }), "Başarısızları yeniden dene (2)");
    assert.equal(label(send(), { can: WRITER, sub: "someone-else" }), null);
    assert.equal(label(send(), { can: WRITER, sub: null }), null);
  });

  it("who oversees every send, on any send; a direct sender too", () => {
    assert.equal(label(send(), { can: APPROVER, sub: "someone-else" }), "Başarısızları yeniden dene (2)");
    assert.equal(label(send(), { can: ANNOUNCER, sub: "someone-else" }), "Başarısızları yeniden dene (2)");
  });

  it("no one who only reads the sends, nor anyone without access", () => {
    assert.equal(label(send(), { can: WATCHER, sub: SENDER }), null);
    assert.equal(mayRetry(send(), { can: accessOf(["skynotify:mails:approve"]).can, sub: SENDER }), false);
  });

  it("only while something would go back: not at 0, nor from a backend before the retry", () => {
    assert.equal(label(send({ retryable: 0 }), { can: APPROVER, sub: SENDER }), null);
    assert.equal(label(send({ retryable: undefined }), { can: APPROVER, sub: SENDER }), null);
  });

  it("with only uncertain rows left, to who oversees every send alone, when the backend says how many would go back", () => {
    const onlyUncertain = send({ retryable: 0, retryable_uncertain: 1 });
    assert.deepEqual(retryButton(onlyUncertain, { can: APPROVER, sub: "x" }), { label: "Gitmiş olabilecekleri yeniden dene (1)", onlyUncertain: true });
    assert.equal(label(onlyUncertain, { can: WRITER, sub: SENDER }), null);
    assert.equal(label(onlyUncertain, { can: ANNOUNCER, sub: SENDER }), null);
    assert.equal(label(send({ retryable: 0, retryable_uncertain: 0 }), { can: APPROVER, sub: SENDER }), null);
    // A backend before #166: as before.
    assert.equal(label(send({ retryable: 0, retryable_uncertain: undefined }), { can: APPROVER, sub: SENDER }), null);
  });
});

describe("the uncertain rows", () => {
  it("are offered to who oversees every send, when there are some", () => {
    assert.equal(offersUncertain(send(), APPROVER), true);
    assert.equal(offersUncertain(send({ uncertain: 0, failures: NONE }), APPROVER), false);
  });

  it("are never offered to the sender or to a direct sender", () => {
    assert.equal(offersUncertain(send(), WRITER), false);
    assert.equal(offersUncertain(send(), ANNOUNCER), false);
  });

  it("are offered only when some would go back, once the backend says", () => {
    assert.equal(offersUncertain(send({ retryable_uncertain: 0 }), APPROVER), false);
    assert.equal(retryableUncertain(send({ retryable_uncertain: 0 })), 0);
    assert.equal(retryableUncertain(send({ retryable_uncertain: undefined })), 1);
  });

  it("are counted from `uncertain`, else from the failures, else none", () => {
    assert.equal(uncertainCount(send({ uncertain: 4 })), 4);
    assert.equal(uncertainCount(send({ uncertain: undefined, failures: { ...NONE, uncertain: 2 } })), 2);
    assert.equal(uncertainCount(send({ uncertain: undefined, failures: undefined })), 0);
  });
});

describe("what the dialog says", () => {
  it("how many go back, and what stays by class; a temporary failure past its retries as artık denenemez", () => {
    assert.deepEqual(retryPlan(send(), false), { count: 2, stays: "1 kalıcı ret · 1 engellenen adres · 1 gitmiş olabilir · 1 deneme hakkı bitti" });
  });

  it("with the uncertain rows, they go back and stay out of the list", () => {
    assert.deepEqual(retryPlan(send(), true), { count: 3, stays: "1 kalıcı ret · 1 engellenen adres · 1 deneme hakkı bitti" });
  });

  it("an uncertain row that cannot go back stays, with the box ticked", () => {
    assert.deepEqual(retryPlan(send({ uncertain: 2, failures: { ...NONE, transient: 2, uncertain: 2 }, retryable_uncertain: 1 }), true), {
      count: 3,
      stays: "1 gitmiş olabilir",
    });
  });

  it("nothing that stays, nothing to say", () => {
    assert.deepEqual(retryPlan(send({ failures: { ...NONE, transient: 2 }, uncertain: 0 }), false), { count: 2, stays: "" });
  });
});

describe("the answer", () => {
  it("asks for the send's retry, the uncertain rows as asked", async () => {
    const { api, calls } = scriptedClient(json(200, { requeued: 3, left: {}, round: 1, paused: false }));
    const result = await retryFailed(api, "40000000-0000-4000-8000-00000000000a", true);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/40000000-0000-4000-8000-00000000000a/retry-failed`);
    assert.equal(calls[0].method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0].body)), { include_uncertain: true });
    assert.equal(result.requeued, 3);
  });

  it("says how many went back and what stayed", () => {
    assert.equal(
      retryResultText({ requeued: 2, left: { permanent: 1, suppressed: 1, uncertain: 1, exhausted: 1, preference: 0 }, round: 1, paused: false }),
      "2 alıcı yeniden sıraya alındı. Denenmeyen: 1 kalıcı ret · 1 engellenen adres · 1 gitmiş olabilir · 1 deneme hakkı bitti.",
    );
    assert.equal(retryResultText({ requeued: 1200, left: {}, round: 2, paused: false }), "1.200 alıcı yeniden sıraya alındı.");
  });

  it("on a paused send, that they go once it is resumed", () => {
    assert.equal(retryResultText({ requeued: 2, left: {}, round: 1, paused: true }), "2 alıcı yeniden sıraya alındı. Gönderim duraklatılmış; sürdürünce gider.");
  });

  it("names every reason a row may stay", () => {
    assert.equal(leftText({ content_gone: 1, attachment_gone: 2, render: 1, reserved: 1, cancelled: 3 }), "1 örnek adres · 1 oluşturulamadı · 3 iptal · 1 içeriği silinmiş · 2 eki silinmiş");
  });
});

describe("a refused retry", () => {
  it("nothing to retry says why, from params.left", () => {
    const error = new ApiError(409, "mail_task.nothing_to_retry", "x", { left: { permanent: 2, exhausted: 1 } });
    assert.equal(retryErrorText(error), "Yeniden denenecek alıcı kalmadı. Denenmeyen: 2 kalıcı ret · 1 deneme hakkı bitti.");
    assert.equal(retryErrorText(new ApiError(409, "mail_task.nothing_to_retry")), "Yeniden denenecek alıcı kalmadı.");
  });

  it("the retry's own words where the pause and cancel's would mislead", () => {
    assert.equal(retryErrorText(new ApiError(409, "mail_task.cancelled")), "Gönderim iptal edildi; yeniden denenemez.");
    assert.equal(retryErrorText(new ApiError(409, "mail_task.not_bulk")), "Tekil posta yeniden denenemez.");
  });

  it("the window, the content and the role in words", () => {
    assert.equal(retryErrorText(new ApiError(409, "mail_task.retry_window_passed")), "Gönderimin üzerinden 7 günden çok geçti; yeniden denenemez.");
    assert.equal(retryErrorText(new ApiError(409, "mail_task.content_cleared")), "Gönderimin içeriği silindi; yeniden denenemez.");
    assert.equal(retryErrorText(new ApiError(403, "mail_task.retry_uncertain_forbidden")), "Gitmiş olabilecek postaları yalnız onaycı yeniden dener.");
    assert.equal(retryErrorText(new ApiError(403, "server.forbidden")), "Bu işlem için yetkin yok.");
  });
});

describe("a recipient's row", () => {
  it("shows its reason and its retries by hand", () => {
    assert.deepEqual(rowRetryBadges({ failure_class: "permanent", manual_retries: 0 }), [{ key: "class", label: "Kalıcı ret", tone: "danger" }]);
    assert.deepEqual(rowRetryBadges({ failure_class: "uncertain", manual_retries: 2 }), [
      { key: "class", label: "Gitmiş olabilir", tone: "warning" },
      { key: "retries", label: "Yeniden denendi (2)", tone: "neutral" },
    ]);
  });

  it("says why a mail that went out came back, and once why one was refused", () => {
    assert.deepEqual(rowRetryBadges({ failure_class: null, undelivered: true, undelivered_reason: "mailbox_full" }), [
      { key: "returned", label: "Posta kutusu dolu", tone: "danger" },
    ]);
    // A backend before the reason counted only addresses that do not exist.
    assert.equal(rowRetryBadges({ failure_class: null, undelivered: true })[0]?.label, "Adres yok");
    assert.deepEqual(rowRetryBadges({ failure_class: "permanent", undelivered: true, undelivered_reason: "no_address" }), [
      { key: "class", label: "Kalıcı ret", tone: "danger" },
    ]);
    assert.deepEqual(rowRetryBadges({ failure_class: null, undelivered: false, undelivered_reason: null }), []);
  });

  it("tells who gave no consent, and whose account cannot be asked, from who said no", () => {
    const badge = (error: string | null) => rowRetryBadges({ failure_class: "preference", error })[0]?.label;
    assert.equal(badge("suppressed: no_announcement_consent"), "Duyuru izni yok");
    assert.equal(badge("suppressed: no_promotional_consent"), "Tanıtım izni yok");
    assert.equal(badge("preference: inactive"), "Hesabı kapalı");
    assert.equal(badge("preference: ambiguous"), "Adres birden çok hesapta");
    assert.equal(badge("preference: opted_out"), "Almak istemiyor");
    assert.equal(badge("suppressed: unsubscribed"), "Almak istemiyor");
    assert.equal(badge(null), "Almak istemiyor");
  });

  it("says that the person got the mail at another of their addresses, not that they have no permission", () => {
    assert.deepEqual(rowRetryBadges({ failure_class: "same_person", error: "suppressed: same_person" }), [
      { key: "class", label: "Aynı kişinin öteki adresi kullanıldı", tone: "neutral" },
    ]);
    assert.equal(failuresText({ ...NONE, permanent: 1, same_person: 2 }), "1 kalıcı ret · 2 öteki adresi kullanılan");
  });

  it("shows nothing for a row that did not fail and was not retried, or a class it does not know", () => {
    assert.deepEqual(rowRetryBadges({ failure_class: null, manual_retries: 0 }), []);
    assert.deepEqual(rowRetryBadges({ failure_class: "toString" }), []);
  });

  it("every class has a label", () => {
    assert.deepEqual(Object.keys(FAILURE_CLASS_LABEL).sort(), ["cancelled", "permanent", "preference", "render", "reserved", "same_person", "suppressed", "transient", "uncertain"]);
    assert.equal(FAILURE_CLASS_LABEL.transient, "Geçici hata");
  });
});
