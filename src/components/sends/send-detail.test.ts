import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SendRecipientCounts } from "@/lib/sends";
import { clickedButtonsText, detailFilters, detailHref, keptBy, mailButtonNames, openCounts, readDetailView, recipientsFile, showsReasons, shownRange } from "./send-detail";

const NEWS = "https://yildizskylab.com/haber/eylul-bulteni";
const EVENT = "https://yildizskylab.com/etkinlik/gecekodu";

describe("a send's recipients as a file", () => {
  const counts = { pending: 0, processing: 0, sent: 9, failed: 3, undelivered: 1, skipped: 1 };
  const file = (filter: Parameters<typeof recipientsFile>[1], recipient_counts: SendRecipientCounts = counts) => {
    const { source, label } = recipientsFile({ id: "g1", recipient_counts }, filter);
    return [label, source.query ?? null, source.narrowed ?? false];
  };

  it("are all of them without a filter", () => {
    assert.deepEqual(file("all"), ["Bütün alıcıları indir", null, false]);
  });

  it("are the ones the filter shows, asked for with the word its list is asked with", () => {
    assert.deepEqual(file("failed"), ["Ulaşmayanları indir", { status: "not_reached" }, true]);
    assert.deepEqual(file("skipped"), ["Gönderilmeyenleri indir", { status: "skipped" }, true]);
    assert.deepEqual(file("sent"), ["Gönderilenleri indir", { status: "sent" }, true]);
    assert.deepEqual(file("pending"), ["Sıradakileri indir", { status: "pending" }, true]);
    assert.deepEqual(file("not_opened"), ["Açmayanları indir", { filter: "not_opened" }, true]);
    assert.deepEqual(file("clicked"), ["Tıklayanları indir", { filter: "clicked" }, true]);
    // An older backend's list has every failed row, the skipped ones too.
    assert.deepEqual(file("failed", { ...counts, skipped: undefined }), ["Ulaşmayanları indir", { status: "failed" }, true]);
  });
});

describe("a send's recipient filters", () => {
  const counts = { pending: 2, processing: 1, sent: 9, failed: 3, undelivered: 1 };

  it("are Tümü, Ulaşmayan and Sırada, each counted; Ulaşmayan without the returned mail the queue cannot list", () => {
    assert.deepEqual(detailFilters(counts, "all"), [
      { value: "all", label: "Tümü", count: 15 },
      { value: "failed", label: "Ulaşmayan", count: 3 },
      { value: "pending", label: "Sırada", count: 2 },
    ]);
  });

  it("leave Sırada out once nobody waits, unless it is asked for", () => {
    const done = { ...counts, pending: 0, processing: 0 };
    assert.deepEqual(detailFilters(done, "all").map((filter) => filter.value), ["all", "failed"]);
    assert.deepEqual(detailFilters(done, "pending").at(-1), { value: "pending", label: "Sırada", count: 0 });
    // One still being sent may fail and wait again.
    assert.equal(detailFilters({ ...done, processing: 1 }, "all").at(-1)?.value, "pending");
  });

  it("add Gönderilmeyen for a send that skipped some, out of Ulaşmayan's count", () => {
    assert.deepEqual(detailFilters(counts, "all", { skipped: 2 }).slice(1, 3), [
      { value: "failed", label: "Ulaşmayan", count: 1 },
      { value: "skipped", label: "Gönderilmeyen", count: 2 },
    ]);
    assert.equal(detailFilters(counts, "skipped").some((filter) => filter.value === "skipped"), true);
    assert.deepEqual(readDetailView(new URLSearchParams("status=skipped")), { status: "skipped", page: 1 });
  });

  it("count the returned mail in Ulaşmayan where the API's filter finds it", () => {
    assert.deepEqual(detailFilters({ ...counts, skipped: 2 }, "all", { skipped: 2 })[1], { value: "failed", label: "Ulaşmayan", count: 2 });
    assert.equal(detailFilters({ ...counts, skipped: 2, undelivered: null }, "all", { skipped: 2 })[1].count, 1);
  });

  it("add the open filters where the opens are joined in, counted, and Ulaşmayan counts the returned mail there", () => {
    const opens = { notReached: 4, opened: 6, notOpened: 4, automatedOnly: 2, clicked: 3 };
    assert.deepEqual(
      detailFilters(counts, "all", { opens }).map((filter) => [filter.value, filter.label, filter.count]),
      [
        ["all", "Tümü", 15],
        ["failed", "Ulaşmayan", 4],
        ["pending", "Sırada", 2],
        ["opened", "Açılma görüldü", 6],
        ["not_opened", "Açmayan", 4],
        ["automated_only", "Yalnız otomatik", 2],
      ],
    );
    assert.deepEqual(detailFilters(counts, "all", { opens, buttons: true }).at(-1), { value: "clicked", label: "Tıklayan", count: 3 });
  });

  it("offer the open filters uncounted on a send the API filters, Tıklayan only for a mail with buttons", () => {
    const filters = detailFilters(counts, "all", { byServer: true });
    assert.deepEqual(filters.slice(3).map((filter) => [filter.value, filter.count]), [["opened", undefined], ["not_opened", undefined], ["automated_only", undefined]]);
    assert.equal(detailFilters(counts, "all", { byServer: true, buttons: true }).at(-1)?.value, "clicked");
    assert.equal(detailFilters(counts, "all", { buttons: true }).length, 3);
  });

  it("keep an older link's Gönderiliyor or Gönderilen while it is asked for", () => {
    assert.deepEqual(detailFilters(counts, "sent").at(-1), { value: "sent", label: "Gönderilen", count: 9 });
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
    // Mail that came back says why too; one refused while sending is in failed already.
    assert.equal(showsReasons({ ...base, failures, recipient_counts: { ...base.recipient_counts, undelivered: 1, refused: 0 } }), true);
    assert.equal(showsReasons({ ...base, failures, recipient_counts: { ...base.recipient_counts, undelivered: null } }), false);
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

describe("a send's address", () => {
  const id = "a1b2c3d4-0000-4000-8000-000000000001";

  it("keeps the open filters beside the queue's, and an unknown one reads as Tümü", () => {
    assert.deepEqual(readDetailView(new URLSearchParams("status=clicked&page=2")), { status: "clicked", page: 2 });
    assert.deepEqual(readDetailView(new URLSearchParams("status=not_opened")), { status: "not_opened", page: 1 });
    assert.deepEqual(readDetailView(new URLSearchParams("status=failed")), { status: "failed", page: 1 });
    assert.deepEqual(readDetailView(new URLSearchParams("status=bilinmeyen")), { status: "all", page: 1 });
    assert.equal(detailHref(id, { status: "opened", page: 2 }), `/mail-tasks/show/${id}?status=opened&page=2`);
    assert.equal(detailHref(id, { status: "failed", page: 1 }), `/mail-tasks/show/${id}?status=failed`);
    assert.equal(detailHref(id, { status: "all", page: 1 }), `/mail-tasks/show/${id}`);
  });
});

describe("a joined list's filters", () => {
  const sent = { mail_queue_status: "sent", valid: true };
  const tracking = (over: Record<string, unknown> = {}) => ({
    tracked: true,
    first_open_at: null,
    first_likely_human_open_at: null,
    automated_only: false,
    clicked_links: [] as { link_id: number }[],
    ...over,
  });
  const items = [
    { row: { status: sent }, tracking: tracking({ first_open_at: "x", first_likely_human_open_at: "x", clicked_links: [{ link_id: 2 }] }) },
    { row: { status: sent }, tracking: tracking({ first_open_at: "x", automated_only: true }) },
    { row: { status: sent }, tracking: tracking({ clicked_links: [{ link_id: 1 }] }) },
    // A scanner's click and nothing else: automatic only, no open seen.
    { row: { status: sent }, tracking: tracking({ automated_only: true }) },
    { row: { status: sent }, tracking: tracking() },
    { row: { status: sent }, tracking: tracking({ tracked: false }) },
    { row: { status: { mail_queue_status: "failed", valid: true } }, tracking: null },
  ];
  const buttons = new Map([[2, "Haberi oku"]]);

  it("count who opened, who did not, who only showed automatic opens and who pressed one of the mail's buttons", () => {
    assert.deepEqual(openCounts(items, buttons), { notReached: 1, opened: 2, notOpened: 3, automatedOnly: 2, clicked: 1 });
  });

  it("count no click on a link that is not the mail's button (the frame's, or one before B-2)", () => {
    assert.equal(keptBy("clicked", items[2], buttons), false);
    assert.equal(openCounts(items, new Map()).clicked, 0);
  });

  it("keep who was skipped apart from who was not reached", () => {
    const skipped = { row: { status: { mail_queue_status: "failed", valid: true }, failure_class: "same_person" }, tracking: null };
    assert.equal(keptBy("skipped", skipped, buttons), true);
    assert.equal(keptBy("failed", skipped, buttons), false);
    assert.equal(openCounts([...items, skipped], buttons).notReached, 1);
  });

  it("keep the queue's filters as they were", () => {
    assert.equal(items.filter((item) => keptBy("failed", item, buttons)).length, 1);
    assert.equal(items.filter((item) => keptBy("sent", item, buttons)).length, 6);
    // The mail that came back went out too: the API keeps it, for a bigger send and for the file.
    const returned = { row: { status: sent, undelivered: true }, tracking: tracking() };
    assert.deepEqual([keptBy("sent", returned, buttons), keptBy("failed", returned, buttons)], [true, true]);
    assert.equal(items.filter((item) => keptBy("all", item, buttons)).length, 7);
  });
});
