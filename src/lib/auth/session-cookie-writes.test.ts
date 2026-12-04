import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDocumentRequest, joinedSession, keptSetCookies, type SessionFingerprint } from "./session-cookie-writes";

const NAME = "authjs.session-token";
const sessions: Record<string, SessionFingerprint> = {
  eskiAyse: { accessToken: "a1", refreshToken: "r1" },
  yeniAyse: { accessToken: "a1", refreshToken: "r1" },
  yenilenmis: { accessToken: "a2", refreshToken: "r2" },
  reddedilmis: { accessToken: "a1", refreshToken: "r1", error: "RefreshTokenError" },
};
const read = async (value: string) => sessions[value] ?? null;
const csrf = "authjs.csrf-token=x; Path=/; HttpOnly";
const NOW = Date.parse("2026-12-04T10:00:00Z");

describe("which responses write the session cookie", () => {
  it("counts only a page the person opens as a page", () => {
    assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document" })), true);
    // No Fetch Metadata: the safe side, a background request.
    assert.equal(isDocumentRequest(new Headers()), false);
    assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "empty", "next-router-prefetch": "1" })), false);
    // A document the browser fetches ahead (speculation rules, <link rel=prefetch>) is a background one.
    assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document", "sec-purpose": "prefetch;prerender" })), false);
    assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document", purpose: "prefetch" })), false);
  });

  it("drops a background write that only slides the expiry, keeping the other cookies", async () => {
    const lines = [csrf, `${NAME}=yeniAyse; Path=/; HttpOnly; SameSite=Lax`];
    assert.deepEqual(await keptSetCookies(lines, NAME, [{ name: NAME, value: "eskiAyse" }], read, NOW), [csrf]);
  });

  it("joins a split session on both sides, whatever the number of parts", async () => {
    // The request holds the session in two parts; the answer writes it in three and nothing else changed.
    const request = [
      { name: `${NAME}.1`, value: "Ayse" },
      { name: `${NAME}.0`, value: "eski" },
      { name: "authjs.csrf-token", value: "x" },
    ];
    const lines = [csrf, `${NAME}.0=ye; Path=/`, `${NAME}.1=ni; Path=/`, `${NAME}.2=Ayse; Path=/`];
    assert.deepEqual(await keptSetCookies(lines, NAME, request, read, NOW), [csrf]);
    // Split before, whole after, the part no longer needed removed: all of it dropped.
    const shrunk = [`${NAME}=yeniAyse; Path=/`, `${NAME}.0=; Path=/; Max-Age=0`, `${NAME}.1=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`];
    assert.deepEqual(await keptSetCookies(shrunk, NAME, request, read, NOW), []);
    // Split and refreshed: every line stays.
    const refreshed = [`${NAME}.0=yeni; Path=/`, `${NAME}.1=lenmis; Path=/`];
    assert.deepEqual(await keptSetCookies(refreshed, NAME, request, read, NOW), refreshed);
    assert.equal(joinedSession([{ name: `${NAME}.1`, value: "b" }], NAME), null, "a part missing");
    assert.equal(joinedSession([{ name: `${NAME}.x`, value: "b" }], NAME), null);
  });

  it("keeps a write whose session changed: a refreshed or a refused token", async () => {
    for (const value of ["yenilenmis", "reddedilmis"]) {
      const lines = [`${NAME}=${value}; Path=/`];
      assert.deepEqual(await keptSetCookies(lines, NAME, [{ name: NAME, value: "eskiAyse" }], read, NOW), lines, value);
    }
  });

  it("keeps a removed or unreadable session, and anything when the request had none", async () => {
    const cleared = [`${NAME}.0=; Path=/; Max-Age=0`, `${NAME}.1=; Path=/; Max-Age=0`];
    assert.deepEqual(await keptSetCookies(cleared, NAME, [{ name: `${NAME}.0`, value: "eskiAyse" }], read, NOW), cleared);
    const unreadable = [`${NAME}=bozuk; Path=/`];
    assert.deepEqual(await keptSetCookies(unreadable, NAME, [{ name: NAME, value: "eskiAyse" }], read, NOW), unreadable);
    const fresh = [`${NAME}=yeniAyse; Path=/`];
    assert.deepEqual(await keptSetCookies(fresh, NAME, [], read, NOW), fresh);
  });
});
