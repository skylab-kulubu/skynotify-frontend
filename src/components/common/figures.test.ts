import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changeOf } from "./figures";

describe("a figure's change", () => {
  it("is the change against the previous period in whole percent", () => {
    assert.equal(changeOf(12, 10), 20);
    assert.equal(changeOf(5, 10), -50);
    assert.equal(changeOf(10, 10), 0);
    assert.equal(changeOf(1, 3), -67);
    assert.equal(changeOf(0, 4), -100);
  });

  it("is not said when there was nothing before", () => {
    assert.equal(changeOf(7, 0), null);
    assert.equal(changeOf(0, 0), null);
  });

  it("is not said for a number that is not one", () => {
    assert.equal(changeOf(Number.NaN, 3), null);
    assert.equal(changeOf(3, Number.NaN), null);
  });
});
