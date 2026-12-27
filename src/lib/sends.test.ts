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
  sendAudienceLabel,
  composeHref,
  CONTENT_MISSING_TEXT,
  contentNote,
  contentOpens,
  fetchSentContent,
  dayLabel,
  fetchRecipientPage,
  fetchSend,
  fetchSendCount,
  fetchListSends,
  fetchSendPage,
  KIND_TABS,
  peopleLabel,
  statusFilters,
  fetchSmallSummary,
  canSchedule,
  formatSendTime,
  noRecipientsNote,
  readRecipientView,
  readSendTab,
  recipientShownStatus,
  returnedCount,
  sendFigures,
  skippedCount,
  allSkipped,
  sendShownStatus,
  sendsCsv,
  recipientsCsv,
  readSendListView,
  RECIPIENT_PAGE_SIZE,
  recipientStatus,
  recipientSummary,
  SEND_PAGE_SIZE,
  SENDER_PAUSED_TEXT,
  senderPaused,
  recipientMailHref,
  sendHref,
  sendListHref,
  templateLabel,
  DEFAULT_SEND_SORT,
  MANUAL_TYPES,
  SEND_SORTS,
  sendListFiltered,
  sortValue,
  type SendAudience,
  type SendListView,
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
      "Gönderim duraklatıldı: yeni gönderimler sıraya alınıyor ama hiçbiri gönderilmiyor (geri yükleme sürüyor).",
    );
  });

  it("is asked of the smallest summary by a screen that shows none", async () => {
    const { api, calls } = scriptedClient(json(200, summary({ sender_paused: true })), json(200, summary()));

    assert.equal(senderPaused(await fetchSmallSummary(api)), true);
    assert.equal(senderPaused(await fetchSmallSummary(api)), false);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/summary?days=1&recent=1`);
  });

  it("is not paused when the fetched summary has no field", async () => {
    const { api } = scriptedClient(json(200, withoutPausedField()));

    assert.equal(senderPaused(await fetchSmallSummary(api)), false);
  });

  // The screen shows nothing then; its own request reports the problem.
  it("passes a refused summary on as the API's error", async () => {
    const { api } = scriptedClient(json(403, { code: "server.forbidden", message: "Forbidden" }));

    const error = await fetchSmallSummary(api).catch((reason: unknown) => reason);

    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 403);
  });
});

describe("a calendar day's label", () => {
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

  it("adds Zamanlandı where SkyNotify can schedule, Başlatılamadı while there is one, and either for a link that asks", () => {
    const values = (...args: Parameters<typeof statusFilters>) => statusFilters(...args).map((filter) => filter.value);
    assert.deepEqual(values("all", { schedules: true }), ["all", "scheduled", "sending", "failed"]);
    assert.deepEqual(values("all", { schedules: true, fireFailed: true }), ["all", "scheduled", "sending", "failed", "fire_failed"]);
    assert.deepEqual(values("fire_failed"), ["all", "sending", "failed", "fire_failed"]);
    assert.equal(readSendListView(params("status=scheduled")).status, "scheduled");
    assert.equal(canSchedule(summary()), false);
    assert.equal(canSchedule(summary({ engine: { schedules: { waiting: 0, next_7_days: 0, next_at: null } } })), true);
  });

  it("adds Gönderilmedi while a send has only skipped recipients, and for a link that asks", () => {
    assert.deepEqual(statusFilters("all", { skipped: true }).at(-1), { value: "skipped", label: "Gönderilmedi" });
    assert.deepEqual(statusFilters("skipped").at(-1), { value: "skipped", label: "Gönderilmedi" });
    assert.equal(readSendListView(params("status=skipped")).status, "skipped");
  });

  it("reads İptal edildi from a link that asks for it, and offers it there alone", () => {
    assert.equal(readSendListView(params("status=cancelled")).status, "cancelled");
    assert.deepEqual(statusFilters("cancelled").at(-1), { value: "cancelled", label: "İptal edildi" });
    assert.equal(statusFilters("all", { schedules: true, fireFailed: true }).some((filter) => filter.value === "cancelled"), false);
  });

  it("keeps Gönderildi for an old link that asks for it", () => {
    assert.deepEqual(
      statusFilters("sent").map((filter) => filter.value),
      ["all", "sending", "sent", "failed"],
    );
  });

  const view = (overrides: Partial<SendListView> = {}): SendListView => ({
    kind: "manual",
    type: "all",
    status: "all",
    q: "",
    from: "",
    to: "",
    mine: false,
    sort: DEFAULT_SEND_SORT,
    page: 1,
    ...overrides,
  });

  it("reads the kind, the status, whatever its case, the search and the page", () => {
    assert.deepEqual(readSendListView(params("status=failed&page=3")), view({ status: "failed", page: 3 }));
    assert.deepEqual(readSendListView(params("kind=System&status=Sending")), view({ kind: "system", status: "sending" }));
    assert.deepEqual(readSendListView(params("status=%20sent%20&q=%20b%C3%BClten%20")), view({ status: "sent", q: "bülten" }));
  });

  it("reads a type of the people's sends, a date range, the viewer's own and the order", () => {
    assert.deepEqual(
      readSendListView(params("kind=bulk&from=2026-11-01&to=2026-11-30&mine=1&sort=open_rate&order=asc")),
      view({ type: "bulk", from: "2026-11-01", to: "2026-11-30", mine: true, sort: { field: "open_rate", direction: "asc" } }),
    );
    assert.deepEqual(readSendListView(params("kind=single")), view({ type: "single" }));
    assert.deepEqual(readSendListView(params("order=asc")), view({ sort: { field: "created_at", direction: "asc" } }));
    // A range typed backwards reads the right way round.
    assert.deepEqual(readSendListView(params("from=2026-11-30&to=2026-11-01")), view({ from: "2026-11-01", to: "2026-11-30" }));
  });

  // The API answers 400 to any other status, kind, day or order; the list shows the default instead.
  it("falls back to the people's sends, every status, any day, newest first, the first page for anything else", () => {
    for (const search of ["", "status=pending", "status=empty", "status=constructor", "status=all"]) {
      assert.equal(readSendListView(params(search)).status, "all", search);
    }
    for (const search of ["kind=bulk", "kind=single", "kind=", "kind=manual", "kind=system,bulk"]) {
      assert.equal(readSendListView(params(search)).kind, "manual", search);
    }
    for (const search of ["kind=system", "kind=manual", "kind=all", "kind="]) {
      assert.equal(readSendListView(params(search)).type, "all", search);
    }
    for (const day of ["2026-02-30", "2026-13-01", "26-11-01", "dün", "2026-11-01T10:00:00Z"]) {
      assert.equal(readSendListView(params(`from=${day}&to=${day}`)).from, "", day);
      assert.equal(readSendListView(params(`from=${day}&to=${day}`)).to, "", day);
    }
    for (const search of ["sort=status", "sort=", "order=up", "_sort=open_rate"]) {
      assert.deepEqual(readSendListView(params(search)).sort, DEFAULT_SEND_SORT, search);
    }
    for (const search of ["mine=true", "mine=0", "mine="]) {
      assert.equal(readSendListView(params(search)).mine, false, search);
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
    assert.equal(sendListHref({ type: "single", mine: true }), "/mail-tasks?kind=single&mine=1");
    // A type belongs to the people's sends: the other tab drops it.
    assert.equal(sendListHref({ kind: "system", type: "bulk" }), "/mail-tasks?kind=system");
    assert.equal(sendListHref({ from: "2026-11-01", to: "2026-11-30" }), "/mail-tasks?from=2026-11-01&to=2026-11-30");
    assert.equal(sendListHref({ sort: DEFAULT_SEND_SORT }), "/mail-tasks");
    assert.equal(sendListHref({ sort: { field: "open_rate", direction: "desc" } }), "/mail-tasks?sort=open_rate");
    assert.equal(sendListHref({ sort: { field: "created_at", direction: "asc" } }), "/mail-tasks?order=asc");
  });

  it("round-trips every tab, type, status and order", () => {
    for (const tab of KIND_TABS) {
      for (const type of tab.value === "manual" ? MANUAL_TYPES.map((item) => item.value) : (["all"] as const)) {
        for (const filter of statusFilters("sent")) {
          for (const { sort } of SEND_SORTS) {
            const shown = view({ kind: tab.value, type, status: filter.value, q: "Kasım bülteni", from: "2026-11-01", to: "2026-11-30", mine: true, sort, page: 2 });
            const search = new URL(sendListHref(shown), "http://x").searchParams;
            assert.deepEqual(readSendListView(search), shown);
          }
        }
      }
    }
  });

  it("knows when a filter beyond the tab, the status and the search is on", () => {
    assert.equal(sendListFiltered(view()), false);
    assert.equal(sendListFiltered(view({ status: "failed", q: "kod", sort: SEND_SORTS[3].sort })), false);
    assert.equal(sendListFiltered(view({ type: "bulk" })), true);
    assert.equal(sendListFiltered(view({ from: "2026-11-01" })), true);
    assert.equal(sendListFiltered(view({ to: "2026-11-01" })), true);
    assert.equal(sendListFiltered(view({ mine: true })), true);
  });

  it("offers newest first, oldest first and the open rate both ways", () => {
    assert.deepEqual(SEND_SORTS.map((option) => option.value), ["created_at:desc", "created_at:asc", "open_rate:desc", "open_rate:asc"]);
    assert.equal(sortValue(DEFAULT_SEND_SORT), "created_at:desc");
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

function listView(overrides: Partial<SendListView> = {}): SendListView {
  return { kind: "manual", type: "all", status: "all", q: "", from: "", to: "", mine: false, sort: DEFAULT_SEND_SORT, page: 1, ...overrides };
}

describe("a page of sends", () => {
  it("asks for the people's sends (bulk and single), the chosen status and the page's slice, and keeps the total", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "31" }));

    const page = await fetchSendPage(api, listView({ status: "failed", page: 2 }), null);

    assert.equal(
      calls[0].url,
      `${TEST_BASE_URL}/mail_tasks?kind=bulk%2Csingle&status=failed&_start=${SEND_PAGE_SIZE}&_end=${2 * SEND_PAGE_SIZE}`,
    );
    assert.deepEqual(page, { items: [], total: 31 });
  });

  it("asks for one list's sends, of every kind", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "26" }));

    assert.deepEqual(await fetchListSends(api, "liste-1", 2), { items: [], total: 26 });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks?list_id=liste-1&_start=${SEND_PAGE_SIZE}&_end=${2 * SEND_PAGE_SIZE}`);
  });

  it("asks for system mail on the Otomatik postalar tab, with the search, and no status for Tümü", async () => {
    const { api, calls } = scriptedClient(json(200, []));

    await fetchSendPage(api, listView({ kind: "system", q: "giriş kodu" }), null);

    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks?kind=system&q=giri%C5%9F+kodu&_start=0&_end=${SEND_PAGE_SIZE}`);
  });

  it("asks for one type, the range, the viewer's own and the order as skynotify-backend names them", async () => {
    const { api, calls } = scriptedClient(json(200, []));

    await fetchSendPage(
      api,
      listView({ type: "single", from: "2026-11-01", to: "2026-11-30", mine: true, sort: { field: "open_rate", direction: "asc" } }),
      "viewer-sub",
    );

    assert.equal(
      calls[0].url,
      `${TEST_BASE_URL}/mail_tasks?kind=single&from=2026-11-01&to=2026-11-30&sent_by=viewer-sub&_sort=open_rate&_order=asc&_start=0&_end=${SEND_PAGE_SIZE}`,
    );
  });

  it("asks for oldest first with the order alone, and never for someone else's sends without a viewer", async () => {
    const { api, calls } = scriptedClient(json(200, []));

    await fetchSendPage(api, listView({ mine: true, sort: { field: "created_at", direction: "asc" } }), null);

    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks?kind=bulk%2Csingle&_order=asc&_start=0&_end=${SEND_PAGE_SIZE}`);
  });

  it("asks for the same sends as a file: every filter, no page and no order", () => {
    const view = listView({ type: "single", status: "failed", q: " bülten ", from: "2026-11-01", to: "2026-11-30", mine: true, sort: { field: "open_rate", direction: "asc" }, page: 3 });
    assert.deepEqual(sendsCsv(view, "viewer-sub"), {
      path: "/mail_tasks.csv",
      query: { kind: "single", status: "failed", q: "bülten", from: "2026-11-01", to: "2026-11-30", sent_by: "viewer-sub" },
      name: "gonderimler.csv",
    });
    assert.deepEqual(sendsCsv(listView(), null).query, { kind: "bulk,single" });
    assert.equal(recipientsCsv(SEND_ID).path, `/mail_tasks/${SEND_ID}/recipients.csv`);
  });

  it("counts the other tab with one row", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "1204" }));

    assert.equal(await fetchSendCount(api, listView({ kind: "system", status: "failed", from: "2026-11-01", mine: true }), "viewer-sub"), 1204);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks?kind=system&status=failed&from=2026-11-01&sent_by=viewer-sub&_start=0&_end=1`);
  });
});

describe("a send's row", () => {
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

  it("opens one recipient's mail (Posta takibi) under the send, its row id escaped", () => {
    assert.equal(recipientMailHref(SEND_ID, `${SEND_ID}-0`), `/mail-tasks/show/${SEND_ID}/recipients/${SEND_ID}-0`);
    assert.equal(recipientMailHref(SEND_ID, "a/b c"), `/mail-tasks/show/${SEND_ID}/recipients/a%2Fb%20c`);
  });

  it("names the tab in the address, Alıcılar by leaving it out", () => {
    assert.equal(sendHref(SEND_ID, { tab: "recipients" }), `/mail-tasks/show/${SEND_ID}`);
    assert.equal(sendHref(SEND_ID, { tab: "tracking" }), `/mail-tasks/show/${SEND_ID}?tab=takip`);
    assert.equal(sendHref(SEND_ID, { tab: "content" }), `/mail-tasks/show/${SEND_ID}?tab=icerik`);
    assert.equal(sendHref(SEND_ID, { tab: "history" }), `/mail-tasks/show/${SEND_ID}?tab=gecmis`);
    for (const tab of ["recipients", "tracking", "content", "history"] as const) {
      assert.equal(readSendTab(new URL(sendHref(SEND_ID, { tab }), "http://x").searchParams), tab);
    }
    assert.equal(readSendTab(params("tab=olaylar")), "recipients");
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

describe("a send's figures", () => {
  it("counts who the mail reached and who it did not, a returned mail among the latter", () => {
    assert.deepEqual(sendFigures({ recipient_counts: { pending: 0, processing: 0, sent: 10, failed: 0 } }), {
      total: 10,
      reached: 10,
      notReached: 0,
      skipped: 0,
      reachedHint: undefined,
      notReachedHint: undefined,
    });
    assert.deepEqual(sendFigures({ recipient_counts: { pending: 2, processing: 1, sent: 1200, failed: 6, undelivered: 4, suppressed: 3, cancelled: 1, suppressed_but_sent: 1 } }), {
      total: 1209,
      reached: 1196,
      notReached: 6,
      skipped: 4,
      reachedHint: "3 sırada · 1 engellenen adrese gitti",
      notReachedHint: "4 geri döndü · 3 engellenen adres · 1 iptal edildi",
    });
  });

  it("counts a refused mail once: it is in failed already, and never came back", () => {
    const figures = sendFigures({ recipient_counts: { pending: 0, processing: 0, sent: 90, failed: 10, undelivered: 7, refused: 4 } });
    assert.equal(figures.reached, 87);
    assert.equal(figures.notReached, 13);
    assert.equal(figures.notReachedHint, "3 geri döndü · 4 gönderilirken reddedildi");
  });

  it("says the returned mail is not known, never zero of it, and still how many were refused", () => {
    const counts = { pending: 0, processing: 0, sent: 90, failed: 10 };
    const unknown = sendFigures({ recipient_counts: { ...counts, undelivered: null, refused: 4 } });
    assert.equal(returnedCount({ ...counts, undelivered: null, refused: 4 }), null);
    assert.equal(unknown.reached, 90);
    assert.equal(unknown.notReached, 10);
    assert.equal(unknown.notReachedHint, "geri dönen bilinmiyor · 4 gönderilirken reddedildi");
    assert.equal(sendFigures({ recipient_counts: { ...counts, undelivered: null, refused: null } }).notReachedHint, "geri dönen bilinmiyor");
    assert.equal(sendFigures({ recipient_counts: { ...counts, undelivered: 0, refused: 0 } }).notReachedHint, undefined);
    // Nothing went out yet: nothing can come back.
    assert.equal(sendFigures({ recipient_counts: { pending: 5, processing: 0, sent: 0, failed: 0, undelivered: null, refused: null } }).notReachedHint, undefined);
  });

  it("shows a returned mail as not reached", () => {
    assert.equal(recipientShownStatus({ status: { mail_queue_status: "sent", valid: true }, undelivered: true }), "failed");
    assert.equal(recipientShownStatus({ status: { mail_queue_status: "sent", valid: true } }), "sent");
    assert.equal(recipientShownStatus({ status: null }), "pending");
  });

  it("tells who was not sent to on purpose from who was tried and not reached", () => {
    const failed = { mail_queue_status: "failed", valid: true };
    const shown = (failure_class: string | null) => recipientShownStatus({ status: failed, failure_class });
    for (const name of ["suppressed", "preference", "same_person", "reserved", "cancelled"]) assert.equal(shown(name), "skipped", name);
    for (const name of ["transient", "permanent", "render", "uncertain", null]) assert.equal(shown(name), "failed", String(name));
    // A mail back in the queue, and one refused as an address that does not exist, are what they are.
    assert.equal(recipientShownStatus({ status: { mail_queue_status: "pending", valid: true }, failure_class: "preference" }), "pending");
    assert.equal(recipientShownStatus({ status: failed, failure_class: "suppressed", undelivered: true }), "failed");
  });

  const counts = { pending: 0, processing: 0, sent: 6, failed: 4 };
  const failures = { transient: 0, permanent: 2, suppressed: 0, preference: 0, same_person: 2, reserved: 0, render: 0, cancelled: 0, uncertain: 0 };

  it("adds up: 10 people, 6 reached, 2 not reached, 2 mailed at their other address", () => {
    const { total, reached, notReached, skipped } = sendFigures({ recipient_counts: counts, status: "failed", failures });
    assert.deepEqual({ total, reached, notReached, skipped }, { total: 10, reached: 6, notReached: 2, skipped: 2 });
  });

  it("counts the skipped of a list's send by its totals, and every failed one where the send does not read failed", () => {
    assert.equal(skippedCount({ recipient_counts: { ...counts, suppressed: 2 }, status: "failed" }), 2);
    assert.equal(skippedCount({ recipient_counts: { ...counts, failed: 9, suppressed: 1, opted_out: 1, inactive: 1, ambiguous: 1, cancelled: 1 }, status: "failed" }), 5);
    // The list does not count a reserved address, but nothing else failed here.
    assert.equal(skippedCount({ recipient_counts: counts, status: "sent" }), 4);
    assert.equal(skippedCount({ recipient_counts: counts }), 0);
    // A backend that counts them is taken at its word.
    assert.equal(skippedCount({ recipient_counts: { ...counts, skipped: 3, suppressed: 1 }, status: "failed", failures }), 3);
    assert.equal(skippedCount({ recipient_counts: { ...counts, skipped: 0 }, status: "failed", failures }), 0);
  });

  it("knows a send whose every recipient was skipped", () => {
    const nobody = { pending: 0, processing: 0, sent: 0, failed: 2, suppressed: 2 };
    assert.equal(allSkipped({ recipient_counts: nobody, status: "failed" }), true);
    assert.equal(allSkipped({ recipient_counts: { ...nobody, failed: 3 }, status: "failed" }), false);
    assert.equal(allSkipped({ recipient_counts: { ...nobody, sent: 1 }, status: "sent" }), false);
    assert.equal(allSkipped({ recipient_counts: { ...nobody, failed: 0, suppressed: 0 }, status: "failed" }), false);
    // Its badge: not sent, unless it was cancelled before any mail went or wrote inbox items.
    const send = { recipient_counts: { ...nobody, skipped: 2 }, status: "failed" } as const;
    assert.equal(sendShownStatus(send), "skipped");
    assert.equal(sendShownStatus({ ...send, inbox_written: 0 }), "skipped");
    assert.equal(sendShownStatus({ ...send, inbox_written: 40 }), "sent");
    assert.equal(sendShownStatus({ ...send, inbox_written: 40, cancelled_at: "2026-12-26T10:00:00Z" }), "cancelled");
    assert.equal(sendShownStatus({ ...send, recipient_counts: { ...nobody, skipped: 1 }, cancelled_at: "2026-12-26T10:00:00Z" }), "cancelled");
    assert.equal(sendShownStatus({ recipient_counts: { ...nobody, sent: 1 }, status: "sent" }), "sent");
  });
});

describe("a send and its recipients", () => {
  it("reads the send by id", async () => {
    const { api, calls } = scriptedClient(json(200, { id: SEND_ID }));

    assert.deepEqual(await fetchSend(api, SEND_ID), { id: SEND_ID });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/${SEND_ID}`);
  });

  it("reports an id that is not a UUID as a broken link, without a request", async () => {
    const { api, calls } = scriptedClient();

    const error = await fetchSend(api, "not-a-send").catch((reason: unknown) => reason);

    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "request.id_invalid");
    assert.equal(calls.length, 0);
  });

  it("asks for who was tried and not reached only where the API counts the skipped", async () => {
    const { api, calls } = scriptedClient(json(200, []), json(200, []), json(200, []));
    const counts = { pending: 0, processing: 0, sent: 6, failed: 4 };
    const asked = (index: number) => new URL(calls[index].url).searchParams.get("status");

    await fetchRecipientPage(api, SEND_ID, { status: "failed", page: 1 }, undefined, { ...counts, skipped: 0 });
    await fetchRecipientPage(api, SEND_ID, { status: "failed", page: 1 }, undefined, counts);
    await fetchRecipientPage(api, SEND_ID, { status: "skipped", page: 1 }, undefined, { ...counts, skipped: 2 });

    assert.deepEqual([asked(0), asked(1), asked(2)], ["not_reached", "failed", "skipped"]);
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

  it("names a News send by its audience, not by the first of its people", () => {
    const send = { audience: audience({ kind: "single", recipient_full_name: "Ayşe Yılmaz", recipient_email: "ayse@example.com" }) };
    const source = { kind: "news", ref: "news:bahar", slug: "bahar", version: 3 } as const;
    assert.equal(sendAudienceLabel(send).name, "Ayşe Yılmaz");
    assert.equal(sendAudienceLabel({ ...send, source }).name, "Ayşe Yılmaz");
    assert.deepEqual(sendAudienceLabel({ ...send, source: { ...source, audience_type: "members", teams: [], year: null } }), {
      kind: "people",
      name: "Kayıtlı herkes",
      detail: null,
      listId: null,
    });
  });

  // Keycloak did not answer in time, or the group is gone.
  it("falls back to a label only for a Keycloak group with no name", () => {
    const label = audienceLabel(audience({ mail_list_id: "group-2", name: null, source: "keycloak" }));
    assert.equal(label.kind, "group");
    assert.equal(label.name, "Kulüp grubu");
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
    assert.equal(templateLabel({ template_name: null }), "Şablon yok");
    assert.equal(templateLabel({ template_name: "  " }), "Şablon yok");
  });
});

describe("a send's recipients", () => {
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
    const created = { created_at: "2026-09-23T06:00:00Z" };
    assert.match(noRecipientsNote(created, new Date("2026-09-23T06:00:30Z")), /sıraya alınıyor/);
    assert.match(noRecipientsNote(created, new Date("2026-09-23T06:05:00Z")), /Kimseye posta gitmedi/);
  });

  it("explain a scheduled send that has queued no one yet, or never did", () => {
    const at = (state: "scheduled" | "firing" | "fired" | "fire_failed" | "cancelled") =>
      noRecipientsNote({ created_at: "2026-09-20T06:00:00Z", schedule: { scheduled_at: "2026-09-23T06:00:00Z", state, fired_at: "2026-09-23T06:00:05Z" } }, new Date("2026-09-23T06:00:30Z"));
    assert.match(at("scheduled"), /gidiş saatinde/);
    assert.match(at("fire_failed"), /başlatılamadı/);
    assert.match(at("cancelled"), /iptal edildi/);
    // Once it went, its minute starts when it went.
    assert.match(at("fired"), /sıraya alınıyor/);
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
    assert.equal(contentNote({ content_access: "expired" })?.text, "Silindi: saklama süresi doldu.");
    // A backend from before content says nothing, and the page says nothing either.
    assert.equal(contentNote({}), null);
    assert.match(CONTENT_MISSING_TEXT.unavailable, /^Posta yok: alıcının hesabı silindi/);
  });

  it("opens a send masked by an older release as it was kept, saying in one line its codes and links do not come back", () => {
    const masked = contentNote({ content_access: "masked", content_expires_at: "2027-01-10T09:00:00Z" })?.text ?? "";
    assert.equal(masked, "Kodlar ve bağlantılar eski sürümde gizlenmişti; geri gelmez.");
    assert.equal(contentOpens("masked"), true);
    assert.equal(contentOpens("available"), true);
    for (const access of ["sensitive", "restricted", "pending", "expired", "not_kept", "unavailable", undefined] as const) {
      assert.equal(contentOpens(access), false, String(access));
    }
  });

  it("says in one line that a send emptied before such content was kept is gone", () => {
    const note = contentNote({ content_access: "not_kept" })?.text ?? "";
    assert.match(note, /^Silindi: /);
    assert.doesNotMatch(note, /mask|gizli/i);
    assert.equal(CONTENT_MISSING_TEXT.not_kept, note);
  });

  it("an older backend's restricted, pending or sensitive reads as content it cannot open, naming no role", () => {
    for (const access of ["restricted", "pending", "sensitive"] as const) {
      const note = contentNote({ content_access: access })?.text ?? "";
      assert.equal(note, "Bu postanın içeriği açılamıyor.", access);
      assert.equal(CONTENT_MISSING_TEXT[access], note, access);
      assert.doesNotMatch(note, /göremezsin|yetki|yönetici|mask/i, access);
    }
  });
});
