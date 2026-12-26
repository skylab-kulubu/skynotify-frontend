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
  const badge = (send: Pick<Send, "status"> & Partial<Pick<Send, "recipient_counts" | "paused_at" | "paused_reason" | "cancelled_at">>) => text(renderToStaticMarkup(createElement(SendStatusBadge, { send })));

  it("is no trouble when every recipient was skipped, and still is when one was tried", () => {
    assert.equal(badge({ status: "failed", recipient_counts: { ...counts, suppressed: 1, inactive: 1 } }), "Gönderilmedi");
    assert.equal(badge({ status: "failed", recipient_counts: { ...counts, suppressed: 1 } }), "Sorunlu");
    assert.equal(badge({ status: "failed" }), "Sorunlu");
    assert.equal(badge({ status: "sent", recipient_counts: { ...counts, sent: 3, suppressed: 2 } }), "Gönderildi");
  });

  it("is paused while its recipients wait to be resumed, also one that has failures", () => {
    const paused = { paused_at: "2026-12-26T10:00:00Z", recipient_counts: { pending: 4, processing: 0, sent: 1, failed: 0 } };
    assert.equal(badge({ status: "sending", ...paused }), "Duraklatıldı");
    assert.equal(badge({ status: "failed", ...paused, recipient_counts: { ...paused.recipient_counts, failed: 2 }, paused_reason: "failure_rate" }), "Otomatik duraklatıldı");
    // Nobody waits: resuming it sends nothing, and it reads as what came of it.
    assert.equal(badge({ status: "sent", ...paused, recipient_counts: { pending: 0, processing: 0, sent: 5, failed: 0 } }), "Gönderildi");
    assert.equal(badge({ status: "sending", ...paused, cancelled_at: "2026-12-26T10:05:00Z" }), "İptal edildi");
    assert.equal(badge({ status: "sending", ...paused, paused_at: null }), "Gönderiliyor");
  });

  it("is cancelled for one cancelled on the way, whoever it reached before", () => {
    const cancelled = { cancelled_at: "2026-12-26T10:05:00Z", recipient_counts: { pending: 0, processing: 0, sent: 4, failed: 8, cancelled: 8 } };
    for (const status of ["sent", "failed", "sending"] as const) assert.equal(badge({ status, ...cancelled }), "İptal edildi");
    assert.equal(badge({ status: "sent", ...cancelled, cancelled_at: undefined }), "Gönderildi");
  });

  it("is in red when the send paused itself", () => {
    const html = (reason: Send["paused_reason"]) =>
      renderToStaticMarkup(createElement(SendStatusBadge, { send: { status: "failed", paused_at: "2026-12-26T10:00:00Z", paused_reason: reason, recipient_counts: { ...counts, pending: 1 } } }));
    assert.match(html("failure_rate"), /\btext-destructive\b/);
    assert.match(html("operator"), /\btext-warning\b/);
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
