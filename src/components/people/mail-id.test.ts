import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mailIdOf } from "./mail-id";

const ROW = "b1c2d3e4-0000-4000-8000-000000000075";

describe("mailIdOf", () => {
  it("takes the row id out of a Message-ID, with its brackets or its header label, or as it is", () => {
    assert.deepEqual(mailIdOf(`<${ROW}@notify.yildizskylab.com>`), { rowId: ROW, alsoAddress: false });
    assert.deepEqual(mailIdOf(`Message-ID: <${ROW}@notify.yildizskylab.com>`), { rowId: ROW, alsoAddress: false });
    assert.deepEqual(mailIdOf(ROW.toUpperCase()), { rowId: ROW, alsoAddress: false });
    assert.deepEqual(mailIdOf(`<${ROW}>`), { rowId: ROW, alsoAddress: false });
    // Unbracketed it could be an address too: a whole UUID before the @ only, and the address is searched if no mail has the id.
    assert.deepEqual(mailIdOf(` ${ROW}@notify.yildizskylab.com `), { rowId: ROW, alsoAddress: true });
  });

  it("leaves an address an address", () => {
    for (const address of ["ayse@ornek.com", "ali.can-2024@example.test", "deadbeef@ornek.com", "0532-123-4567-890@ornek.com", "deadbeef-12345678@ornek.com", "c0ffee-cafe-2024-ab@ornek.com"]) {
      assert.equal(mailIdOf(address), null, address);
    }
    assert.equal(mailIdOf(""), null);
    assert.equal(mailIdOf("a b@c.d"), null);
  });
});
