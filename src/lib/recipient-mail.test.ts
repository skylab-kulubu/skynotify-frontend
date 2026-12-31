import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api/errors";
import {
  clickedButtons,
  clickNamer,
  contentOpens,
  contentText,
  deliveryFacts,
  hasButtonClicks,
  mailFailure,
  mailReturned,
  mailShownStatus,
  mailSteps,
  opensText,
  rememberSendView,
  sendViewHref,
  sourceLabel,
  type RecipientMail,
  type RecipientMailEvent,
} from "./recipient-mail";

const SEND = "0f5b8a52-1c1d-4f7e-9d61-3a2b1c0d9e8f";

const mail = (over: Partial<RecipientMail> = {}): RecipientMail => ({
  id: "b1c2d3e4-0000-4000-8000-000000000075",
  task_id: SEND,
  message_id: "<b1c2d3e4-0000-4000-8000-000000000075@notify.example.test>",
  recipient_full_name: "Ali Can",
  recipient_email: "ali.can@example.test",
  recipient_sub: null,
  status: "sent",
  failure_class: null,
  error: null,
  last_failure: null,
  attempts: 1,
  next_attempt_at: null,
  manual_retries: 0,
  skipped: false,
  queued_at: "2026-09-20T09:15:01Z",
  sent_at: "2026-09-20T09:15:40Z",
  undelivered: false,
  suppressed_but_sent: false,
  tracked: true,
  tracking_skip_reason: null,
  tracking_expired: false,
  content: "available",
  content_expires_at: "2026-12-19T09:15:00Z",
  events: [],
  ...over,
});

const button = (id: number, label: string, url: string, role: "content" | "system" | null = "content") => ({ id, position: id, url, label, label_source: "text" as const, role });
const click = (link: ReturnType<typeof button> | null, at = "2026-09-20T12:06:02Z", automated = false): RecipientMailEvent => ({
  kind: "click",
  at,
  source_class: automated ? "scanner_likely" : "browser",
  automated_likely: automated,
  link,
});

describe("mailFailure", () => {
  it("tells a backend without the route from a row not in the send", () => {
    const noRoute = new ApiError(404, "server.not_found", "The requested resource was not found.", { original_code: 404, original_message: "Cannot GET /v1/mail_tasks/x/queue/y" });
    assert.equal(mailFailure(noRoute), "no_route");
    assert.equal(mailFailure(new ApiError(405, "server.method_not_allowed")), "no_route");
    assert.equal(mailFailure(new ApiError(404, "server.not_found")), "not_found");
    assert.equal(mailFailure(new ApiError(400, "server.unknown_error", "Bad Request", { original_code: 400, original_message: "Bad Request" })), "not_found");
    assert.equal(mailFailure(new ApiError(400, "request.malformed")), "not_found");
    assert.equal(mailFailure(new ApiError(403, "server.forbidden")), "forbidden");
    assert.equal(mailFailure(new ApiError(500, "server.unknown_error")), "failed");
    assert.equal(mailFailure(new ApiError(0, "network")), "failed");
    assert.equal(mailFailure(new Error("boom")), "failed");
  });
});

describe("mailShownStatus", () => {
  it("reads an undelivered mail as not reached, an unknown status as pending", () => {
    assert.equal(mailShownStatus({ status: "sent", undelivered: true }), "failed");
    assert.equal(mailShownStatus({ status: "failed", undelivered: false, skipped: true }), "skipped");
    assert.equal(mailShownStatus({ status: "failed", undelivered: false, skipped: false }), "failed");
    assert.equal(mailShownStatus({ status: "processing", undelivered: false }), "processing");
    assert.equal(mailShownStatus({ status: "odd", undelivered: false }), "pending");
  });
});

describe("mailSteps", () => {
  const names = () => null;

  it("lists the delivery in order, a bounce with its codes and the suppression", () => {
    const steps = mailSteps(
      mail({
        events: [
          { kind: "queued", at: "2026-09-15T12:15:01Z" },
          { kind: "sent", at: "2026-09-15T12:15:20Z" },
          { kind: "bounced", at: "2026-09-15T12:16:05Z", bounce_kind: "hard", status: "5.1.1", smtp_code: 550, source: "dsn", recipient_matched: true },
          { kind: "suppressed", at: "2026-09-15T12:16:05Z", source: "dsn", reason_code: "5.1.1" },
        ],
      }),
      names,
    );
    assert.deepEqual(
      steps.map((step) => [step.kind, step.title, step.description, step.tone]),
      [
        ["queued", "Sıraya alındı", null, "neutral"],
        ["sent", "Gönderildi", "Posta sunucumuzdan çıktı.", "success"],
        ["bounced", "Geri döndü: adres yok", "5.1.1 · SMTP 550", "danger"],
        ["suppressed", "Adres engellendi", "Bu adrese bundan sonra posta gitmez · 5.1.1", "danger"],
      ],
    );
  });

  it("names a soft refusal, a delay, a report for another address, and a refusal of a mail that never went", () => {
    const steps = mailSteps(
      mail({
        events: [
          { kind: "bounced", at: "2026-09-15T12:15:20Z", bounce_kind: "hard", status: "5.1.1", smtp_code: 550, source: "smtp", recipient_matched: true },
          { kind: "bounced", at: "2026-09-15T12:16:05Z", bounce_kind: "soft", status: "4.2.2", smtp_code: 452 },
          { kind: "bounced", at: "2026-09-15T13:16:05Z", bounce_kind: "delay", status: "4.4.7", recipient_matched: false },
        ],
      }),
      names,
    );
    assert.deepEqual(
      steps.map((step) => [step.title, step.description, step.tone]),
      [
        ["Gönderilirken reddedildi", "5.1.1 · SMTP 550", "danger"],
        ["Geri döndü: posta kutusu dolu", "4.2.2 · SMTP 452", "danger"],
        ["Gecikme bildirimi", "4.4.7 · rapor başka bir adres için", "warning"],
      ],
    );
  });

  it("keeps an automatic open apart from a likely real one, each with its client", () => {
    const steps = mailSteps(
      mail({
        events: [
          { kind: "open", at: "2026-09-20T09:15:52Z", source_class: "apple_proxy_likely", automated_likely: true },
          { kind: "open", at: "2026-09-20T12:05:10Z", source_class: "browser", automated_likely: false },
          { kind: "open", at: "2026-09-20T12:05:10Z", source_class: "new_proxy", automated_likely: false },
        ],
      }),
      names,
    );
    assert.deepEqual(
      steps.map((step) => [step.kind, step.title, step.description]),
      [
        ["automated_open", "Otomatik açılma", "Apple Mail gizlilik koruması"],
        ["open", "Açıldı", "Tarayıcı"],
        ["open", "Açıldı", "new_proxy"],
      ],
    );
  });

  it("lists a click only on one of the mail's own buttons with a name", () => {
    const read = button(11, "Haberi oku", "https://yildizskylab.com/haber/eylul-bulteni");
    const frame = button(12, "SKY LAB", "https://yildizskylab.com/", "system");
    const before = button(13, "Kayıt", "https://example.test/k", null);
    const m = mail({ events: [click(read), click(frame), click(before), click(null), click(read, "2026-09-20T12:09:00Z", true)] });
    const steps = mailSteps(m, clickNamer(m));
    assert.deepEqual(
      steps.map((step) => [step.title, step.description, step.url]),
      [
        ["Tıkladı: Haberi oku", "yildizskylab.com/haber/eylul-bulteni", "https://yildizskylab.com/haber/eylul-bulteni"],
        ["Otomatik tıklama: Haberi oku", "yildizskylab.com/haber/eylul-bulteni · Güvenlik taraması", "https://yildizskylab.com/haber/eylul-bulteni"],
      ],
    );
  });

  it("names the skip and the content's opener, and leaves out a kind it does not know", () => {
    const steps = mailSteps(
      mail({
        events: [
          { kind: "skipped", at: "2026-09-20T09:15:01Z", reason: "preference" },
          { kind: "content_viewed", at: "2026-09-21T10:00:00Z", actor: { sub: "a", name: "Zeynep Arslan" }, masked_by: "none" },
          { kind: "content_viewed", at: "2026-09-21T11:00:00Z", actor: { sub: null, name: null }, masked_by: "variables" },
          { kind: "retry_requested", at: "2026-09-21T12:00:00Z" },
        ],
      }),
      names,
    );
    assert.deepEqual(
      steps.map((step) => [step.title, step.description]),
      [
        ["Gönderilmedi", "Almak istemiyor"],
        ["İçeriği açtı: Zeynep Arslan", null],
        ["İçeriği açtı: Adı bilinmiyor", "Maskeli hâliyle"],
      ],
    );
  });
});

describe("clickNamer", () => {
  it("tells two alike apart by the send's own list, and falls back to the recipient's clicks", () => {
    const top = button(1, "Kayıt ol", "https://example.test/k");
    const bottom = button(2, "Kayıt ol", "https://example.test/k");
    const m = mail({ events: [click(bottom)] });
    assert.equal(clickNamer(m, [top, bottom])(bottom), "Kayıt ol · altta");
    assert.equal(clickNamer(m)(bottom), "Kayıt ol");
    // A send list from before B-2 (no role) names nothing: the recipient's own clicks do.
    assert.equal(clickNamer(m, [{ id: 1, position: 1 }, { id: 2, position: 2 }])(bottom), "Kayıt ol");
  });

  it("names nothing that is not the mail's own button", () => {
    const m = mail({ events: [click(button(3, "x", "https://e.test/x", "system"))] });
    const nameOf = clickNamer(m);
    assert.equal(nameOf(button(3, "x", "https://e.test/x", "system")), null);
    assert.equal(nameOf(null), null);
    assert.equal(hasButtonClicks(m), false);
  });
});

describe("clickedButtons", () => {
  it("lists each button a person clicked once, in order, not a machine's", () => {
    const read = button(11, "Haberi oku", "https://e.test/h");
    const event = button(12, "Etkinlik sayfası", "https://e.test/e");
    const m = mail({ events: [click(read), click(event), click(read), click(button(13, "Bot", "https://e.test/b"), undefined, true)] });
    assert.deepEqual(clickedButtons(m, clickNamer(m)), ["Haberi oku", "Etkinlik sayfası"]);
    assert.equal(hasButtonClicks(m), true);
  });
});

describe("opensText", () => {
  it("counts likely real and automatic opens", () => {
    assert.equal(
      opensText(
        mail({
          events: [
            { kind: "open", at: "1", automated_likely: true },
            { kind: "open", at: "2", automated_likely: false },
            { kind: "open", at: "3", automated_likely: false },
          ],
        }),
      ),
      "2 insan olası · 1 otomatik",
    );
    assert.equal(opensText(mail()), "Görülmedi");
    assert.equal(opensText(mail({ events: [click(null)] })), "Tıklamadan çıkarım");
    assert.equal(opensText(mail({ events: [{ kind: "open", at: "1", automated_likely: true }, click(null)] })), "Tıklamadan çıkarım · 1 otomatik");
  });
});

describe("deliveryFacts", () => {
  it("says the times, the attempts by hand, the reason and the relay's reply", () => {
    const facts = deliveryFacts(
      mail({
        status: "failed",
        failure_class: "permanent",
        error: "550 5.1.1 User unknown",
        attempts: 3,
        manual_retries: 2,
        sent_at: null,
        // Refused while it was being sent: the API calls that undelivered too
        undelivered: true,
      }),
    );
    assert.deepEqual(
      facts.map((fact) => [fact.label, fact.value]),
      [
        ["Sıraya alındı", "20 Eyl 2026 12:15"],
        ["Gönderildi", "—"],
        ["Deneme", "3 · 2 kez elle"],
        ["Neden", "Kalıcı ret"],
        ["Sunucu yanıtı", "550 5.1.1 User unknown"],
      ],
    );
  });

  it("says only of a mail that went that it came back", () => {
    assert.equal(mailReturned({ status: "sent", undelivered: true }), true);
    assert.equal(mailReturned({ status: "failed", undelivered: true }), false);
    assert.equal(mailReturned({ status: "sent", undelivered: false }), false);
    assert.deepEqual(deliveryFacts(mail({ status: "sent", undelivered: true })).at(-1), { label: "Not", value: "Gönderildi, ama geri döndü: adres yok." });
    assert.deepEqual(deliveryFacts(mail({ status: "sent", undelivered: true, undelivered_reason: "mailbox_full" })).at(-1), {
      label: "Not",
      value: "Gönderildi, ama geri döndü: posta kutusu dolu.",
    });
  });

  it("does not call the reason of a mail that may have gone a server's reply: none came", () => {
    const facts = deliveryFacts(mail({ status: "failed", failure_class: "uncertain", error: "send failed: graph: EOF", sent_at: null }));
    assert.deepEqual(facts.slice(-2), [
      { label: "Neden", value: "Gitmiş olabilir" },
      { label: "Ayrıntı", value: "send failed: graph: EOF" },
    ]);
  });

  it("gives the next attempt of a mail being retried, and an earlier error once the row was put back", () => {
    const facts = deliveryFacts(
      mail({ status: "pending", sent_at: null, attempts: 1, next_attempt_at: "2026-09-20T10:00:00Z", last_failure: "421 try later" }),
      new Date("2026-09-20T09:30:00Z"),
    );
    assert.deepEqual(
      facts.map((fact) => [fact.label, fact.value]),
      [
        ["Sıraya alındı", "20 Eyl 2026 12:15"],
        ["Gönderildi", "—"],
        ["Deneme", "1"],
        ["Sonraki deneme", "20 Eyl 2026 13:00"],
        ["Önceki hata", "421 try later"],
      ],
    );
    // A held row (a paused send) has no attempt planned.
    assert.ok(!deliveryFacts(mail({ status: "pending", next_attempt_at: "2999-01-01T00:00:00Z" }), new Date("2026-09-20T09:30:00Z")).some((fact) => fact.label === "Sonraki deneme"));
  });

  it("says an account mail went to a suppressed address, and labels the backend's own reason apart from the relay's reply", () => {
    assert.ok(deliveryFacts(mail({ suppressed_but_sent: true })).some((fact) => fact.label === "Engel"));
    const skipped = deliveryFacts(mail({ status: "failed", skipped: true, failure_class: "suppressed", error: "suppressed: dsn 5.1.1", sent_at: null }));
    assert.deepEqual(skipped.slice(-2).map((fact) => [fact.label, fact.value]), [["Neden", "Engellenen adres"], ["Ayrıntı", "dsn 5.1.1"]]);
    const noConsent = mail({ status: "failed", skipped: true, failure_class: "preference", error: "suppressed: no_announcement_consent", sent_at: null, events: [{ kind: "skipped", at: "2026-09-20T09:15:01Z", reason: "preference" }] });
    assert.equal(deliveryFacts(noConsent).find((fact) => fact.label === "Neden")?.value, "Duyuru izni yok");
    assert.equal(mailSteps(noConsent, () => null)[0].description, "Duyuru izni yok");
    const samePerson = mail({ status: "failed", skipped: true, failure_class: "same_person", error: "suppressed: same_person", sent_at: null, events: [{ kind: "skipped", at: "2026-09-20T09:15:01Z", reason: "same_person" }] });
    assert.equal(deliveryFacts(samePerson).find((fact) => fact.label === "Neden")?.value, "Aynı kişinin öteki adresi kullanıldı");
    assert.equal(mailSteps(samePerson, () => null)[0].description, "Aynı kişinin öteki adresi kullanıldı");
  });

  it("draws no code where Neden says it in words, and keeps what tells more", () => {
    for (const [failure_class, error, last] of [
      ["same_person", "suppressed: same_person", ["Neden", "Aynı kişinin öteki adresi kullanıldı"]],
      ["preference", "suppressed: no_announcement_consent", ["Neden", "Duyuru izni yok"]],
      ["preference", "preference: inactive", ["Neden", "Hesabı kapalı"]],
      ["preference", "suppressed: unsubscribed", ["Neden", "Almak istemiyor"]],
      ["preference", "preference: opted_out", ["Neden", "Almak istemiyor"]],
      ["reserved", "reserved_domain: not sent, the address is in a domain", ["Neden", "Örnek adres"]],
      ["cancelled", "cancelled", ["Neden", "İptal"]],
      ["render", "render subject: no such field", ["Ayrıntı", "render subject: no such field"]],
    ] as const) {
      const fact = deliveryFacts(mail({ status: "failed", failure_class, error, sent_at: null })).at(-1);
      assert.deepEqual([fact?.label, fact?.value], last, error);
    }
  });
});

describe("contentText", () => {
  it("says whether the mail is kept, masked, deleted or never kept", () => {
    assert.equal(contentText({ content: "available", content_expires_at: "2026-12-19T09:15:00Z" }), "Gönderildiği gibi saklanıyor, 19 Ara 2026 12:15 tarihinde silinir.");
    assert.equal(contentText({ content: "expired", content_expires_at: null }), "İçerik silindi: saklama süresi doldu.");
    assert.match(contentText({ content: "masked", content_expires_at: null }), /gizlenmişti\.$/);
    assert.match(contentText({ content: "not_kept", content_expires_at: null }), /^İçerik saklanmadı/);
    assert.equal(contentText({ content: "unavailable", content_expires_at: null }), "İçerik açılamıyor.");
    assert.equal(contentOpens({ content: "available" }), true);
    assert.equal(contentOpens({ content: "masked" }), true);
    assert.equal(contentOpens({ content: "expired" }), false);
  });
});

describe("sourceLabel", () => {
  it("names the client classes", () => {
    assert.equal(sourceLabel("microsoft"), "Outlook");
    assert.equal(sourceLabel(null), "Bilinmeyen istemci");
  });
});

describe("sendViewHref", () => {
  const store = () => {
    const values = new Map<string, string>();
    return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
  };

  it("goes back to the view the send's page kept for this send only", () => {
    const tab = store();
    assert.equal(sendViewHref(SEND, tab), `/mail-tasks/show/${SEND}`);
    rememberSendView(`/mail-tasks/show/${SEND}?status=failed&page=2`, tab);
    assert.equal(sendViewHref(SEND, tab), `/mail-tasks/show/${SEND}?status=failed&page=2`);
    assert.equal(sendViewHref("another", tab), "/mail-tasks/show/another");
    assert.equal(sendViewHref(SEND, null), `/mail-tasks/show/${SEND}`);
  });
});
