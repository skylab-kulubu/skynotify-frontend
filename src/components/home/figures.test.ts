import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SendSummary } from "@/lib/sends";
import { failedListHref, homeFigures, moreLabel, summaryStart, windowStart } from "./figures";

/** 30 days ending on the last one: the oldest first, as the summary sends them. */
function summary(days: number[], queue = { pending: 0, processing: 0 }): SendSummary {
  const sent = Array.from({ length: 30 }, (_, i) => days[i - (30 - days.length)] ?? 0);
  return {
    time_zone: "Europe/Istanbul",
    queue_counts: { ...queue, sent: 0, failed: 0 },
    send_counts: { failed: 9, sending: 0, sent: 0 },
    daily_sent: sent.map((n, i) => ({ date: `2026-11-${String(i + 1).padStart(2, "0")}`, sent: n })),
    recent_sends: [],
  };
}

const NOW = new Date("2026-12-06T10:00:00Z");

describe("Özet's figures", () => {
  it("compare today with yesterday and the last seven days with the seven before", () => {
    // 14 days: the first seven sum to 7, the last seven to 70; yesterday 10, today 12.
    const figures = homeFigures(summary([1, 1, 1, 1, 1, 1, 1, 10, 10, 10, 10, 10, 8, 12]), 0);
    const byKey = Object.fromEntries(figures.map((figure) => [figure.key, figure]));
    assert.deepEqual(
      figures.map((figure) => figure.label),
      ["Bugün gönderilen", "Son 7 gün", "Sırada", "Sorunlu gönderim"],
    );
    assert.equal(byKey.today.value, "12");
    assert.equal(byKey.today.note, "dün 8 posta");
    assert.equal(byKey.today.change, 50);
    assert.equal(byKey.week.value, "70");
    assert.equal(byKey.week.note, "önceki 7 gün 7 posta");
    assert.equal(byKey.week.change, 900);
    assert.equal(byKey.week.trend?.length, 30);
  });

  it("say no change when there was nothing before, and zero on a new install", () => {
    const byKey = Object.fromEntries(homeFigures(summary([]), 0).map((figure) => [figure.key, figure]));
    assert.equal(byKey.today.value, "0");
    assert.equal(byKey.today.change, null);
    assert.equal(byKey.week.change, null);
    assert.equal(byKey.waiting.value, "0");
    assert.equal(byKey.waiting.tone, undefined);
    assert.equal(byKey.failed.value, "0");
    assert.equal(byKey.failed.href, undefined);
  });

  it("count the queue's waiting mail, pending and being sent alike", () => {
    const waiting = homeFigures(summary([], { pending: 3, processing: 2 }), 0).find((figure) => figure.key === "waiting");
    assert.equal(waiting?.value, "5");
    assert.equal(waiting?.note, "posta");
    assert.equal(waiting?.tone, "busy");
  });

  it("count the failed sends of the summary's 30 days, not its every day, and link to them from its first day", () => {
    const failed = homeFigures(summary([]), 2).find((figure) => figure.key === "failed");
    assert.equal(failed?.value, "2");
    assert.equal(failed?.note, "son 30 gün");
    assert.equal(failed?.tone, "bad");
    assert.equal(failed?.href, "/mail-tasks?status=failed&from=2026-11-01");
  });

  it("show no number for the failed sends while unknown or unread", () => {
    const loading = homeFigures(summary([]), null).find((figure) => figure.key === "failed");
    assert.equal(loading?.value, "—");
    assert.equal(loading?.href, undefined);
    const failed = homeFigures(summary([]), "error").find((figure) => figure.key === "failed");
    assert.equal(failed?.value, "—");
    assert.equal(failed?.note, "okunamadı");
  });
});

describe("the window's first day", () => {
  it("is the club's calendar day, days - 1 before today", () => {
    assert.equal(windowStart(30, NOW), "2026-11-07");
    assert.equal(windowStart(1, NOW), "2026-12-06");
  });

  it("is already tomorrow's day in Istanbul late in the UTC evening", () => {
    // 22:30 UTC is 01:30 the next day in Istanbul.
    assert.equal(windowStart(1, new Date("2026-12-06T22:30:00Z")), "2026-12-07");
    assert.equal(windowStart(30, new Date("2026-03-01T22:30:00Z")), "2026-02-01");
  });

  it("is the summary's first day, the browser's clock only for a summary without days", () => {
    assert.equal(summaryStart(summary([])), "2026-11-01");
    assert.equal(summaryStart({ daily_sent: [] }, NOW), "2026-11-07");
    assert.equal(failedListHref("2026-11-01"), "/mail-tasks?status=failed&from=2026-11-01");
  });
});

describe("the attention list's row for more", () => {
  it("names how many there are", () => {
    assert.equal(moreLabel(5, "pending"), "5 onay isteğinin tümü");
    assert.equal(moreLabel(4, "returned"), "Geri gönderilen 4 isteğin tümü");
    assert.equal(moreLabel(1200, "failed"), "1.200 sorunlu gönderimin tümü");
    assert.equal(moreLabel(7, "sending"), "Süren 7 gönderimin tümü");
  });
});
