import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { showsAuditRecords } from "./audit-records";

describe("a list of the auditor's", () => {
  it("shows once the API answered, and stays while another page loads", () => {
    assert.equal(showsAuditRecords({ status: "loading" }, false), false);
    assert.equal(showsAuditRecords({ status: "loading" }, true), true);
    assert.equal(showsAuditRecords({ status: "success" }, false), true);
    assert.equal(showsAuditRecords({ status: "error", code: 500 }, false), true);
    // No such route yet, or the permission was taken away.
    assert.equal(showsAuditRecords({ status: "error", code: 404 }, false), false);
    assert.equal(showsAuditRecords({ status: "error", code: 403 }, true), false);
  });
});
