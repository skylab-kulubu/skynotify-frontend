/** Where a send goes, as the screens say it; a backend that does not say goes by mail, and nothing is said of it. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { channelsText, goesByMail, goesToInbox, inboxSkippedTotal, inboxSkips } from "./send-channels";

describe("a send's channels", () => {
  it("are said in words, e-mail first", () => {
    assert.equal(channelsText(["inbox", "email"]), "E-posta ve uygulama içi kutu");
    assert.equal(channelsText(["inbox"]), "Uygulama içi kutu");
    assert.equal(channelsText(["email"]), "E-posta");
  });

  it("are not said, and are mail, when the backend does not say", () => {
    for (const channels of [undefined, null]) {
      assert.equal(channelsText(channels), null);
      assert.equal(goesByMail({ channels }), true);
      assert.equal(goesToInbox({ channels }), false);
    }
    assert.equal(goesByMail({ channels: ["inbox"] }), false);
  });
});

describe("who got no inbox item", () => {
  it("is counted by why, in one order, leaving out what no one met", () => {
    const counts = { skipped: { already_received: 2, no_consent: 4, no_account: 1, preference: 0 } };
    assert.deepEqual(inboxSkips(counts), ["1 kişi: hesabı yok", "4 kişi: duyuru izni yok", "2 kişi: daha önce almış"]);
    assert.equal(inboxSkippedTotal(counts), 7);
    assert.deepEqual(inboxSkips({ skipped: {} }), []);
  });

  it("is counted without the reasons when they are withheld", () => {
    const counts = { skipped: { no_account: null, preference: null, disabled: null, already_received: null, reason_withheld: 2 } };
    assert.deepEqual(inboxSkips(counts), []);
    assert.equal(inboxSkippedTotal(counts), 2);
  });
});
