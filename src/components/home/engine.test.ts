import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SendEngineState, SendSummary } from "@/lib/sends";
import { engineView, waitedText } from "./engine";

const NOW = new Date("2026-12-22T09:00:00Z");

const LANE = { pending: 0, processing: 0, oldest_pending_seconds: null };

const IDLE: SendEngineState = {
  lanes: { bulk: LANE, system: LANE },
  budget: { minute: { used: 0, limit: 25, bulk_used: 0, bulk_limit: 17 }, day: { used: 0, limit: 9000, bulk_used: 0, bulk_limit: 6300 } },
  paused_sends: { operator: 0, failure_rate: 0 },
  uncertain_recipients: 0,
  retryable_recipients: 0,
  schedules: { waiting: 0, next_7_days: 0, next_at: null },
  last_24_hours: { throttles: 0, schedule_failures: 0 },
};

const view = (engine: Partial<SendEngineState> = {}, rest: Partial<SendSummary> = {}) => engineView({ engine: { ...IDLE, ...engine }, ...rest }, NOW)!;
const figure = (engine: Partial<SendEngineState>, rest: Partial<SendSummary> = {}) => {
  const { figures } = view(engine, rest);
  assert.equal(figures.length, 1);
  return figures[0];
};

describe("the sender engine on Özet", () => {
  it("is not shown for a backend that does not tell its state", () => {
    assert.equal(engineView({}, NOW), null);
    assert.equal(engineView({ engine: {} }, NOW), null);
    assert.equal(engineView({ engine: { schedules: { waiting: 2, next_7_days: 2, next_at: "2026-12-24T07:00:00Z" } } }, NOW), null);
    assert.equal(engineView({ engine: { lanes: IDLE.lanes } }, NOW), null);
  });

  it("is idle when nothing waits, nothing went out and there is nothing to say", () => {
    assert.deepEqual(view(), { ...view(), idle: true, lanes: [], budgetNote: null, figures: [] });
    assert.equal(view({ lanes: { bulk: LANE, system: { ...LANE, processing: 1 } } }).idle, false);
    assert.equal(view({ budget: { ...IDLE.budget!, day: { ...IDLE.budget!.day, used: 1 } } }).idle, false);
    assert.equal(view({ uncertain_recipients: 1 }).idle, false);
    // A backend before one of the counts: absent reads as zero.
    assert.equal(engineView({ engine: { lanes: IDLE.lanes, budget: IDLE.budget } }, NOW)?.idle, true);
  });

  it("draws the lanes against the longer one and says how long the oldest has waited", () => {
    const { lanes, idle } = view({ lanes: { bulk: { pending: 180, processing: 20, oldest_pending_seconds: 245 }, system: { pending: 9, processing: 1, oldest_pending_seconds: 59 } } });
    assert.equal(idle, false);
    assert.deepEqual(lanes, [
      { key: "bulk", label: "Toplu", share: 100, detail: "200 posta · en eskisi 4 dakikadır" },
      { key: "system", label: "Öncelikli", share: 5, detail: "10 posta" },
    ]);
  });

  it("says the wait in minutes, hours and days, and nothing under a minute", () => {
    assert.equal(waitedText(null), null);
    assert.equal(waitedText(59), null);
    assert.equal(waitedText(60), "1 dakikadır");
    assert.equal(waitedText(3599), "59 dakikadır");
    assert.equal(waitedText(3600), "1 saattir");
    assert.equal(waitedText(86_399), "23 saattir");
    assert.equal(waitedText(3 * 86_400), "3 gündür");
  });

  it("draws the budget against its limits, never past the end, and leaves out a window without one", () => {
    assert.deepEqual(view({ budget: { minute: { used: 30, limit: 25, bulk_used: 10, bulk_limit: 17 }, day: { used: 4500, limit: 9000, bulk_used: 0, bulk_limit: 6300 } } }).budget, [
      { key: "minute", label: "Son dakika", share: 100, detail: "30 / 25 · toplu 10 / 17" },
      { key: "day", label: "Son 24 saat", share: 50, detail: "4.500 / 9.000" },
    ]);
    const unlimited = { used: 40, limit: 0, bulk_used: 40, bulk_limit: 0 };
    const none = view({ lanes: { bulk: { ...LANE, pending: 5 }, system: LANE }, budget: { minute: unlimited, day: unlimited } });
    assert.deepEqual(none.budget, []);
    assert.equal(none.budgetNote, null);
  });

  it("says why bulk mail waits only while some does, the day's share before the minute's", () => {
    const minute = { used: 17, limit: 25, bulk_used: 17, bulk_limit: 17 };
    const day = { used: 6300, limit: 9000, bulk_used: 6300, bulk_limit: 6300 };
    const lanes = { bulk: { pending: 5, processing: 0, oldest_pending_seconds: 30 }, system: LANE };
    assert.equal(view({ lanes, budget: { minute, day: IDLE.budget!.day } }).budgetNote, "Toplu gönderimin dakikalık payı doldu; bekleyenler yer açıldıkça gider.");
    assert.equal(view({ lanes, budget: { minute, day } }).budgetNote, "Toplu gönderimin günlük payı doldu; bekleyenler yer açıldıkça gider.");
    assert.equal(view({ lanes }).budgetNote, null);
    assert.equal(view({ lanes: { bulk: LANE, system: { ...LANE, pending: 5 } }, budget: { minute, day } }).budgetNote, null);
    // Only a paused send's mail waits: none of it is due, and room in the budget sends none of it.
    assert.equal(view({ lanes: { bulk: { ...LANE, pending: 200 }, system: LANE }, budget: { minute, day } }).budgetNote, null);
  });

  it("says a throttled account, and in the club's time until when it holds", () => {
    const last_24_hours = { throttles: 2, schedule_failures: 0 };
    assert.deepEqual(figure({ last_24_hours }), { key: "throttles", label: "Yavaşlatma · 24 saat", value: "2", note: "posta sunucusundan", tone: "busy" });
    assert.equal(figure({ last_24_hours }, { bulk_held_until: "2026-12-22T09:20:00Z" }).note, "bekleme sonu 12:20");
    // The hold passed while the page was on its way.
    assert.equal(figure({ last_24_hours }, { bulk_held_until: "2026-12-22T08:59:00Z" }).note, "posta sunucusundan");
    assert.equal(figure({}, { bulk_held_until: "2026-12-22T09:20:00Z" }).value, "0");
  });

  it("marks the sends that paused themselves and leads to them; one paused by hand is only counted", () => {
    const itself = figure({ paused_sends: { operator: 1, failure_rate: 2 } });
    assert.equal(itself.value, "3");
    assert.equal(itself.note, "hata oranından 2");
    assert.equal(itself.tone, "bad");
    assert.equal(itself.href, "/mail-tasks?status=failed");
    const byHand = figure({ paused_sends: { operator: 1, failure_rate: 0 } });
    assert.equal(byHand.note, "elle");
    assert.equal(byHand.tone, undefined);
    assert.equal(byHand.href, undefined);
  });

  it("colours mail that may have gone out, not the failures one may retry", () => {
    assert.equal(figure({ uncertain_recipients: 1 }).tone, "busy");
    assert.equal(figure({ retryable_recipients: 12 }).tone, undefined);
    assert.equal(figure({ retryable_recipients: 12 }).value, "12");
  });

  it("counts the scheduled sends of the next seven days, names the first in the club's time, and marks one that did not start", () => {
    const waiting = figure({ schedules: { waiting: 3, next_7_days: 2, next_at: "2026-12-24T07:00:00Z" } });
    assert.equal(waiting.value, "2");
    assert.equal(waiting.note, "ilki 24 Ara 10:00");
    assert.equal(waiting.tone, undefined);
    assert.equal(waiting.href, "/mail-tasks?status=scheduled");
    // One further away leaves the engine as idle as it is.
    assert.equal(view({ schedules: { waiting: 1, next_7_days: 0, next_at: "2027-01-12T07:00:00Z" } }).idle, true);
    const notStarted = figure({ last_24_hours: { throttles: 0, schedule_failures: 1 } });
    assert.equal(notStarted.label, "Başlatılamayan");
    assert.equal(notStarted.tone, "bad");
    assert.equal(notStarted.href, "/mail-tasks?status=fire_failed");
  });

  it("warns when the first schedule's time passed more than a minute ago: nothing is starting it", () => {
    const at = (next_at: string) => figure({ schedules: { waiting: 1, next_7_days: 1, next_at } });
    assert.equal(at("2026-12-22T08:58:59Z").note, "zamanı geçti");
    assert.equal(at("2026-12-22T08:58:59Z").tone, "busy");
    // Its own minute: the start is on its way.
    assert.equal(at("2026-12-22T08:59:00Z").note, "ilki 22 Ara 11:59");
    assert.equal(at("2026-12-22T08:59:00Z").tone, undefined);
  });
});
