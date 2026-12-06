import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mailButtonRows, seriesColumns, seriesRows, sparkValues, trackedLine } from "./tracking-block";

const NEWS = "https://yildizskylab.com/haber/eylul-bulteni";
const EVENT = "https://yildizskylab.com/etkinlik/gecekodu?ref=bulten";
const link = (id: number, position: number, extra: Record<string, unknown> = {}) => ({ id, position, clicks: 2, unique_clickers: 1, ...extra });

describe("a mail's buttons in Açılma ve tıklama", () => {
  it("are none before B-2: links without a role are not shown, nor their clickers", () => {
    const buttons = mailButtonRows([link(1, 0, { url: NEWS }), link(2, 1, { url: EVENT })]);
    assert.deepEqual(buttons, { any: false, rows: [], cleared: null });
  });

  it("are none for a mail whose links are all the frame's", () => {
    assert.equal(mailButtonRows([link(1, 0, { url: "https://yildizskylab.com", label: "SKY LAB", label_source: "text", role: "system" })]).any, false);
  });

  it("are the mail's own, by text and target in the mail's order, two alike told apart by place", () => {
    const buttons = mailButtonRows([
      link(3, 2, { url: NEWS, label: "Kapak görseli", label_source: "alt", role: "content" }),
      link(1, 0, { url: NEWS, label: "Haberi oku", label_source: "text", role: "content" }),
      link(9, 3, { url: "https://yildizskylab.com", label: "SKY LAB", label_source: "text", role: "system" }),
      link(2, 1, { url: EVENT, label: "Kayıt ol", label_source: "text", role: "content" }),
      link(4, 4, { url: EVENT, label: "Kayıt ol", label_source: "text", role: "content" }),
      link(5, 5, { url: "https://forms.example.test/x", label: null, label_source: "none", role: "content" }),
      link(6, 6, { url: "https://yildizskylab.com/u/abc", label: null, label_source: "personal", role: "content" }),
    ]);
    assert.equal(buttons.any, true);
    assert.deepEqual(
      buttons.rows.map((row) => [row.name, row.target]),
      [
        ["Haberi oku", "yildizskylab.com/haber/eylul-bulteni"],
        ["Kayıt ol · üstte", "yildizskylab.com/etkinlik/gecekodu"],
        ["Kapak görseli", "yildizskylab.com/haber/eylul-bulteni"],
        ["Kayıt ol · altta", "yildizskylab.com/etkinlik/gecekodu"],
        ["Görsel: forms.example.test", "forms.example.test/x"],
        ["yildizskylab.com/u/abc", "yildizskylab.com/u/abc"],
      ],
    );
    for (const row of buttons.rows) assert.doesNotMatch(row.name, /\d+\. bağlantı|Bağlantı \d|Bilinmeyen bağlantı/);
  });

  it("keep counting a year on, when the addresses and texts were cleared: no rows, and a line saying why", () => {
    const buttons = mailButtonRows([link(1, 0, { url: null, url_cleared_reason: "expired", label: null, label_source: "text", role: "content" })]);
    assert.deepEqual(buttons, { any: true, rows: [], cleared: "expired" });
    const erased = mailButtonRows([
      link(1, 0, { url: null, url_cleared_reason: "erased", label: null, label_source: "text", role: "content" }),
      link(2, 1, { url: NEWS, label: "Haberi oku", label_source: "text", role: "content" }),
    ]);
    assert.equal(erased.cleared, "erased");
    assert.deepEqual(erased.rows.map((row) => row.name), ["Haberi oku"]);
  });
});

describe("the block's lines and series", () => {
  it("says how many were tracked and why the rest were not", () => {
    assert.deepEqual(trackedLine({ tracked_recipients: 11, untracked_by_reason: { no_account: 1 } }), { text: "11 kişi takip edildi · 1 edilmedi", reasons: "Hesabı yok: 1" });
    assert.deepEqual(trackedLine({ tracked_recipients: 3, untracked_by_reason: {} }), { text: "3 kişi takip edildi", reasons: null });
  });

  it("has click columns only for a mail with buttons", () => {
    assert.deepEqual(seriesColumns(false).map((column) => column.key), ["likely_human_opens", "automated_opens"]);
    assert.equal(seriesColumns(true).length, 4);
  });

  it("draws the likely real opens, with the clicks only for a mail with buttons, and nothing for an empty series", () => {
    const rows = seriesRows({
      series: [
        { at: "2026-09-20T09:00:00Z", interval: "hour", likely_human_opens: 3, automated_opens: 2, likely_human_clicks: 2, automated_clicks: 0 },
        { at: "2026-09-20T11:00:00Z", interval: "hour", likely_human_opens: 1, automated_opens: 0, likely_human_clicks: 0, automated_clicks: 0 },
      ],
    });
    assert.equal(rows.length, 3);
    assert.deepEqual(sparkValues(rows, false), [3, 0, 1]);
    assert.deepEqual(sparkValues(rows, true), [5, 0, 1]);
    assert.deepEqual(seriesRows({ series: [] }), []);
    assert.deepEqual(seriesRows({ series: undefined }), []);
  });
});
