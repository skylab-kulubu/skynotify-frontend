import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Delivery } from "@/components/common/send-columns";
import type { Send } from "@/lib/sends";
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
  it("is a pill in its tone, with no dot inside", () => {
    for (const [status, label, tone] of [["sent", "Ulaştı", "success"], ["processing", "Gönderiliyor", "warning"], ["failed", "Ulaşmadı", "destructive"], ["skipped", "Gönderilmedi", "muted-foreground"]] as const) {
      const html = renderToStaticMarkup(createElement(RecipientStatusBadge, { status }));
      assert.match(html, new RegExp(`^<span [^>]*\\brounded-full\\b[^>]*>${label}</span>$`));
      assert.match(html, new RegExp(`\\btext-${tone}\\b`));
      assert.doesNotMatch(html, /status-dot/);
    }
  });
});
