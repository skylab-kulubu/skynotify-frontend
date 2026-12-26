import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Delivery } from "@/components/common/send-columns";
import type { ApprovalState } from "@/lib/mail-approvals/approvals";
import type { RecipientShown, Send } from "@/lib/sends";
import { ApprovalStateBadge } from "@/components/mail-approvals/ApprovalParts";
import { SendControlBadge } from "./SendControls";
import { RecipientStatusBadge, SendStatusBadge } from "./StatusBadge";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const counts = { pending: 0, processing: 0, sent: 0, failed: 2 };

describe("a send's status in the lists", () => {
  const badge = (send: Pick<Send, "status"> & Partial<Pick<Send, "recipient_counts">>) => text(renderToStaticMarkup(createElement(SendStatusBadge, { send })));

  it("is no trouble when every recipient was skipped, and still is when one was tried", () => {
    assert.equal(badge({ status: "failed", recipient_counts: { ...counts, suppressed: 1, inactive: 1 } }), "Gönderilmedi");
    assert.equal(badge({ status: "failed", recipient_counts: { ...counts, suppressed: 1 } }), "Sorunlu");
    assert.equal(badge({ status: "failed" }), "Sorunlu");
    assert.equal(badge({ status: "sent", recipient_counts: { ...counts, sent: 3, suppressed: 2 } }), "Gönderildi");
  });

  it("counts the skipped apart from who was not reached", () => {
    const send = { status: "failed", recipient_counts: { pending: 0, processing: 0, sent: 6, failed: 4, suppressed: 2 } } as const;
    assert.equal(text(renderToStaticMarkup(createElement(Delivery, { send }))), "6 / 10 2 ulaşmadı 2 gönderilmedi");
  });
});

describe("a status", () => {
  const recipient = (status: RecipientShown) => renderToStaticMarkup(createElement(RecipientStatusBadge, { status }));
  const approval = (state: ApprovalState) => renderToStaticMarkup(createElement(ApprovalStateBadge, { state, schedule: null }));
  const control = (send: object) => renderToStaticMarkup(createElement(SendControlBadge, { send: { status: "sending", ...send } as Send }));
  const red = (html: string) => html.includes("text-destructive");

  it("is one plain word: no pill, no dot, no green", () => {
    for (const html of [...(["sent", "processing", "pending", "failed", "skipped"] as const).map(recipient), ...(["pending", "approved", "rejected"] as const).map(approval)]) {
      assert.match(html, /^<span class="[^"]*">[^<]+<\/span>$/);
      assert.doesNotMatch(html, /rounded|border|bg-|success|data-slot/);
    }
  });

  it("is red only where something went wrong, and says so in words", () => {
    assert.deepEqual((["sent", "processing", "pending", "skipped", "failed"] as const).filter((status) => red(recipient(status))), ["failed"]);
    assert.equal(text(recipient("failed")), "Ulaşmadı");
    assert.deepEqual((["pending", "returned", "approved", "declined", "expired", "withdrawn", "rejected"] as const).filter((state) => red(approval(state))), ["rejected"]);
    assert.equal(text(approval("rejected")), "Reddedildi");
  });

  it("stands apart from a second one with a dot a screen reader skips", () => {
    const paused = { paused_at: "2026-12-22T09:00:00Z" };
    assert.match(control(paused), /aria-hidden="true">·<\/span><span class="[^"]*">Duraklatıldı<\/span>$/);
    assert.equal(red(control(paused)), false);
    assert.equal(red(control({ ...paused, paused_reason: "failure_rate" })), true);
    assert.equal(control({}), "");
  });
});
