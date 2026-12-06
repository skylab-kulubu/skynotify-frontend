import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultLinks, isSandbox } from "./environment";

describe("isSandbox", () => {
  it("reads the sandbox from the SkyNotify API address", () => {
    assert.equal(isSandbox("https://sandbox-api.yildizskylab.com/api/skynotify/v1"), true);
    assert.equal(isSandbox("http://localhost:3000/sandbox-api/api/skynotify/v1"), true);
  });

  it("never marks production or an address it cannot read", () => {
    assert.equal(isSandbox("https://api.yildizskylab.com/api/skynotify/v1"), false);
    assert.equal(isSandbox("http://localhost:3013/e2e-api/v1"), false);
    assert.equal(isSandbox(""), false);
    assert.equal(isSandbox("not a url"), false);
  });
});

describe("defaultLinks", () => {
  it("leads a sandbox console to the sandbox consoles and to no account center", () => {
    // The sandbox has no account center (sandbox-my. does not resolve); the menu leaves it out
    assert.deepEqual(defaultLinks("https://sandbox-api.yildizskylab.com/api/skynotify/v1"), {
      admin: "https://sandbox-admin.yildizskylab.com",
      forms: "https://sandbox-forms.yildizskylab.com/admin",
      account: null,
    });
    assert.equal(defaultLinks("http://localhost:3000/sandbox-api/api/skynotify/v1").account, null);
  });

  it("leads production to production", () => {
    assert.equal(defaultLinks("https://api.yildizskylab.com/api/skynotify/v1").account, "https://my.yildizskylab.com");
    assert.equal(defaultLinks("not a url").admin, "https://admin.yildizskylab.com");
  });
});
