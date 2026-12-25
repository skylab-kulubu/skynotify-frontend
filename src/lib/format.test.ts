/**
 * The club works in Istanbul: every time the template and send screens show
 * is Istanbul's, whatever zone the browser is in, so one version or one send
 * reads the same on every screen and for every operator.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CLUB_TIME_ZONE, formatClubHour, formatClubTime } from "./format";

describe("a time the club reads", () => {
  // 21:10 UTC is ten past midnight the next day in Istanbul (UTC+3).
  it("is Istanbul's", () => {
    assert.equal(CLUB_TIME_ZONE, "Europe/Istanbul");
    assert.equal(formatClubTime("2026-09-22T21:10:00Z"), "23 Eyl 2026 00:10");
  });

  it("is another zone's only when one is asked for, and the club's for a zone the browser does not know", () => {
    assert.equal(formatClubTime("2026-09-22T21:10:00Z", "UTC"), "22 Eyl 2026 21:10");
    assert.equal(formatClubTime("2026-09-22T21:10:00Z", "Mars/Olympus"), "23 Eyl 2026 00:10");
  });

  it("is a dash when there is no valid time", () => {
    assert.equal(formatClubTime(null), "—");
    assert.equal(formatClubTime(""), "—");
    assert.equal(formatClubTime("yok"), "—");
  });
});

describe("formatClubHour", () => {
  it("is the club's clock today, with the day for any other", () => {
    const now = new Date("2026-12-23T11:40:00Z");
    assert.equal(formatClubHour("2026-12-23T11:32:00Z", now), "14:32");
    // Past midnight in Istanbul, not yet in UTC.
    assert.equal(formatClubHour("2026-12-22T21:10:00Z", now), "00:10");
    assert.equal(formatClubHour("2026-12-22T11:32:00Z", now), "22 Ara 2026 14:32");
    assert.equal(formatClubHour("yok", now), "—");
  });
});
