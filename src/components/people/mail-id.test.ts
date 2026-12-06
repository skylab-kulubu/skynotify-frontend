import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mailIdOf } from "./mail-id";

const ROW = "b1c2d3e4-0000-4000-8000-000000000075";

describe("mailIdOf", () => {
  it("takes the row id out of a Message-ID, with or without its brackets, or as it is", () => {
    assert.equal(mailIdOf(`<${ROW}@notify.yildizskylab.com>`), ROW);
    assert.equal(mailIdOf(` ${ROW}@notify.yildizskylab.com `), ROW);
    assert.equal(mailIdOf(ROW.toUpperCase()), ROW);
    assert.equal(mailIdOf(`<${ROW}>`), ROW);
  });

  it("leaves an address an address", () => {
    assert.equal(mailIdOf("ayse@ornek.com"), null);
    assert.equal(mailIdOf("ali.can-2024@example.test"), null);
    assert.equal(mailIdOf("deadbeef@ornek.com"), null);
    assert.equal(mailIdOf(""), null);
    assert.equal(mailIdOf("a b@c.d"), null);
  });
});
