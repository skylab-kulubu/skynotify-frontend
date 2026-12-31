import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { reportReason, undeliveredClause, undeliveredLabel } from "./undelivered";

describe("why a mail did not reach", () => {
  it("names each reason, and an older backend's silence as the one it counted", () => {
    assert.equal(undeliveredLabel("mailbox_full"), "Posta kutusu dolu");
    assert.equal(undeliveredLabel("refused"), "Alıcının sunucusu reddetti");
    assert.equal(undeliveredLabel(undefined), "Adres yok");
    assert.equal(undeliveredLabel("newer_reason"), "Geri döndü");
    assert.equal(undeliveredClause("refused"), "alıcının sunucusu reddetti");
  });

  it("reads a report's codes as the backend does", () => {
    const cases: ReadonlyArray<[string, string | null, string]> = [
      ["hard", "5.1.1", "no_address"],
      ["hard", "5.4.1", "no_address"],
      ["soft", "5.2.2", "mailbox_full"],
      ["soft", "4.2.2", "mailbox_full"],
      ["soft", "5.2.1", "mailbox_disabled"],
      ["soft", "4.4.7", "unreachable"],
      ["soft", "5.4.1", "refused"],
      ["soft", "5.7.1", "refused"],
      ["soft", null, "refused"],
    ];
    for (const [kind, status, want] of cases) assert.equal(reportReason(kind, status), want, `${kind} ${status}`);
  });
});
