import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import { csvFiltersText, fetchCsvDownloads, readsCsvDownloads, showsCsvDownloads, type CsvDownloadRecord } from "./csv-download-records";
import { accessOf, ROLE } from "./roles";

describe("who downloaded a CSV file", () => {
  it("is read by the audit role, with SkyNotify's access, and not by one that downloads the files", () => {
    assert.equal(readsCsvDownloads(accessOf([ROLE.access, ROLE.auditRead]).can), true);
    assert.equal(readsCsvDownloads(accessOf([ROLE.auditRead]).can), false);
    assert.equal(readsCsvDownloads(accessOf([ROLE.access, ROLE.mailsRead, ROLE.mailsWrite, ROLE.suppressionsManage]).can), false);
  });

  it("is asked a page at a time", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "21" }));
    assert.equal((await fetchCsvDownloads(api, 2)).total, 21);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/csv_downloads?_start=20&_end=40`);
  });

  it("shows once the API answered, and stays while another page loads", () => {
    assert.equal(showsCsvDownloads({ status: "loading" }, false), false);
    assert.equal(showsCsvDownloads({ status: "loading" }, true), true);
    assert.equal(showsCsvDownloads({ status: "success" }, false), true);
    assert.equal(showsCsvDownloads({ status: "error", code: 500 }, false), true);
    // No such route yet, or the role was taken away.
    assert.equal(showsCsvDownloads({ status: "error", code: 404 }, false), false);
    assert.equal(showsCsvDownloads({ status: "error", code: 403 }, true), false);
  });

  const text = (filters: CsvDownloadRecord["filters"], created_at = "2026-12-21T09:40:00Z") => csvFiltersText({ filters, created_at });

  it("says what narrowed the file, a search and a sender only as given", () => {
    assert.equal(text({}), "");
    assert.equal(
      text({ status: "failed", kind: ["bulk"], from: "2026-10-31T21:00:00Z", before: "2026-11-30T21:00:00Z", q: true, sent_by: true }),
      "Toplu · Sorunlu · 1 Kas – 30 Kas · tek gönderen · arama",
    );
    assert.equal(text({ template_id: "t", list_id: "l" }), "tek şablon · tek liste");
    assert.equal(text({ reason: "unsubscribed" }), "Abonelikten çıkan");
  });

  it("names the send list's first tab as the list does, not as a filter by two kinds", () => {
    assert.equal(text({ kind: ["bulk", "single"] }), "Elle gönderilenler");
    assert.equal(text({ kind: ["single"] }), "Tek kişiye");
    assert.equal(text({ kind: ["system"] }), "Otomatik");
  });

  it("counts the first and the last day in", () => {
    assert.equal(text({ from: "2026-10-31T21:00:00Z" }), "1 Kas ve sonrası");
    assert.equal(text({ before: "2026-11-30T21:00:00Z" }), "30 Kas ve öncesi");
    assert.equal(text({ from: "2026-10-31T21:00:00Z", before: "2026-11-01T21:00:00Z" }), "1 Kas");
  });

  it("writes a day's year when the file was downloaded in another, by the club's clock", () => {
    const winter = { from: "2026-12-27T21:00:00Z", before: "2027-01-03T21:00:00Z" };
    assert.equal(text(winter, "2027-01-05T09:00:00Z"), "28 Ara 2026 – 3 Oca");
    assert.equal(text({ from: winter.from }, "2026-12-31T20:59:00Z"), "28 Ara ve sonrası");
    assert.equal(text({ from: winter.from }, "2026-12-31T21:01:00Z"), "28 Ara 2026 ve sonrası");
  });
});
