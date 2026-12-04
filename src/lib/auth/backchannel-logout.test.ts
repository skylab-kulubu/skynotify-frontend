/**
 * Back-channel logout (backchannel-logout.ts): which logout tokens are taken,
 * what the endpoint answers, and which session cookies stop working.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { generateKeyPair, SignJWT, type CryptoKey, type JWTPayload } from "jose";
import {
  BACKCHANNEL_LOGOUT_EVENT,
  createEndedSessions,
  handleBackchannelLogout,
  REMEMBER_MS,
  verifyLogoutToken,
  type VerifiedLogout,
} from "./backchannel-logout";

const ISSUER = "https://e.yildizskylab.com/realms/e-skylab";
const CLIENT = "skynotify";
const NOW = 1_800_000_000_000;
const now = () => NOW;

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const access = (claims: Record<string, unknown>) => `${b64({ alg: "none" })}.${b64(claims)}.`;

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let key: (header: { alg?: string }) => Promise<CryptoKey>;

before(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  key = async () => pair.publicKey;
});

function claims(overrides: JWTPayload = {}): JWTPayload {
  return {
    iss: ISSUER,
    aud: CLIENT,
    iat: Math.floor(NOW / 1000) - 10,
    jti: "c3f6b7e2-0b1d-4d9e-9a51-6c2f0f1e7a10",
    sid: "kc-session-1",
    sub: "ayse",
    events: { [BACKCHANNEL_LOGOUT_EVENT]: {} },
    ...overrides,
  };
}

async function sign(payload: JWTPayload, { typ = "logout+jwt", signer }: { typ?: string | null; signer?: CryptoKey } = {}): Promise<string> {
  const header: { alg: string; typ?: string } = { alg: "RS256" };
  if (typ !== null) header.typ = typ;
  return new SignJWT(payload).setProtectedHeader(header).sign(signer ?? privateKey);
}

const verify = (token: string) => verifyLogoutToken(token, { issuer: ISSUER, clientId: CLIENT, key, now });

describe("the logout token", () => {
  it("is taken with sid, sub, jti and iat from Keycloak's realm for this client", async () => {
    const verified = await verify(await sign(claims()));
    assert.deepEqual(verified, { jti: "c3f6b7e2-0b1d-4d9e-9a51-6c2f0f1e7a10", issuedAt: Math.floor(NOW / 1000) - 10, sid: "kc-session-1", sub: "ayse" });
    // typ may be left out (§2.4 recommends it, Keycloak sets it).
    assert.equal((await verify(await sign(claims(), { typ: null }))).sid, "kc-session-1");
  });

  const refused: Array<[string, () => Promise<string>]> = [
    ["another issuer", () => sign(claims({ iss: "https://e.yildizskylab.com/realms/e-skylab-sandbox" }))],
    ["another client", () => sign(claims({ aud: "skymail" }))],
    ["older than five minutes", () => sign(claims({ iat: Math.floor(NOW / 1000) - 6 * 60 }))],
    ["issued in the future", () => sign(claims({ iat: Math.floor(NOW / 1000) + 60 }))],
    ["no events", () => sign(claims({ events: undefined }))],
    ["another event", () => sign(claims({ events: { "http://schemas.openid.net/event/other": {} } }))],
    ["an event that is not an empty object", () => sign(claims({ events: { [BACKCHANNEL_LOGOUT_EVENT]: { x: 1 } } }))],
    ["a nonce (an ID token, not a logout token)", () => sign(claims({ nonce: "n" }))],
    ["no jti", () => sign(claims({ jti: undefined }))],
    ["neither sid nor sub", () => sign(claims({ sid: undefined, sub: undefined }))],
    ["another typ", () => sign(claims(), { typ: "JWT" })],
    ["another key", () => sign(claims(), { signer: otherKey })],
    ["no signature", async () => `${b64({ alg: "none", typ: "logout+jwt" })}.${b64(claims())}.${"x".repeat(40)}`],
  ];
  for (const [name, make] of refused) {
    it(`is refused with ${name}`, async () => {
      await assert.rejects(verify(await make()), { name: "InvalidLogoutTokenError" });
    });
  }
});

describe("the ended sessions", () => {
  const logout = (overrides: Partial<VerifiedLogout> = {}): VerifiedLogout => ({ jti: "jti-00001", issuedAt: NOW / 1000, sid: "kc-session-1", sub: "ayse", ...overrides });

  it("end the session the token names by sid, and no other", () => {
    const sessions = createEndedSessions();
    assert.equal(sessions.record(logout(), NOW), true);
    assert.equal(sessions.ended({ accessToken: access({ sid: "kc-session-1", sub: "ayse" }), subject: "ayse" }, NOW), true);
    // The same person's other session (another browser) stays: the token named one sid.
    assert.equal(sessions.ended({ accessToken: access({ sid: "kc-session-2", sub: "ayse" }), subject: "ayse" }, NOW), false);
  });

  it("take a jti once", () => {
    const sessions = createEndedSessions();
    assert.equal(sessions.record(logout(), NOW), true);
    assert.equal(sessions.record(logout({ sid: "kc-session-9" }), NOW + 1000), false);
  });

  it("end, for a token with sub alone, the person's sessions signed in before it", () => {
    const sessions = createEndedSessions();
    sessions.record(logout({ sid: undefined }), NOW);
    const token = access({ sid: "kc-session-3", sub: "ayse" });
    assert.equal(sessions.ended({ accessToken: token, subject: "ayse", signedInAt: NOW - 60_000 }, NOW), true);
    assert.equal(sessions.ended({ accessToken: token, subject: "ayse" }, NOW), true, "a cookie from before signedInAt was kept");
    assert.equal(sessions.ended({ accessToken: token, subject: "ayse", signedInAt: NOW + 1000 }, NOW + 2000), false, "signed in again since");
    assert.equal(sessions.ended({ accessToken: token, subject: "mehmet", signedInAt: 0 }, NOW), false);
  });

  it("are forgotten once the access token has run out", () => {
    const sessions = createEndedSessions();
    sessions.record(logout(), NOW);
    const session = { accessToken: access({ sid: "kc-session-1" }), subject: "ayse" };
    assert.equal(sessions.ended(session, NOW + REMEMBER_MS - 1), true);
    assert.equal(sessions.ended(session, NOW + REMEMBER_MS), false);
    assert.ok(REMEMBER_MS > 300_000, "past the access token's lifetime");
  });
});

describe("the endpoint", () => {
  function post(body: string, type = "application/x-www-form-urlencoded"): Request {
    return new Request("https://notify.yildizskylab.com/api/auth/backchannel-logout", { method: "POST", headers: { "Content-Type": type }, body });
  }

  async function call(request: Request, sessions = createEndedSessions()) {
    const lines: string[] = [];
    const response = await handleBackchannelLogout(request, { issuer: ISSUER, clientId: CLIENT, key, now, sessions, log: (line) => lines.push(line) });
    return { response, lines, sessions };
  }

  it("answers 200 without a body or a cache and ends the session", async () => {
    const token = await sign(claims());
    const { response, lines, sessions } = await call(post(new URLSearchParams({ logout_token: token }).toString()));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), "");
    assert.equal(sessions.ended({ accessToken: access({ sid: "kc-session-1" }) }, NOW), true);
    assert.deepEqual(lines, ["SkyNotify: backchannel logout outcome=success"]);
    for (const secret of [token, "kc-session-1", "ayse"]) assert.ok(!lines.join("\n").includes(secret), secret);
  });

  it("answers 400 to a replay, a refused token, and a body without exactly one logout_token", async () => {
    const sessions = createEndedSessions();
    const body = new URLSearchParams({ logout_token: await sign(claims()) }).toString();
    assert.equal((await call(post(body), sessions)).response.status, 200);
    const replay = await call(post(body), sessions);
    assert.equal(replay.response.status, 400);
    assert.deepEqual(await replay.response.json(), { error: "invalid_request" });
    assert.deepEqual(replay.lines, ["SkyNotify: backchannel logout outcome=replayed_logout_token"]);

    const wrong = await call(post(new URLSearchParams({ logout_token: await sign(claims({ aud: "skymail", jti: "another-jti-1" })) }).toString()));
    assert.equal(wrong.response.status, 400);
    assert.deepEqual(wrong.lines, ["SkyNotify: backchannel logout outcome=invalid_logout_token"]);
    assert.equal(wrong.sessions.ended({ accessToken: access({ sid: "kc-session-1" }) }, NOW), false);

    assert.equal((await call(post(""))).response.status, 400);
    assert.equal((await call(post("logout_token=a&logout_token=b"))).response.status, 400);
  });

  it("answers 415 to another media type and 413 to a large body", async () => {
    assert.equal((await call(post(JSON.stringify({ logout_token: "x" }), "application/json"))).response.status, 415);
    assert.equal((await call(post(`logout_token=${"a".repeat(20_000)}`))).response.status, 413);
  });
});
