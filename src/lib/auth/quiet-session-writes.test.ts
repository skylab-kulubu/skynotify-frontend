/**
 * The cookie rule (session-cookie-writes.ts) on a real answer: Auth.js's own
 * encryption, both of its cookie names, a session split in parts as a
 * Keycloak one is.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { quietSessionWrites, SESSION_COOKIE_NAMES } from "./quiet-session-writes";

const SECRET = "quiet-session-writes-test-only-0123456789abcdef";
process.env.AUTH_SECRET = SECRET;

/** How much of the session one cookie carries, as Auth.js splits it (4096 less an empty cookie's 160). */
const CHUNK_SIZE = 4096 - 160;

/** The session's cookies as Auth.js writes them: one, or its parts. */
async function cookies(name: string, token: Record<string, unknown>): Promise<{ name: string; value: string }[]> {
  const value = await encode({ secret: SECRET, salt: name, token });
  if (value.length <= CHUNK_SIZE) return [{ name, value }];
  const parts: { name: string; value: string }[] = [];
  for (let at = 0; at < value.length; at += CHUNK_SIZE) parts.push({ name: `${name}.${parts.length}`, value: value.slice(at, at + CHUNK_SIZE) });
  return parts;
}

const session = (accessToken: string, idToken = "") => ({ accessToken, refreshToken: "r1", idToken, expiresAt: 0, roles: [], user: {} });

function request(sent: { name: string; value: string }[], dest: string | null): NextRequest {
  const headers = new Headers({ cookie: sent.map(({ name, value }) => `${name}=${value}`).join("; ") });
  if (dest) headers.set("sec-fetch-dest", dest);
  return new NextRequest("https://notify.example.test/api/auth/session", { headers });
}

function answer(written: { name: string; value: string }[]): Response {
  const response = Response.json({});
  response.headers.append("set-cookie", "authjs.csrf-token=x; Path=/; HttpOnly");
  for (const { name, value } of written) response.headers.append("set-cookie", `${name}=${value}; Path=/; HttpOnly; SameSite=Lax`);
  return response;
}

const sessionLines = (response: Response) => response.headers.getSetCookie().filter((line) => !line.startsWith("authjs.csrf-token="));

describe("a response's session writes", () => {
  for (const name of SESSION_COOKIE_NAMES) {
    it(`drops ${name} from a background answer when only its expiry moved, not from a page`, async () => {
      // Encrypted twice: two different values holding the same session.
      const sent = await cookies(name, session("a1"));
      const written = await cookies(name, session("a1"));
      assert.notEqual(sent[0].value, written[0].value);

      assert.deepEqual(sessionLines(await quietSessionWrites(request(sent, "empty"), answer(written))), []);
      assert.deepEqual(sessionLines(await quietSessionWrites(request(sent, null), answer(written))), [], "no Fetch Metadata: a background request");
      assert.equal(sessionLines(await quietSessionWrites(request(sent, "document"), answer(written))).length, 1);
      // The other cookies stay.
      assert.equal((await quietSessionWrites(request(sent, "empty"), answer(written))).headers.getSetCookie().length, 1);
    });

    it(`keeps ${name} when the session changed`, async () => {
      const sent = await cookies(name, session("a1"));
      const refreshed = await cookies(name, session("a2"));
      assert.equal(sessionLines(await quietSessionWrites(request(sent, "empty"), answer(refreshed))).length, 1);
    });
  }

  it("judges a session split in parts whole, as Keycloak's is", async () => {
    const name = "__Secure-authjs.session-token";
    // An id token's worth of claims makes the session larger than one cookie.
    const idToken = "x".repeat(3000);
    const sent = await cookies(name, session("a1", idToken));
    const written = await cookies(name, session("a1", idToken));
    assert.deepEqual(
      sent.map((cookie) => cookie.name),
      [`${name}.0`, `${name}.1`],
    );
    assert.deepEqual(sessionLines(await quietSessionWrites(request(sent, "empty"), answer(written))), []);
    const refreshed = await cookies(name, session("a2", idToken));
    assert.equal(sessionLines(await quietSessionWrites(request(sent, "empty"), answer(refreshed))).length, 2);
  });

  it("keeps a session the other secret wrote: it cannot be read", async () => {
    const name = "authjs.session-token";
    const sent = await cookies(name, session("a1"));
    const foreign = [{ name, value: await encode({ secret: "another-secret-0123456789abcdef0123", salt: name, token: session("a1") }) }];
    assert.equal(sessionLines(await quietSessionWrites(request(sent, "empty"), answer(foreign))).length, 1);
  });
});
