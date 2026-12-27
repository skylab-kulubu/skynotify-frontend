import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clickedFigure,
  deliveredFigure,
  openedFigure,
  readReportView,
  reportBadge,
  reportCsv,
  reportFiltered,
  reportHref,
  reportState,
  reportTotals,
  summaryScope,
  undeliveredFigure,
  unsubscribedFigure,
  type SendReport,
} from "./send-reports";

const TEMPLATE = "3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f607";
const read = (search: string) => readReportView(new URLSearchParams(search));

function send(report: Partial<SendReport> = {}): SendReport {
  return {
    id: "1",
    created_at: "2026-11-20T09:00:00Z",
    kind: "bulk",
    status: "sent",
    purpose: "duyuru",
    template_id: TEMPLATE,
    template_name: "Kasım bülteni",
    template_key: null,
    audience: { kind: "mailing_list", mail_list_id: "l", name: "Üyeler", source: "internal", recipient_full_name: null, recipient_email: null },
    recipients: 200,
    sent: 196,
    pending: 0,
    cancelled_at: null,
    tracking_requested: true,
    delivered: 190,
    undelivered: 8,
    refused: 2,
    tracking: { retained: false, tracked_recipients: 180, unique_likely_human_opens: 90, unique_clickers: 18 },
    unsubscribed: 3,
    ...report,
  };
}

// What the server answers while a send goes out: `failed` from the first failure on, 160 of 200 still waiting.
const going = (report: Partial<SendReport> = {}) =>
  send({ status: "failed", sent: 39, pending: 160, delivered: 38, undelivered: 2, refused: 1, tracking: { retained: false, tracked_recipients: 200, unique_likely_human_opens: 9, unique_clickers: 2 }, unsubscribed: 0, ...report });
// Cancelled after 40 went out: the rest are skipped, and the status is `sent`.
const stopped = (report: Partial<SendReport> = {}) => send({ status: "sent", sent: 40, pending: 0, cancelled_at: "2026-11-20T09:05:00Z", delivered: 40, undelivered: 0, refused: 0, unsubscribed: 0, ...report });
// Nothing queued: waiting for its time, cancelled before it, or never fired.
const unqueued = (status: "scheduled" | "cancelled" | "fire_failed") =>
  send({ status, recipients: 0, sent: 0, cancelled_at: status === "cancelled" ? "2026-11-20T09:05:00Z" : null, delivered: 0, undelivered: 0, refused: 0, tracking: { retained: false, tracked_recipients: 0, unique_likely_human_opens: 0, unique_clickers: 0 }, unsubscribed: null });
/** As a backend from before the three fields answers. */
const older = (report: SendReport): SendReport => ({ ...report, pending: undefined, cancelled_at: undefined, tracking_requested: undefined });

describe("the address of Raporlar", () => {
  it("opens on every send to many, newest first", () => {
    const view = read("");
    assert.deepEqual(view, { kind: "bulk", template: "", from: "", to: "", sort: { field: "created_at", direction: "desc" }, page: 1 });
    assert.equal(reportHref(view), "/reports");
  });

  it("keeps the filters, the order and the page", () => {
    const address = `/reports?kind=system&template=${TEMPLATE}&from=2026-11-01&to=2026-11-30&sort=open_rate&order=asc&page=3`;
    assert.equal(reportHref(read(address.split("?")[1])), address);
  });

  it("reads what the API would refuse as the default", () => {
    assert.equal(reportHref(read("kind=hepsi&template=bülten&from=2026-02-31&to=dün&sort=recipients&order=yukarı&page=0")), "/reports");
    assert.equal(reportHref(read("from=2026-11-30&to=2026-11-01")), "/reports?from=2026-11-01&to=2026-11-30");
  });

  it("counts the template and the days as filters, the kind not", () => {
    assert.equal(reportFiltered(read("kind=single&page=2")), false);
    assert.equal(reportFiltered(read("to=2026-11-30")), true);
    assert.equal(reportFiltered(read(`template=${TEMPLATE}`)), true);
  });

  it("asks for the file with the same filters, without the order and the page", () => {
    assert.deepEqual(reportCsv(read(`template=${TEMPLATE}&from=2026-11-01&sort=open_rate&page=2`)), {
      path: "/mail_tasks.csv",
      query: { kind: "bulk", template_id: TEMPLATE, from: "2026-11-01" },
      name: "raporlar.csv",
    });
    assert.deepEqual(reportCsv(read("kind=all")).query, {});
  });
});

describe("a send's figures", () => {
  it("gives a share and what it is of", () => {
    assert.deepEqual(deliveredFigure(send()), { value: "%95", note: "190 / 200" });
    assert.deepEqual(openedFigure(send()), { value: "%50", note: "90 / 180" });
    assert.deepEqual(clickedFigure(send()), { value: "%10", note: "18 / 180" });
    assert.deepEqual(unsubscribedFigure(send()), { value: "3" });
    assert.deepEqual(undeliveredFigure(send()), { value: "8" });
  });

  it("leaves the ones skipped on purpose out of the delivery share, and a send that skipped everyone out of the summary", () => {
    const partly = send({ recipients: 210, skipped: 10 });
    assert.deepEqual(deliveredFigure(partly), { value: "%95", note: "190 / 200" });
    assert.deepEqual(reportTotals([partly])[0], { key: "delivered", label: "Teslim", value: "%95", note: "190 / 200", trend: undefined });
    const nobody = send({ status: "failed", recipients: 4, skipped: 4, sent: 0, delivered: 0, undelivered: 0, refused: 0, tracking: null, unsubscribed: null });
    for (const figure of [deliveredFigure, openedFigure, clickedFigure, unsubscribedFigure, undeliveredFigure]) assert.deepEqual(figure(nobody), { value: "—" });
    assert.equal(reportTotals([partly, nobody])[0].note, "190 / 200");
    assert.equal(reportTotals([partly, nobody]).at(-1)?.note, "200 kişi");
    assert.equal(reportBadge(nobody), "skipped");
    assert.equal(reportBadge({ ...nobody, inbox_written: 40 }), null);
    assert.equal(reportBadge({ ...nobody, cancelled_at: "2026-11-20T09:05:00Z" }), "cancelled");
    assert.equal(reportBadge(partly), null);
    assert.equal(summaryScope([partly, nobody], 2), "1 gönderimin özeti; 1 gönderilmeyen gönderim katılmadı");
  });

  it("says a count SkyNotify does not know is not known, never 0", () => {
    const blind = send({ delivered: null, undelivered: null, refused: null, tracking: null, unsubscribed: null });
    for (const figure of [deliveredFigure, openedFigure, clickedFigure, unsubscribedFigure, undeliveredFigure]) {
      assert.deepEqual(figure(blind), { value: "bilinmiyor", unknown: true });
    }
  });

  it("works out no share of nobody tracked, nor clicks of links without a role", () => {
    const tracking = { retained: false, tracked_recipients: 0, unique_likely_human_opens: 0, unique_clickers: 0 };
    assert.equal(openedFigure(send({ tracking })).value, "bilinmiyor");
    assert.equal(clickedFigure(send({ tracking })).value, "bilinmiyor");
    const plain = send({ tracking: { ...tracking, tracked_recipients: 10, unique_clickers: null } });
    assert.deepEqual(openedFigure(plain), { value: "%0", note: "0 / 10" });
    assert.equal(clickedFigure(plain).value, "bilinmiyor");
  });

  it("knows at least the refused ones when what came back later is not known", () => {
    assert.equal(undeliveredFigure(send({ undelivered: null, refused: 4 })).value, "en az 4");
    assert.equal(undeliveredFigure(send({ undelivered: null, refused: 0 })).value, "bilinmiyor");
  });

  it("gives no share while some still wait, whatever the status says", () => {
    for (const status of ["failed", "sending"] as const) {
      assert.deepEqual(deliveredFigure(going({ status })), { value: "38 / 200" });
      assert.deepEqual(openedFigure(going({ status })), { value: "9 / 200" });
      // The word the send list has for it.
      assert.equal(reportBadge(going({ status })), status);
    }
    assert.deepEqual(undeliveredFigure(going()), { value: "2" });
  });

  it("gives no share of a send cancelled on the way, and says it was", () => {
    for (const cancelled of [stopped(), stopped({ status: "failed", sent: 39, delivered: 39, undelivered: 1, refused: 1 })]) {
      assert.equal(reportBadge(cancelled), "cancelled");
      assert.deepEqual(deliveredFigure(cancelled), { value: `${cancelled.delivered} / 200` });
      assert.deepEqual(clickedFigure(cancelled), { value: "18 / 180" });
    }
  });

  it("gives counts and no share when the server does not say whether the send is done", () => {
    for (const status of ["sent", "failed"] as const) {
      const report = older(send({ status }));
      assert.equal(reportState(report), "unsure");
      assert.deepEqual([deliveredFigure(report), openedFigure(report), clickedFigure(report)], [{ value: "190 / 200" }, { value: "90 / 180" }, { value: "18 / 180" }]);
    }
    assert.equal(openedFigure(older(send({ tracking: null }))).value, "bilinmiyor");
  });

  it("has a badge for a send not done or with a failure, and none for one that went well", () => {
    assert.equal(reportBadge(send()), null);
    for (const failed of [send({ status: "failed" }), older(send({ status: "failed" })), send({ status: "failed", recipients: 0, sent: 0 })]) assert.equal(reportBadge(failed), "failed");
    assert.equal(reportBadge(older(send())), null);
    for (const status of ["scheduled", "cancelled", "fire_failed"] as const) assert.equal(reportBadge(unqueued(status)), status);
  });

  it("says a send is paused while some wait to be resumed, not that it goes out", () => {
    const paused = { paused_at: "2026-11-20T09:05:00Z", paused_reason: "failure_rate" } as const;
    assert.equal(reportBadge(going(paused)), "paused");
    assert.equal(reportBadge(going({ ...paused, status: "sending" })), "paused");
    assert.deepEqual(deliveredFigure(going(paused)), { value: "38 / 200" });
    assert.equal(reportBadge(send(paused)), null);
    assert.equal(reportBadge(stopped(paused)), "cancelled");
  });

  it("tells a send that was never tracked from one whose counts are gone", () => {
    for (const figure of [openedFigure, clickedFigure]) {
      assert.deepEqual(figure(send({ tracking_requested: false, tracking: null })), { value: "izlenmiyor", unknown: true });
      assert.deepEqual(figure(send({ tracking_requested: true, tracking: null })), { value: "bilinmiyor", unknown: true });
    }
  });

  it("keeps %100 for everyone and %0 for no one", () => {
    const delivered = (part: number, recipients: number) => deliveredFigure(send({ recipients, delivered: part })).value;
    assert.equal(delivered(1000, 1000), "%100");
    assert.equal(delivered(998, 1000), "%99,8");
    assert.equal(delivered(9999, 10000), "%99,9");
    assert.equal(delivered(994, 1000), "%99");
    assert.equal(delivered(0, 1000), "%0");
    assert.equal(delivered(2, 1000), "%0,2");
    assert.equal(delivered(1, 100000), "%0,1");
  });

  it("has nothing to say of a send without recipients, or of unsubscribes by a mail without the link", () => {
    for (const status of ["scheduled", "cancelled", "fire_failed"] as const) {
      for (const figure of [deliveredFigure, openedFigure, clickedFigure, unsubscribedFigure, undeliveredFigure]) assert.deepEqual(figure(unqueued(status)), { value: "—" });
    }
    assert.equal(unsubscribedFigure(send({ purpose: "islem", unsubscribed: null })).value, "—");
  });
});

describe("the summary", () => {
  const figures = (sends: readonly SendReport[]) => Object.fromEntries(reportTotals(sends).map(({ key, value, note }) => [key, note ? `${value} (${note})` : value]));

  it("weighs a send by its people", () => {
    const small = send({ recipients: 10, delivered: 0, unsubscribed: 0, tracking: { retained: false, tracked_recipients: 20, unique_likely_human_opens: 20, unique_clickers: 2 } });
    assert.deepEqual(figures([send(), small]), { delivered: "%90 (190 / 210)", opened: "%55 (110 / 200)", clicked: "%10 (20 / 200)", unsubscribed: "3 (210 kişi)" });
  });

  it("leaves a send whose figure is not known out of it, and says how many", () => {
    assert.deepEqual(figures([send(), send({ delivered: null, tracking: null, unsubscribed: null })]), {
      delivered: "%95 (1 gönderimde bilinmiyor)",
      opened: "%50 (1 gönderimde bilinmiyor)",
      clicked: "%10 (1 gönderimde bilinmiyor)",
      unsubscribed: "3 (1 gönderimde bilinmiyor)",
    });
    assert.deepEqual(figures([send({ delivered: null, tracking: null, unsubscribed: null })]), {
      delivered: "bilinmiyor (1 gönderim)",
      opened: "bilinmiyor (1 gönderim)",
      clicked: "bilinmiyor (1 gönderim)",
      unsubscribed: "bilinmiyor (1 gönderim)",
    });
  });

  it("says which sends are not tracked, apart from the ones not known", () => {
    const off = send({ tracking_requested: false, tracking: null });
    const gone = send({ tracking: null });
    assert.equal(figures([send(), off]).opened, "%50 (1 gönderim izlenmiyor)");
    assert.equal(figures([send(), off, gone]).clicked, "%10 (1 bilinmiyor, 1 izlenmiyor)");
    assert.equal(figures([off, off]).opened, "izlenmiyor (2 gönderim)");
    assert.equal(figures([off, gone]).opened, "bilinmiyor (1 bilinmiyor, 1 izlenmiyor)");
    assert.equal(figures([send(), off]).delivered, "%95 (380 / 400)");
  });

  it("leaves out the sends still going and the cancelled ones, and says so", () => {
    const sends = [going(), stopped(), send(), unqueued("scheduled"), send(), stopped()];
    assert.deepEqual(figures(sends), figures([send(), send()]));
    assert.equal(summaryScope(sends, 6), "2 gönderimin özeti; 1 süren, 2 iptal edilen, 1 zamanlanmış gönderim katılmadı");
    assert.equal(summaryScope([send(), going()], 2), "1 gönderimin özeti; 1 süren gönderim katılmadı");
    assert.equal(summaryScope([send(), send()], 2), "2 gönderimin özeti");
  });

  it("says when it is of the newest sends only", () => {
    assert.equal(summaryScope([send(), send()], 110), "Son 2 gönderimin özeti");
    assert.equal(summaryScope([send(), stopped()], 110), "Son 2 gönderimden 1 tanesinin özeti; 1 iptal edilen gönderim katılmadı");
  });

  it("has no figures when none of the sends is done, or the server does not say", () => {
    assert.deepEqual(reportTotals([going(), unqueued("cancelled")]), []);
    assert.equal(summaryScope([going()], 1), "Özetlenecek gönderim yok; 1 süren gönderim katılmadı");
    assert.deepEqual(reportTotals([older(send())]), []);
    assert.equal(summaryScope([older(send())], 1), null);
  });

  it("calls neither a paused send going nor one that went to the inbox alone without recipients", () => {
    const paused = going({ paused_at: "2026-11-20T09:05:00Z" });
    const inbox = send({ recipients: 0, sent: 0, delivered: 0, undelivered: 0, refused: 0, tracking: null, unsubscribed: null, inbox_written: 40 });
    const mailSkipped = send({ status: "failed", recipients: 4, skipped: 4, sent: 0, inbox_written: 4 });
    assert.equal(reportBadge(inbox), null);
    assert.equal(summaryScope([send(), going(), paused, inbox, mailSkipped], 5), "1 gönderimin özeti; 1 süren, 1 duraklatılan, 2 yalnız kutuya giden gönderim katılmadı");
    assert.equal(summaryScope([send(), send({ recipients: 0, sent: 0 })], 2), "1 gönderimin özeti; 1 alıcısız gönderim katılmadı");
  });

  it("does not count unsubscribes of mails without the link", () => {
    assert.equal(figures([send(), send({ purpose: "islem", unsubscribed: null })]).unsubscribed, "3 (200 kişi)");
  });

  it("draws the opens and clicks oldest first, and no line with a send missing", () => {
    const opened = (opens: number) => send({ tracking: { retained: false, tracked_recipients: 100, unique_likely_human_opens: opens, unique_clickers: 1 } });
    const trends = (sends: readonly SendReport[]) => reportTotals(sends).map(({ trend }) => trend);
    assert.deepEqual(trends([opened(60), opened(40)]), [undefined, [40, 60], [1, 1], undefined]);
    assert.deepEqual(trends([opened(60), opened(40), send({ tracking: null })]), [undefined, undefined, undefined, undefined]);
  });
});
