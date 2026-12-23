import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import { csvFiltersText, fetchCsvDownloads, readsCsvDownloads, showsCsvDownloads } from "./csv-download-records";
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

  it("says what narrowed the file, the last day included, a search only as given", () => {
    const text = (filters: Parameters<typeof csvFiltersText>[0]["filters"]) => csvFiltersText({ filters });
    assert.equal(text({}), "");
    assert.equal(
      text({ status: "failed", kind: ["bulk", "single"], from: "2026-10-31T21:00:00Z", before: "2026-11-30T21:00:00Z", q: true, sent_by: true }),
      "Toplu, Tek kişiye · Sorunlu · 1 Kas – 30 Kas · tek gönderen · arama",
    );
    assert.equal(text({ from: "2026-10-31T21:00:00Z", before: "2026-11-01T21:00:00Z" }), "1 Kas");
    assert.equal(text({ before: "2026-11-30T21:00:00Z", template_id: "t", list_id: "l" }), "30 Kas öncesi · tek şablon · tek liste");
    assert.equal(text({ reason: "unsubscribed" }), "Abonelikten çıkan");
  });
});
