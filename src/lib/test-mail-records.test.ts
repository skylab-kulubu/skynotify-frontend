import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import { ROLE, accessOf } from "./roles";
import { fetchTestMails, readsTestMails, testMailNote } from "./test-mail-records";

describe("who sent a test mail", () => {
  it("is read by the audit role, with SkyNotify's access, and not by one that sends the tests", () => {
    assert.equal(readsTestMails(accessOf([ROLE.access, ROLE.auditRead]).can), true);
    assert.equal(readsTestMails(accessOf([ROLE.auditRead]).can), false);
    assert.equal(readsTestMails(accessOf([ROLE.access, ROLE.mailsRead, ROLE.mailsWrite, ROLE.mailsSend]).can), false);
  });

  it("is asked a page at a time", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "21" }));
    assert.equal((await fetchTestMails(api, 2)).total, 21);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_test_sends?_start=20&_end=40`);
  });

  it("says which version went, and that it was a News record's", () => {
    assert.equal(testMailNote({ kind: "send", template_version_seq: 3 }), "Sürüm 3");
    assert.equal(testMailNote({ kind: "news", template_version_seq: 1 }), "Haber denemesi · Sürüm 1");
    assert.equal(testMailNote({ kind: "send", template_version_seq: null }), "");
  });
});
