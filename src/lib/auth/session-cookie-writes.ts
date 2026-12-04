/**
 * Which responses may write the session cookie (src/lib/auth/quiet-session-writes.ts:
 * the proxy's, and /api/auth/session's).
 *
 * Auth.js re-issues the session cookie on every request the proxy lets
 * through, and on every read of /api/auth/session (getSession: the API
 * client, the role check, the send form): the JWT is encrypted again with a
 * later expiry even when nothing in it changed. Its writes from background
 * requests (a link's prefetch, a server action, a page's RSC fetch, a session
 * read) race the cookie's other writers: one that left before the person
 * signed out and answers after it puts the old session back in the browser
 * (seen as SkyMail's e2e tests switched accounts, 04.12; the same holds for
 * "Çıkış yap" on a shared computer, or in another tab). So a background
 * response writes the session cookie only when the session in it changed (a
 * refreshed or refused token); a page the person opens still slides the
 * expiry as before.
 *
 * A Keycloak session (access, refresh and id token) is larger than one
 * cookie holds: Auth.js splits it into `name.0`, `name.1`, … The request's
 * parts and the response's are each joined before they are read, so a split
 * session is judged as a whole, whatever the number of parts on either side.
 * Pure, for the tests: the caller passes in how to read a session.
 */

/** What decides whether two sessions are the same: the tokens and a refusal. */
export type SessionFingerprint = Readonly<{ accessToken?: unknown; refreshToken?: unknown; error?: unknown }>;

/**
 * Whether the request is a page the person opens: a document that is not a
 * prefetch. Without Fetch Metadata (Sec-Fetch-Dest) it counts as a
 * background request: the safe side, it writes the session only when it changed.
 */
export function isDocumentRequest(headers: Headers): boolean {
  if (headers.get("sec-fetch-dest") !== "document") return false;
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`.toLowerCase();
  return !purpose.includes("prefetch");
}

export type Cookie = Readonly<{ name: string; value: string }>;

/** A Set-Cookie line's cookie, and whether the line removes it (empty, Max-Age=0 or an Expires in the past). */
function parse(line: string, now: number): Cookie & { removes: boolean } {
  const [pair = "", ...attributes] = line.split(";");
  const at = pair.indexOf("=");
  const name = (at < 0 ? pair : pair.slice(0, at)).trim();
  const value = at < 0 ? "" : pair.slice(at + 1).trim();
  let removes = value === "";
  for (const attribute of attributes) {
    const [key = "", raw = ""] = attribute.split("=");
    const k = key.trim().toLowerCase();
    if (k === "max-age" && Number(raw.trim()) <= 0) removes = true;
    if (k === "expires") {
      const when = Date.parse(raw.trim());
      if (!Number.isNaN(when) && when <= now) removes = true;
    }
  }
  return { name, value, removes };
}

/** The part a cookie is of the session `cookieName`: -1 for an unsplit one, its index for `name.N`, null for another cookie. */
function partOf(name: string, cookieName: string): number | null {
  if (name === cookieName) return -1;
  if (!name.startsWith(`${cookieName}.`)) return null;
  const index = name.slice(cookieName.length + 1);
  return /^\d{1,3}$/.test(index) ? Number(index) : null;
}

/** The session's value out of its cookies: the unsplit one, or the parts joined in order; null when there is none. */
export function joinedSession(cookies: readonly Cookie[], cookieName: string): string | null {
  const parts = cookies
    .map((cookie) => ({ part: partOf(cookie.name, cookieName), value: cookie.value }))
    .filter((cookie): cookie is { part: number; value: string } => cookie.part !== null && cookie.value !== "");
  const whole = parts.find((cookie) => cookie.part === -1);
  if (whole) return whole.value;
  const split = parts.filter((cookie) => cookie.part >= 0).sort((a, b) => a.part - b.part);
  // Parts must run from 0 without a gap, or the value is not the session's.
  if (split.length === 0 || split.some((cookie, i) => cookie.part !== i)) return null;
  return split.map((cookie) => cookie.value).join("");
}

/**
 * The Set-Cookie lines a background response keeps: all of them but the
 * session's writes (its parts and the removal of parts it no longer needs)
 * when they carry the same session as the request's cookies. Then the
 * browser keeps the parts it has, which hold that same session. A session
 * removed (signing out), one that cannot be read and a request without one
 * keep every line.
 */
export async function keptSetCookies(
  lines: readonly string[],
  cookieName: string,
  requestCookies: readonly Cookie[],
  read: (value: string) => Promise<SessionFingerprint | null>,
  now = Date.now(),
): Promise<string[]> {
  const parsed = lines.map((line) => ({ line, cookie: parse(line, now) }));
  const session = parsed.filter(({ cookie }) => partOf(cookie.name, cookieName) !== null);
  if (session.length === 0) return [...lines];
  const written = joinedSession(
    session.filter(({ cookie }) => !cookie.removes).map(({ cookie }) => cookie),
    cookieName,
  );
  const sent = joinedSession(requestCookies, cookieName);
  if (!written || !sent) return [...lines];
  const [before, after] = await Promise.all([read(sent), read(written)]);
  if (!before || !after) return [...lines];
  const same = before.accessToken === after.accessToken && before.refreshToken === after.refreshToken && before.error === after.error;
  if (!same) return [...lines];
  const dropped = new Set(session.map(({ line }) => line));
  return lines.filter((line) => !dropped.has(line));
}
