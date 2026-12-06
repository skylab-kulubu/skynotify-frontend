import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clickedButtonsText, detailFilters, mailButtonNames, showsReasons, shownRange } from "./send-detail";

const NEWS = "https://yildizskylab.com/haber/eylul-bulteni";
const EVENT = "https://yildizskylab.com/etkinlik/gecekodu";

describe("a send's recipient filters", () => {
  const counts = { pending: 2, processing: 1, sent: 9, failed: 3, undelivered: 1 };

  it("are Tümü, Ulaşmayan and Sırada, each counted; Ulaşmayan without the returned mail the queue cannot list", () => {
    assert.deepEqual(detailFilters(counts, "all"), [
      { value: "all", label: "Tümü", count: 15 },
      { value: "failed", label: "Ulaşmayan", count: 3 },
      { value: "pending", label: "Sırada", count: 2 },
    ]);
  });

  it("add Açmayan where the opens are joined in, and Ulaşmayan counts the returned mail there", () => {
    assert.deepEqual(
      detailFilters(counts, "all", 4).map((filter) => [filter.value, filter.label, filter.count]),
      [
        ["all", "Tümü", 15],
        ["failed", "Ulaşmayan", 4],
        ["pending", "Sırada", 2],
        ["not_opened", "Açmayan", 4],
      ],
    );
  });

  it("keep an older link's Gönderiliyor or Ulaştı while it is asked for", () => {
    assert.deepEqual(detailFilters(counts, "sent").at(-1), { value: "sent", label: "Ulaştı", count: 9 });
    assert.deepEqual(detailFilters(counts, "processing").at(-1), { value: "processing", label: "Gönderiliyor", count: 1 });
    assert.equal(detailFilters(counts, "pending").length, 3);
  });
});

describe("the Neden column", () => {
  const base = { recipient_counts: { pending: 0, processing: 0, sent: 3, failed: 0 } };
  const failures = { transient: 0, permanent: 0, suppressed: 0, preference: 0, reserved: 0, render: 0, cancelled: 0, uncertain: 0 };

  it("stands on a send with failures or one retried by hand, from a backend that says why", () => {
    assert.equal(showsReasons({ ...base, failures, recipient_counts: { ...base.recipient_counts, failed: 1 } }), true);
    assert.equal(showsReasons({ ...base, failures, retry_rounds: 1 }), true);
    assert.equal(showsReasons({ ...base, failures }), false);
    assert.equal(showsReasons({ ...base, recipient_counts: { ...base.recipient_counts, failed: 1 } }), false);
  });
});

describe("the Tıkladı column", () => {
  it("has no buttons to name before B-2: a link without a role is no button", () => {
    assert.equal(mailButtonNames([{ id: 1, position: 0, clicks: 3, unique_clickers: 2 }]).size, 0);
    assert.equal(mailButtonNames(undefined).size, 0);
  });

  it("has none for a mail whose only links are the frame's", () => {
    assert.equal(mailButtonNames([{ id: 1, position: 0, url: "https://yildizskylab.com", label: "SKY LAB", label_source: "text", role: "system" }]).size, 0);
  });

  it("names the mail's own buttons by their text, two alike told apart by place", () => {
    const names = mailButtonNames([
      { id: 1, position: 0, url: "https://yildizskylab.com", label: "SKY LAB", label_source: "text", role: "system" },
      { id: 2, position: 1, url: NEWS, label: "Haberi oku", label_source: "text", role: "content" },
      { id: 3, position: 2, url: EVENT, label: "Kayıt ol", label_source: "text", role: "content" },
      { id: 4, position: 3, url: EVENT, label: "Kayıt ol", label_source: "text", role: "content" },
    ]);
    assert.deepEqual([...names.entries()], [
      [2, "Haberi oku"],
      [3, "Kayıt ol · üstte"],
      [4, "Kayıt ol · altta"],
    ]);
  });

  it("says the buttons a recipient pressed, in the mail's order, never a link by its place", () => {
    const names = mailButtonNames([
      { id: 2, position: 0, url: NEWS, label: "Haberi oku", label_source: "text", role: "content" },
      { id: 3, position: 1, url: EVENT, label: "Etkinlik sayfası", label_source: "text", role: "content" },
    ]);
    assert.equal(clickedButtonsText([{ link_id: 3 }, { link_id: 2 }], names), "Haberi oku, Etkinlik sayfası");
    assert.equal(clickedButtonsText([{ link_id: 9 }], names), "—");
    assert.equal(clickedButtonsText([], names), "—");
    assert.doesNotMatch(clickedButtonsText([{ link_id: 2 }], names), /\d+\. bağlantı/);
  });

  it("leaves out a button nothing is left to name it by, a year on", () => {
    const names = mailButtonNames([{ id: 2, position: 0, url: null, label: null, label_source: "text", role: "content" }]);
    assert.equal(names.size, 0);
  });
});

describe("the recipients' footer", () => {
  it("says which of how many are shown", () => {
    assert.equal(shownRange(30, 2, 5, 25), "30 kişiden 26–30");
    assert.equal(shownRange(null, 1, 5, 25), "");
    assert.equal(shownRange(3, 1, 0, 25), "");
  });
});
