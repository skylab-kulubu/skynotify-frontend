/**
 * A decision on a request (ticket 20) — an approver's approval, edit sent or
 * returned, or rejection; a submitter's acceptance or refusal of a returned
 * edit — as the page confirms it and the API takes it (ticket 19).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DECISIONS, decisionBody, decisionDone, decisionWords, returnExplains } from "./decisions";

const EDIT = { Subject: "Yeni konu", BodyHtml: "<p>x</p>" };

describe("what a decision posts", () => {
  it("is a rejection's reason", () => {
    assert.equal(DECISIONS.reject.path, "reject");
    assert.deepEqual(decisionBody("reject", "Tarih yanlış.", null), { reason: "Tarih yanlış." });
  });

  it("is the edit whole, with a note when there is one, to send or to return", () => {
    assert.equal(DECISIONS.approveEdited.path, "approve");
    assert.deepEqual(decisionBody("approveEdited", "", { body_variables: EDIT }), { body_variables: EDIT });
    assert.equal(DECISIONS.return.path, "return");
    assert.deepEqual(decisionBody("return", "Konuyu kısalttım.", { body_variables: EDIT }), { body_variables: EDIT, note: "Konuyu kısalttım." });
  });

  // An approval without body_variables sends the request as it stands.
  it("is nothing but a note for an approval as it stands, a refusal of an edit, or an acceptance", () => {
    assert.equal(decisionBody("approve", "", null), undefined);
    assert.deepEqual(decisionBody("approve", "Güzel.", null), { note: "Güzel." });
    assert.deepEqual(decisionBody("decline", "Konu böyle kalsın.", null), { note: "Konu böyle kalsın." });
    assert.equal(decisionBody("decline", "", null), undefined);
    assert.equal(decisionBody("accept", "", null), undefined);
  });
});

describe("the revision a decision was made on", () => {
  it("goes with every decision, whatever else it says", () => {
    assert.deepEqual(decisionBody("approve", "", null, { revision: 3 }), { revision: 3 });
    assert.deepEqual(decisionBody("approve", "", null, { goes: { kind: "requested" }, revision: 3 }), { revision: 3 });
    assert.deepEqual(decisionBody("return", "", { body_variables: EDIT }, { revision: 3 }), { body_variables: EDIT, revision: 3 });
    assert.deepEqual(decisionBody("reject", "Tarih yanlış.", null, { revision: 3 }), { reason: "Tarih yanlış.", revision: 3 });
  });

  it("goes with the submitter's answer to a returned edit", () => {
    assert.deepEqual(decisionBody("accept", "", null, { revision: 3 }), { revision: 3 });
    assert.deepEqual(decisionBody("decline", "Tarih yanlış.", null, { revision: 3 }), { note: "Tarih yanlış.", revision: 3 });
  });
});

describe("how a decision is asked for", () => {
  it("asks a rejection for a reason, the submitter's acceptance for nothing, and the rest for an optional note", () => {
    assert.deepEqual(DECISIONS.reject.text, { required: true, label: "Ret gerekçesi", placeholder: "İsteyen bunu görecek." });
    assert.equal(DECISIONS.accept.text, null);
    assert.deepEqual(DECISIONS.decline.text, { required: false, label: "Neden (isteğe bağlı)" });
    assert.deepEqual(DECISIONS.approve.text, { required: false, label: "İsteyene not (isteğe bağlı)" });
  });

  it("shows an edit beside what was submitted only when one goes with it, and marks refusals", () => {
    assert.deepEqual(
      Object.entries(DECISIONS)
        .filter(([, decision]) => decision.withEdit)
        .map(([name]) => name),
      ["approveEdited", "return"],
    );
    assert.deepEqual(
      Object.entries(DECISIONS)
        .filter(([, decision]) => decision.refusal)
        .map(([name]) => name),
      ["reject", "decline"],
    );
  });
});

describe("a decision on a request with a time of its own", () => {
  it("sends nothing about the time asked for, and says another or now", () => {
    assert.equal(decisionBody("approve", "", null, { goes: { kind: "requested" } }), undefined);
    assert.deepEqual(decisionBody("approve", "Uygun.", null, { goes: { kind: "now" } }), { send_now: true, note: "Uygun." });
    assert.deepEqual(decisionBody("approveEdited", "", { channels: ["email"] }, { goes: { kind: "other", at: "2026-12-28T15:00:00Z" } }), {
      channels: ["email"],
      scheduled_at: "2026-12-28T15:00:00Z",
    });
  });

  it("gives a time to approvals only", () => {
    assert.deepEqual(decisionBody("return", "", { channels: ["email"] }, { goes: { kind: "now" } }), { channels: ["email"] });
    assert.deepEqual(decisionBody("reject", "Tarih yanlış.", null, { goes: { kind: "now" } }), { reason: "Tarih yanlış." });
  });

  it("returned, is answered before its time when that comes before the seven days", () => {
    const now = new Date("2026-12-25T09:00:00Z");
    const at = (scheduled_at: string) => ({ scheduled_at, state: "proposed" }) as const;
    assert.match(returnExplains(null, now), /Karar için 7 günü olur\.$/);
    assert.match(returnExplains(at("2027-01-05T15:00:00Z"), now), /7 günü olur/);
    const before = returnExplains(at("2026-12-28T15:00:00Z"), now);
    assert.match(before, /gidiş saatine kadar süresi olur: .*18:00/);
    assert.doesNotMatch(before, /7 gün/);
    assert.match(returnExplains(at("2026-12-25T08:00:00Z"), now), /geçtiği için isteyen düzenlemeni kabul edemez/);
  });

  it("does not say it is sent before its time", () => {
    for (const decision of ["approve", "approveEdited", "accept"] as const) {
      const later = decisionWords(decision, { later: true });
      assert.doesNotMatch(`${later.title} ${later.pending} ${later.done}`, /gönder/i, decision);
      assert.deepEqual(decisionWords(decision, { later: false }), DECISIONS[decision]);
    }
    const waits = { scheduled_at: "2026-12-28T15:00:00Z", state: "scheduled", fired_at: null, attempts: 0, error: null, next_attempt_at: null } as const;
    assert.match(decisionDone("approve", { schedule: waits }), /^Onaylandı\. Gidiş: .*18:00/);
    assert.equal(decisionDone("approve", { schedule: null }), DECISIONS.approve.done);
    assert.equal(decisionDone("approve", {}), DECISIONS.approve.done);
  });
});
