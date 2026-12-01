/**
 * What the home screen, the send list and a send make of skynotify-backend's
 * answers (`GET /mail_tasks/summary`, `GET /mail_tasks?status=`,
 * `GET /mail_tasks/:id` and its `/queue?status=`). The numbers on the home
 * screen count different things — mails to one recipient, sends — so these
 * tests pin which field each one reads and the unit it is shown with.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import {
  audienceLabel,
  composeHref,
  CONTENT_MISSING_TEXT,
  contentNote,
  contentOpens,
  fetchSentContent,
  MASK,
  maskedSegments,
  dailySeries,
  dayLabel,
  fetchRecipientPage,
  fetchSend,
  fetchSendCount,
  fetchSendPage,
  KIND_TABS,
  peopleLabel,
  reachedLabel,
  statusFilters,
  fetchSenderPaused,
  formatSendTime,
  homeTiles,
  noRecipientsNote,
  readRecipientView,
  readSendTab,
  recipientNotReached,
  recipientShownStatus,
  sendFigures,
  readSendListView,
  RECIPIENT_PAGE_SIZE,
  recipientFilters,
  recipientsLabel,
  recipientStatus,
  recipientSummary,
  deliveryNotes,
  SEND_PAGE_SIZE,
  SENDER_PAUSED_TEXT,
  senderPaused,
  sendHref,
  sendListHref,
  templateLabel,
  type SendAudience,
  type SendSummary,
} from "./sends";

const SEND_ID = "e69521e9-b026-47a1-a96e-cce12f5b7bfd";

function summary(overrides: Partial<SendSummary> = {}): SendSummary {
  return {
    time_zone: "Europe/Istanbul",
    queue_counts: { pending: 2, processing: 1, sent: 1532, failed: 7 },
    sender_paused: false,
    send_counts: { failed: 3, sending: 1, sent: 140 },
    daily_sent: [
      { date: "2026-09-21", sent: 40 },
      { date: "2026-09-22", sent: 0 },
      { date: "2026-09-23", sent: 12 },
    ],
    recent_sends: [],
    ...overrides,
  };
}

const params = (search: string) => new URLSearchParams(search);

describe("the home screen's tiles", () => {
  const byKey = (s: SendSummary) => Object.fromEntries(homeTiles(s).map((tile) => [tile.key, tile]));

  it("count pending mails as the queue's pending and processing rows", () => {
    const tile = byKey(summary()).pending;
    assert.equal(tile.value, 3);
    assert.equal(tile.unit, "posta");
  });

  it("count mails sent today as the last day of the daily series", () => {
    const tile = byKey(summary()).sentToday;
    assert.equal(tile.value, 12);
    assert.equal(tile.unit, "posta");
  });

  it("show 0 sent today when the series is empty", () => {
    assert.equal(byKey(summary({ daily_sent: [] })).sentToday.value, 0);
  });

  // send_counts.failed equals X-Total-Count of ?status=failed by contract;
  // queue_counts.failed counts failed mails, a different number.
  it("count failed sends, not failed mails, and open the failed send list", () => {
    const tile = byKey(summary()).failed;
    assert.equal(tile.value, 3);
    assert.equal(tile.unit, "gönderim");
    assert.equal(tile.href, "/mail-tasks?status=failed");
  });

  // Özet (2026-12-01): a label and a number, no line under it.
  it("come in a fixed order, each labelled for what it counts, and only the failed one links", () => {
    assert.deepEqual(
      homeTiles(summary()).map((tile) => [tile.key, tile.label, tile.href]),
      [
        ["pending", "Sırada bekleyen", null],
        ["sentToday", "Bugün gönderilen", null],
        ["failed", "Sorunlu gönderim", "/mail-tasks?status=failed"],
      ],
    );
  });
});

// MAIL_SENDER=paused (skynotify-backend ticket 28): sends are queued and none goes out.
describe("a paused sender", () => {
  /** A summary as it comes over the wire with no `sender_paused` at all. */
  const withoutPausedField = (): SendSummary => {
    const wire = JSON.parse(JSON.stringify(summary({ sender_paused: undefined })));
    assert.equal("sender_paused" in wire, false);
    return wire;
  };

  it("is paused only when the summary says true", () => {
    assert.equal(senderPaused(summary({ sender_paused: true })), true);
    assert.equal(senderPaused(summary({ sender_paused: false })), false);
  });

  it("reads a summary without the field, or with anything but true, as not paused", () => {
    assert.equal(senderPaused(withoutPausedField()), false);
    assert.equal(senderPaused(JSON.parse('{"sender_paused": null}')), false);
    assert.equal(senderPaused(JSON.parse('{"sender_paused": "true"}')), false);
  });

  it("is said in one calm sentence", () => {
    assert.equal(
      SENDER_PAUSED_TEXT,
      "Gönderim duraklatıldı: yeni gönderimler kuyruğa alınıyor ama hiçbiri gönderilmiyor (geri yükleme sürüyor).",
    );
  });

  it("is asked of the smallest summary by a screen that shows none", async () => {
    const { api, calls } = scriptedClient(json(200, summary({ sender_paused: true })), json(200, summary()));

    assert.equal(await fetchSenderPaused(api), true);
    assert.equal(await fetchSenderPaused(api), false);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/summary?days=1&recent=1`);
  });

  it("is not paused when the fetched summary has no field", async () => {
    const { api } = scriptedClient(json(200, withoutPausedField()));

    assert.equal(await fetchSenderPaused(api), false);
  });

  // The screen shows nothing then; its own request reports the problem.
  it("passes a refused summary on as the API's error", async () => {
    const { api } = scriptedClient(json(403, { code: "server.forbidden", message: "Forbidden" }));

    const error = await fetchSenderPaused(api).catch((reason: unknown) => reason);

    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 403);
  });
});

describe("the daily chart", () => {
  it("keeps every day of the series in order, labelled as the API dated it", () => {
    assert.deepEqual(dailySeries(summary().daily_sent), [
      { date: "2026-09-21", label: "21 Eyl", sent: 40 },
      { date: "2026-09-22", label: "22 Eyl", sent: 0 },
      { date: "2026-09-23", label: "23 Eyl", sent: 12 },
    ]);
  });

  it("shows an unreadable date as it came", () => {
    assert.equal(dayLabel("dün"), "dün");
  });
});

describe("the send list's address", () => {
  it("offers Elle gönderilenler · Otomatik postalar, and Tümü · Gönderiliyor · Sorunlu", () => {
    assert.deepEqual(
      KIND_TABS.map((tab) => [tab.value, tab.label]),
      [
        ["manual", "Elle gönderilenler"],
        ["system", "Otomatik postalar"],
      ],
    );
    assert.deepEqual(
      statusFilters("all").map((filter) => [filter.value, filter.label]),
      [
        ["all", "Tümü"],
        ["sending", "Gönderiliyor"],
        ["failed", "Sorunlu"],
      ],
    );
  });

  it("keeps Gönderildi for an old link that asks for it", () => {
    assert.deepEqual(
      statusFilters("sent").map((filter) => filter.value),
      ["all", "sending", "sent", "failed"],
    );
  });

  it("reads the kind, the status, whatever its case, the search and the page", () => {
    assert.deepEqual(readSendListView(params("status=failed&page=3")), { kind: "manual", status: "failed", q: "", page: 3 });
    assert.deepEqual(readSendListView(params("kind=System&status=Sending")), { kind: "system", status: "sending", q: "", page: 1 });
    assert.deepEqual(readSendListView(params("status=%20sent%20&q=%20b%C3%BClten%20")), { kind: "manual", status: "sent", q: "bülten", page: 1 });
  });

  // The API answers 400 to any other status or kind; the list shows the default instead.
  it("falls back to the people's sends, every status, the first page for anything else", () => {
    for (const search of ["", "status=pending", "status=empty", "status=constructor", "status=all"]) {
      assert.equal(readSendListView(params(search)).status, "all", search);
    }
    for (const search of ["kind=bulk", "kind=single", "kind=", "kind=manual"]) {
      assert.equal(readSendListView(params(search)).kind, "manual", search);
    }
    for (const page of ["0", "-2", "2.5", "abc", ""]) {
      assert.equal(readSendListView(params(`page=${page}`)).page, 1, page);
    }
  });

  it("cuts a search to what the API takes", () => {
    assert.equal(readSendListView(params(`q=${"ğ".repeat(250)}`)).q.length, 200);
  });

  it("writes the view, leaving out the defaults", () => {
    assert.equal(sendListHref(), "/mail-tasks");
    assert.equal(sendListHref({ status: "all" }), "/mail-tasks");
    assert.equal(sendListHref({ status: "failed" }), "/mail-tasks?status=failed");
    assert.equal(sendListHref({ status: "failed", page: 1 }), "/mail-tasks?status=failed");
    assert.equal(sendListHref({ status: "sent", page: 3 }), "/mail-tasks?status=sent&page=3");
    assert.equal(sendListHref({ kind: "system", q: " kod ", page: 2 }), "/mail-tasks?kind=system&q=kod&page=2");
    assert.equal(sendListHref({ kind: "manual", q: "  " }), "/mail-tasks");
  });

  it("round-trips every tab and filter", () => {
    for (const tab of KIND_TABS) {
      for (const filter of statusFilters("sent")) {
        const view = { kind: tab.value, status: filter.value, q: "Kasım bülteni", page: 2 };
        const search = new URL(sendListHref(view), "http://x").searchParams;
        assert.deepEqual(readSendListView(search), view);
      }
    }
  });
});

describe("the send form's address", () => {
  // superadmin links an Event's list to /mail-tasks/create?mail_list_id=<id>; so do the panel's own buttons.
  it("is /mail-tasks/create, with the list to preselect", () => {
    assert.equal(composeHref(), "/mail-tasks/create");
    assert.equal(composeHref(SEND_ID), `/mail-tasks/create?mail_list_id=${SEND_ID}`);
    assert.equal(composeHref("a b&c"), "/mail-tasks/create?mail_list_id=a+b%26c");
  });
});

describe("a page of sends", () => {
  it("asks for the people's sends (bulk and single), the chosen status and the page's slice, and keeps the total", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "31" }));

    const page = await fetchSendPage(api, { kind: "manual", status: "failed", q: "", page: 2 });

    assert.equal(
      calls[0].url,
      `${TEST_BASE_URL}/mail_tasks?kind=bulk%2Csingle&status=failed&_start=${SEND_PAGE_SIZE}&_end=${2 * SEND_PAGE_SIZE}`,
    );
    assert.deepEqual(page, { items: [], total: 31 });
  });

  it("asks for system mail on the Otomatik postalar tab, with the search, and no status for Tümü", async () => {
    const { api, calls } = scriptedClient(json(200, []));

    await fetchSendPage(api, { kind: "system", status: "all", q: "giriş kodu", page: 1 });

    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks?kind=system&q=giri%C5%9F+kodu&_start=0&_end=${SEND_PAGE_SIZE}`);
  });

  it("counts the other tab with one row", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "1204" }));

    assert.equal(await fetchSendCount(api, { kind: "system", status: "failed", q: "" }), 1204);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks?kind=system&status=failed&_start=0&_end=1`);
  });
});

describe("a send's row", () => {
  it("says how many the mail reached, of all, a report of a missing address not counted", () => {
    assert.equal(reachedLabel({ pending: 0, processing: 0, sent: 10, failed: 0 }), "10 / 10");
    assert.equal(reachedLabel({ pending: 2, processing: 0, sent: 7, failed: 1, undelivered: 1 }), "6 / 10");
    assert.equal(reachedLabel({ pending: 0, processing: 0, sent: 0, failed: 0 }), "—");
    assert.equal(reachedLabel({ pending: 0, processing: 0, sent: 1198, failed: 6 }), "1.198 / 1.204");
  });

  it("names how many people it went to", () => {
    assert.equal(peopleLabel({ pending: 0, processing: 0, sent: 1, failed: 0 }), "1 kişi");
    assert.equal(peopleLabel({ pending: 1, processing: 1, sent: 1200, failed: 2 }), "1.204 kişi");
    assert.equal(peopleLabel({ pending: 0, processing: 0, sent: 0, failed: 0 }), "");
  });
});

describe("a send's address", () => {
  it("is /mail-tasks/show/<id>, with the recipient filter and page when they are not the defaults", () => {
    assert.equal(sendHref(SEND_ID), `/mail-tasks/show/${SEND_ID}`);
    assert.equal(sendHref(SEND_ID, { status: "all", page: 1 }), `/mail-tasks/show/${SEND_ID}`);
    assert.equal(sendHref(SEND_ID, { status: "failed" }), `/mail-tasks/show/${SEND_ID}?status=failed`);
    assert.equal(sendHref(SEND_ID, { status: "sent", page: 2 }), `/mail-tasks/show/${SEND_ID}?status=sent&page=2`);
    assert.equal(sendHref(SEND_ID, { status: "not_opened" }), `/mail-tasks/show/${SEND_ID}?status=not_opened`);
  });

  it("names the tab in the address, Alıcılar by leaving it out", () => {
    assert.equal(sendHref(SEND_ID, { tab: "recipients" }), `/mail-tasks/show/${SEND_ID}`);
    assert.equal(sendHref(SEND_ID, { tab: "tracking" }), `/mail-tasks/show/${SEND_ID}?tab=takip`);
    assert.equal(sendHref(SEND_ID, { tab: "content" }), `/mail-tasks/show/${SEND_ID}?tab=icerik`);
    for (const tab of ["recipients", "tracking", "content"] as const) {
      assert.equal(readSendTab(new URL(sendHref(SEND_ID, { tab }), "http://x").searchParams), tab);
    }
    assert.equal(readSendTab(params("tab=gecmis")), "recipients");
    assert.equal(readSendTab(params("tab=TAKIP")), "tracking");
  });

  // Recipient statuses are queue statuses, not the send's derived one.
  it("reads a recipient status from the address, and nothing else", () => {
    assert.deepEqual(readRecipientView(params("status=FAILED&page=2")), { status: "failed", page: 2 });
    assert.deepEqual(readRecipientView(params("status=pending")), { status: "pending", page: 1 });
    assert.deepEqual(readRecipientView(params("status=processing")), { status: "processing", page: 1 });
    assert.deepEqual(readRecipientView(params("status=sending")), { status: "all", page: 1 });
    assert.deepEqual(readRecipientView(params("status=not_opened")), { status: "not_opened", page: 1 });
    assert.deepEqual(readRecipientView(params("page=x")), { status: "all", page: 1 });
  });

  it("round-trips through the address", () => {
    for (const status of ["all", "not_opened", "pending", "processing", "sent", "failed"] as const) {
      const search = new URL(sendHref(SEND_ID, { status, page: 3 }), "http://x").searchParams;
      assert.deepEqual(readRecipientView(search), { status, page: 3 });
    }
  });
});

describe("the recipient filter", () => {
  const counts = { pending: 0, processing: 0, sent: 26, failed: 1, undelivered: 2 };

  it("offers Tümü and Ulaşmayan, each with its count", () => {
    assert.deepEqual(recipientFilters(counts, "all"), [
      { value: "all", label: "Tümü", count: 27 },
      { value: "failed", label: "Ulaşmayan", count: 1 },
    ]);
  });

  // A tracked send held whole: the page knows who did not open, and a returned mail did not reach its recipient.
  it("offers Açmayan when the page knows who did not open, and counts the returned mail as not reached", () => {
    assert.deepEqual(recipientFilters(counts, "all", 5), [
      { value: "all", label: "Tümü", count: 27 },
      { value: "not_opened", label: "Açmayan", count: 5 },
      { value: "failed", label: "Ulaşmayan", count: 3 },
    ]);
  });

  it("keeps the queue status an older link asks for", () => {
    assert.deepEqual(
      recipientFilters(counts, "pending").map((filter) => [filter.value, filter.label]),
      [
        ["all", "Tümü"],
        ["failed", "Ulaşmayan"],
        ["pending", "Sırada"],
      ],
    );
  });
});

describe("a send's figures", () => {
  it("counts who the mail reached and who it did not, a returned mail among the latter", () => {
    assert.deepEqual(sendFigures({ pending: 0, processing: 0, sent: 10, failed: 0 }), {
      total: 10,
      reached: 10,
      notReached: 0,
      reachedHint: undefined,
      notReachedHint: undefined,
    });
    assert.deepEqual(sendFigures({ pending: 2, processing: 1, sent: 1200, failed: 6, undelivered: 4, suppressed: 3, cancelled: 1, suppressed_but_sent: 1 }), {
      total: 1209,
      reached: 1196,
      notReached: 10,
      reachedHint: "3 sırada · 1 engellenen adrese gitti",
      notReachedHint: "4 geri döndü · 3 engellenen adres · 1 iptal edildi",
    });
  });

  it("shows a returned mail as not reached", () => {
    assert.equal(recipientShownStatus({ status: { mail_queue_status: "sent", valid: true }, undelivered: true }), "failed");
    assert.equal(recipientShownStatus({ status: { mail_queue_status: "sent", valid: true } }), "sent");
    assert.equal(recipientNotReached({ status: { mail_queue_status: "failed", valid: true } }), true);
    assert.equal(recipientNotReached({ status: null }), false);
  });
});

describe("a send and its recipients", () => {
  it("reads the send by id", async () => {
    const { api, calls } = scriptedClient(json(200, { id: SEND_ID }));

    assert.deepEqual(await fetchSend(api, SEND_ID), { id: SEND_ID });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/${SEND_ID}`);
  });

  // The API answers a malformed id with 500, not 404.
  it("reports an id that is not a UUID as a missing send, without a request", async () => {
    const { api, calls } = scriptedClient();

    const error = await fetchSend(api, "not-a-send").catch((reason: unknown) => reason);

    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 404);
    assert.equal(calls.length, 0);
  });

  it("asks the queue for the chosen recipient status and the page's slice", async () => {
    const { api, calls } = scriptedClient(json(200, null, { "X-Total-Count": "0" }), json(200, []));

    assert.deepEqual(await fetchRecipientPage(api, SEND_ID, { status: "failed", page: 2 }), { items: [], total: 0 });
    await fetchRecipientPage(api, SEND_ID, { status: "all", page: 1 });

    assert.equal(
      calls[0].url,
      `${TEST_BASE_URL}/mail_tasks/${SEND_ID}/queue?status=failed&_start=${RECIPIENT_PAGE_SIZE}&_end=${2 * RECIPIENT_PAGE_SIZE}`,
    );
    assert.equal(calls[1].url, `${TEST_BASE_URL}/mail_tasks/${SEND_ID}/queue?_start=0&_end=${RECIPIENT_PAGE_SIZE}`);
  });
});

describe("the audience of a send", () => {
  const audience = (overrides: Partial<SendAudience>): SendAudience => ({
    kind: "mailing_list",
    mail_list_id: null,
    name: null,
    source: null,
    recipient_full_name: null,
    recipient_email: null,
    ...overrides,
  });

  it("names an internal mailing list", () => {
    assert.deepEqual(audienceLabel(audience({ mail_list_id: "list-1", name: "WebLab", source: "internal" })), {
      kind: "list",
      name: "WebLab",
      detail: null,
      listId: "list-1",
    });
  });

  it("names a Keycloak group by the name the API resolved, as a group", () => {
    assert.deepEqual(audienceLabel(audience({ mail_list_id: "group-1", name: "Gecekodu", source: "keycloak" })), {
      kind: "group",
      name: "Gecekodu",
      detail: null,
      listId: "group-1",
    });
  });

  // Keycloak did not answer in time, or the group is gone.
  it("falls back to a label only for a Keycloak group with no name", () => {
    const label = audienceLabel(audience({ mail_list_id: "group-2", name: null, source: "keycloak" }));
    assert.equal(label.kind, "group");
    assert.equal(label.name, "Keycloak grubu");
  });

  it("names the one recipient of a single send, with the address underneath", () => {
    assert.deepEqual(
      audienceLabel(
        audience({ kind: "single", recipient_full_name: "Ayşe Yılmaz", recipient_email: "ayse@example.com" }),
      ),
      { kind: "person", name: "Ayşe Yılmaz", detail: "ayse@example.com", listId: null },
    );
  });

  it("shows the address alone when the single recipient has no name", () => {
    assert.deepEqual(
      audienceLabel(audience({ kind: "single", recipient_full_name: "", recipient_email: "ayse@example.com" })),
      { kind: "person", name: "ayse@example.com", detail: null, listId: null },
    );
  });

  it("says Tek kişi for a single send whose recipient is not queued yet", () => {
    assert.deepEqual(audienceLabel(audience({ kind: "single" })), { kind: "person", name: "Tek kişi", detail: null, listId: null });
  });

  // Account erasure (ADR-0051, ticket 27): a single send's person is its queue row's, whose address erasure empties.
  it("names an erased single recipient Silinmiş kullanıcı, with no address", () => {
    const erased = { kind: "person", name: "Silinmiş kullanıcı", detail: null, listId: null };
    assert.deepEqual(audienceLabel(audience({ kind: "single", recipient_full_name: "Silinmiş kullanıcı", recipient_email: "" })), erased);
    assert.deepEqual(audienceLabel(audience({ kind: "single", recipient_full_name: "", recipient_email: " " })), erased);
    assert.deepEqual(audienceLabel(audience({ kind: "single", recipient_full_name: "Silinmiş kullanıcı", recipient_email: "silinmis-kullanici@invalid" })), erased);
  });

  // Only a Mail onayı request goes to several people; it names them itself (approvalAudience).
  it("is people, not a list, for an audience of several", () => {
    assert.deepEqual(audienceLabel(audience({ kind: "people" })), { kind: "people", name: "Kişiler", detail: null, listId: null });
  });
});

describe("a send's Mail template", () => {
  it("is shown by name, with a label when the send has none", () => {
    assert.equal(templateLabel({ template_name: "Bülten" }), "Bülten");
    assert.equal(templateLabel({ template_name: null }), "Mail template yok");
    assert.equal(templateLabel({ template_name: "  " }), "Mail template yok");
  });
});

describe("a send's recipients", () => {
  it("are labelled by their number", () => {
    assert.equal(recipientsLabel(0), "Alıcı yok");
    assert.equal(recipientsLabel(1), "1 alıcı");
    assert.equal(recipientsLabel(1532), "1.532 alıcı");
  });

  it("are totalled, with only the statuses that occur", () => {
    assert.deepEqual(recipientSummary({ pending: 0, processing: 0, sent: 3, failed: 1 }), {
      total: 4,
      parts: ["3 gönderildi", "1 başarısız"],
    });
    assert.deepEqual(recipientSummary({ pending: 2, processing: 1, sent: 0, failed: 0 }), {
      total: 3,
      parts: ["3 bekliyor"],
    });
    assert.deepEqual(recipientSummary({ pending: 0, processing: 0, sent: 0, failed: 0 }), { total: 0, parts: [] });
  });

  // skynotify-backend QueueTotals (skymail-bounce-isleme 08): undelivered is in
  // sent, suppressed in failed, suppressed_but_sent in its status.
  it("say what the suppression list did to them, when it did anything", () => {
    const counts = { pending: 0, processing: 0, sent: 10, failed: 3 };
    assert.deepEqual(deliveryNotes({ ...counts, undelivered: 2, suppressed: 3, suppressed_but_sent: 1 }), [
      "2 ulaşmadı",
      "3 bastırıldı",
      "1 hesap postası bastırılmış adrese gitti",
    ]);
    assert.deepEqual(deliveryNotes({ ...counts, undelivered: 0, suppressed: 0, suppressed_but_sent: 0 }), []);
    assert.deepEqual(deliveryNotes(counts), []);
  });

  // skynotify-backend encodes a queue row's status as sqlc's NullMailQueueStatus.
  it("each have the status in status.mail_queue_status", () => {
    assert.equal(recipientStatus({ mail_queue_status: "failed", valid: true }), "failed");
    assert.equal(recipientStatus({ mail_queue_status: "processing", valid: true }), "processing");
    assert.equal(recipientStatus({ mail_queue_status: "sent", valid: true }), "sent");
  });

  it("count a row with no status as pending, as the queue's default is", () => {
    assert.equal(recipientStatus({ mail_queue_status: "", valid: false }), "pending");
    assert.equal(recipientStatus(null), "pending");
    assert.equal(recipientStatus({ mail_queue_status: "bounced", valid: true }), "pending");
  });

  // mail_task_status: no queue rows is sending for a minute, then failed.
  it("explain a send that queued no one", () => {
    const created = "2026-09-23T06:00:00Z";
    assert.match(noRecipientsNote(created, new Date("2026-09-23T06:00:30Z")), /kuyruğa yazılıyor/);
    assert.match(noRecipientsNote(created, new Date("2026-09-23T06:05:00Z")), /kimse kuyruğa alınmadı/);
  });
});

describe("a send's time", () => {
  // 21:10 UTC is ten past midnight the next day in Istanbul.
  it("is shown in Europe/Istanbul unless a zone is given", () => {
    assert.equal(formatSendTime("2026-09-22T21:10:00Z"), "23 Eyl 2026 00:10");
    assert.equal(formatSendTime("2026-09-22T21:10:00Z", "UTC"), "22 Eyl 2026 21:10");
  });

  it("falls back to Europe/Istanbul for a zone it does not know", () => {
    assert.equal(formatSendTime("2026-09-22T21:10:00Z", "Mars/Olympus"), "23 Eyl 2026 00:10");
  });

  it("is a dash when missing or unreadable", () => {
    assert.equal(formatSendTime(null), "—");
    assert.equal(formatSendTime("not a date"), "—");
  });
});

describe("a send's content", () => {
  const ROW_ID = "0b6c1f0e-55d2-4a43-9a3e-6f1f6a2b7c10";

  it("asks for one recipient's mail by the send and the queue row", async () => {
    const answer = { id: ROW_ID, task_id: SEND_ID, access: "available", subject: "Konu", plain_text: "x", html: "<p>x</p>", expires_at: null };
    const { api, calls } = scriptedClient(json(200, answer));

    assert.deepEqual(await fetchSentContent(api, SEND_ID, ROW_ID), answer);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/${SEND_ID}/queue/${ROW_ID}/content`);
  });

  it("reports a send id that is not a UUID as missing, without a request, and keeps a row id within its path segment", async () => {
    const { api, calls } = scriptedClient(json(404, { code: "server.not_found" }));
    const error = await fetchSentContent(api, "not-a-send", ROW_ID).catch((reason: unknown) => reason);
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 404);
    assert.equal(calls.length, 0);

    await fetchSentContent(api, SEND_ID, "../../templates").catch(() => undefined);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/${SEND_ID}/queue/..%2F..%2Ftemplates/content`);
  });

  it("says why the content cannot be opened, and until when it can", () => {
    assert.match(contentNote({ content_access: "available", content_expires_at: "2027-01-10T09:00:00Z" })?.text ?? "", /10 Oca 2027|10\.01\.2027|2027/);
    assert.match(contentNote({ content_access: "sensitive" })?.text ?? "", /gizli/);
    assert.match(contentNote({ content_access: "restricted" })?.text ?? "", /göremezsin/);
    assert.match(contentNote({ content_access: "expired" })?.text ?? "", /saklama süresi/);
    // A backend from before content says nothing, and the page says nothing either.
    assert.equal(contentNote({}), null);
    assert.equal(CONTENT_MISSING_TEXT.unavailable.includes("silindiği"), true);
  });

  it("opens a masked send's mails and says its codes and links are hidden, never that it is secret", () => {
    const masked = contentNote({ content_access: "masked", content_expires_at: "2027-01-10T09:00:00Z" })?.text ?? "";
    assert.match(masked, /Kodlar ve tek kullanımlık bağlantılar güvenlik için gizlendi/i);
    assert.match(masked, /Her açılış kaydedilir/);
    assert.match(masked, /2027/);
    assert.doesNotMatch(masked, /içeriği gizli/);
    assert.equal(contentOpens("masked"), true);
    assert.equal(contentOpens("available"), true);
    for (const access of ["sensitive", "restricted", "expired", "not_kept", "unavailable", undefined] as const) {
      assert.equal(contentOpens(access), false, String(access));
    }
  });

  it("says a send emptied before such content was kept was not kept, not that it is secret or expired", () => {
    const note = contentNote({ content_access: "not_kept" })?.text ?? "";
    assert.match(note, /saklanmadı/);
    assert.match(note, /geri getirilemez/);
    assert.doesNotMatch(note, /gizli|saklama süresi/);
    assert.equal(CONTENT_MISSING_TEXT.not_kept, note);
    assert.match(note, /güvenle maskelenemedi/);
  });

  it("says a send not masked yet is being masked, and does not open it", () => {
    const note = contentNote({ content_access: "pending" })?.text ?? "";
    assert.match(note, /maskeleniyor/);
    assert.equal(CONTENT_MISSING_TEXT.pending, note);
    assert.equal(contentOpens("pending"), false);
  });

  it("cuts text where it shows a mask, so each can be marked", () => {
    assert.deepEqual(maskedSegments(`Kodun ${MASK}, bağlantı: ${MASK}${MASK}`), [
      { text: "Kodun ", masked: false },
      { text: MASK, masked: true },
      { text: ", bağlantı: ", masked: false },
      { text: MASK, masked: true },
      { text: MASK, masked: true },
    ]);
    assert.deepEqual(maskedSegments("Merhaba"), [{ text: "Merhaba", masked: false }]);
    assert.deepEqual(maskedSegments(""), []);
  });
});
