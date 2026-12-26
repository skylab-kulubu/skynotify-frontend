/** Many people put on a list at once: whom it leaves out, and what becomes of each. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json, scriptedClient } from "./api/testing";
import { addPeople, addedText, addressesOf, fetchListAddresses, newPeople, onceEach } from "./mailing-list-people";
import type { PersonRow } from "./send-form/audience";

const LIST = "11111111-1111-4111-8111-111111111111";
const row = (name: string, email: string): PersonRow => ({ name, email });
const recipient = (full_name: string, email: string) => ({ id: email, full_name, email, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z" });
const page = (items: unknown[], total: number) => json(200, items, { "X-Total-Count": String(total) });

describe("who is on a list already", () => {
  it("is read whole, however long the list", async () => {
    const { api, calls } = scriptedClient(page([recipient("Ali", "ali@ornek.com")], 1200), page([recipient("Ali", "ali@ornek.com"), recipient("Ece", "Ece@ornek.com")], 1200));
    assert.deepEqual([...(await fetchListAddresses(api, LIST))], ["ali@ornek.com", "ece@ornek.com"]);
    assert.deepEqual(calls.map((call) => new URL(call.url).search), ["?_start=0&_end=1000", "?_start=0&_end=1200"]);
  });

  it("is left out, whatever its case and name; the rest is kept as typed", () => {
    const onList = addressesOf([recipient("Ali Can", "ali@ornek.com")]);
    assert.deepEqual(newPeople([row("", " ALI@ornek.com "), row("Ece", "ece@ornek.com"), row("", "ali@"), row("", "ali@ornek.com")], onList), {
      rows: [row("Ece", "ece@ornek.com"), row("", "ali@")],
      skipped: 1,
    });
  });
});

describe("the same person pasted twice", () => {
  it("is one row, but another name for the address is left to decide", () => {
    assert.deepEqual(onceEach([row("Can Er", "can@ornek.com"), row("Can Er ", "CAN@ornek.com"), row("C. Er", "can@ornek.com"), row("", "ali@"), row("", "ali@")]), [
      row("Can Er", "can@ornek.com"),
      row("C. Er", "can@ornek.com"),
      row("", "ali@"),
    ]);
  });
});

describe("adding people to a list", () => {
  it("adds each in turn and keeps the refused with why, going on", async () => {
    const { api, calls } = scriptedClient(json(201, recipient("Ali", "ali@ornek.com")), json(400, { code: "validation.error", params: { email: "email" } }), json(201, recipient("Can", "can@ornek.com")));
    const done: number[] = [];
    const outcome = await addPeople(api, LIST, [row("Ali", "ali@ornek.com"), row("Ece", "ece@ornek"), row("Can", "can@ornek.com")], (count) => done.push(count));
    assert.equal(outcome.added.length, 2);
    assert.deepEqual(outcome.refused.map(({ person }) => person), [row("Ece", "ece@ornek")]);
    assert.notEqual(outcome.refused[0].reason, "");
    assert.equal(outcome.stopped, null);
    assert.deepEqual(outcome.left, []);
    assert.deepEqual(done, [1, 2, 3]);
    assert.deepEqual(JSON.parse(calls[0].body ?? ""), { full_name: "Ali", email: "ali@ornek.com" });
  });

  it("stops where the reason is not the person's, and says who is left", async () => {
    const { api, calls } = scriptedClient(json(201, recipient("Ali", "ali@ornek.com")), json(503, {}));
    const outcome = await addPeople(api, LIST, [row("Ali", "ali@ornek.com"), row("Ece", "ece@ornek.com"), row("Can", "can@ornek.com")]);
    assert.equal(calls.length, 2);
    assert.deepEqual(outcome.left, [row("Ece", "ece@ornek.com"), row("Can", "can@ornek.com")]);
    assert.notEqual(outcome.stopped, null);
  });
});

describe("what adding them came to", () => {
  it("counts the added and the ones the list had", () => {
    assert.equal(addedText(12, 0), "12 kişi listeye eklendi.");
    assert.equal(addedText(1200, 3), "1.200 kişi listeye eklendi, 3 kişi zaten listedeydi.");
    assert.equal(addedText(0, 1), "Kimse eklenmedi, 1 kişi zaten listedeydi.");
  });
});
