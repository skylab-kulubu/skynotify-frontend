import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clickedFigure,
  deliveredFigure,
  openedFigure,
  readReportView,
  reportCsv,
  reportFiltered,
  reportHref,
  reportTotals,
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
    delivered: 190,
    undelivered: 8,
    refused: 2,
    tracking: { retained: false, tracked_recipients: 180, unique_likely_human_opens: 90, unique_clickers: 18 },
    unsubscribed: 3,
    ...report,
  };
}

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

  it("gives no share while the send is going or was cancelled", () => {
    assert.deepEqual(deliveredFigure(send({ status: "sending", delivered: 40 })), { value: "40 / 200" });
    assert.deepEqual(openedFigure(send({ status: "cancelled" })), { value: "90 / 180" });
  });

  it("has nothing to say of a send without recipients, or of unsubscribes by a mail without the link", () => {
    const waiting = send({ status: "scheduled", recipients: 0, delivered: null, undelivered: null, tracking: null, unsubscribed: null });
    for (const figure of [deliveredFigure, openedFigure, clickedFigure, unsubscribedFigure, undeliveredFigure]) assert.deepEqual(figure(waiting), { value: "—" });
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

  it("does not count the sends still going, nor unsubscribes of mails without the link", () => {
    assert.equal(figures([send({ status: "sending", delivered: 0 })]).delivered, "—");
    assert.equal(figures([send(), send({ purpose: "islem", unsubscribed: null })]).unsubscribed, "3 (200 kişi)");
  });

  it("draws the opens and clicks oldest first, and no line with a send missing", () => {
    const opened = (opens: number) => send({ tracking: { retained: false, tracked_recipients: 100, unique_likely_human_opens: opens, unique_clickers: 1 } });
    const trends = (sends: readonly SendReport[]) => reportTotals(sends).map(({ trend }) => trend);
    assert.deepEqual(trends([opened(60), opened(40)]), [undefined, [40, 60], [1, 1], undefined]);
    assert.deepEqual(trends([opened(60), opened(40), send({ tracking: null })]), [undefined, undefined, undefined, undefined]);
  });
});
