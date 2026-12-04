/**
 * OpenID Connect Back-Channel Logout 1.0 for SkyNotify's session cookie.
 *
 * When a person's Keycloak session ends anywhere else — "Çıkış yap" on
 * another club site, an administrator ending the session, the account being
 * disabled or deleted — Keycloak POSTs a signed logout token to the
 * `skynotify` client's backchannel.logout.url (e-skylab-keycloak's reconcile
 * script sets it to <origin>/api/auth/backchannel-logout, with
 * backchannel.logout.session.required, so the token carries `sid`). Without it
 * the session cookie kept working until its access token ran out.
 *
 * The token is checked the way account-center checks it (its
 * src/server/auth/backchannel-logout.ts): RS256 with the realm's key, `iss`
 * the realm, `aud` this client, `iat` at most five minutes old, `jti`, the
 * back-channel logout event with an empty object, no `nonce`, `sid` or `sub`,
 * and `typ` logout+jwt when it is set. A `jti` is taken once (a replay is
 * refused with 400).
 *
 * SkyNotify keeps its session in Auth.js's encrypted cookie, not on a server,
 * so there is no session row to delete. The ended session is remembered here
 * instead, and the jwt callback (src/auth.ts) checks it on every read of the
 * cookie — the proxy's, /api/auth/session's, an update's — and answers null,
 * which makes Auth.js remove the cookie: the pages send the person to sign in
 * and getSession hands the browser no access token. An access token the
 * browser already holds (the panel calls the API with it) is not taken back:
 * it works until it runs out (300 s), as an access token does.
 *
 * It is remembered for REMEMBER_MS. After that the cookie's access token has
 * run out, and its refresh token died with the Keycloak session, so the
 * refresh is refused and the session is flagged as before (session-token.ts):
 * the memory only has to cover the access token's lifetime.
 *
 * The memory is the server process's (one copy for every bundle of it, on
 * globalThis). With more than one process (replicas, or the few seconds of a
 * start-first deploy) the one Keycloak's POST reaches ends the session at
 * once; the others end it at the latest when its access token runs out, as
 * before this file. A shared store (Redis, a database) would close that gap.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { sessionIdOf, tokenFromSignIn, type SessionToken, type SignInAccount } from "./session-token";

export const BACKCHANNEL_LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";

/** How long an ended session and a consumed `jti` are remembered: past the access token's lifetime (300 s) and the token's maximum age. */
export const REMEMBER_MS = 10 * 60_000;

/** The largest request body taken (a logout token is a few hundred bytes to a few kilobytes). */
export const MAX_BODY_BYTES = 16_384;

const MAX_TOKEN_AGE_S = 5 * 60;
const CLOCK_TOLERANCE_S = 5;

export type VerifiedLogout = Readonly<{ jti: string; issuedAt: number; sid?: string; sub?: string }>;

export class InvalidLogoutTokenError extends Error {
  constructor() {
    super("Invalid back-channel logout token.");
    this.name = "InvalidLogoutTokenError";
  }
}

export type VerifyOptions = {
  /** The realm URL, e.g. `https://e.yildizskylab.com/realms/e-skylab`: the token's `iss`. */
  issuer: string;
  /** This client: the token's `aud`. */
  clientId: string;
  /** The realm's signing keys; its JWKS by default. */
  key?: JWTVerifyGetKey;
  now?: () => number;
};

const remoteKeys = new Map<string, JWTVerifyGetKey>();

/** The realm's JWKS, fetched by jose when a token names a key it has not seen, one set per realm for the process. */
function realmKeys(issuer: string): JWTVerifyGetKey {
  let keys = remoteKeys.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/protocol/openid-connect/certs`), { timeoutDuration: 5_000 });
    remoteKeys.set(issuer, keys);
  }
  return keys;
}

function plainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

/** The logout token's claims SkyNotify acts on, or InvalidLogoutTokenError for anything the specification or this client does not accept. */
export async function verifyLogoutToken(token: string, { issuer, clientId, key, now = Date.now }: VerifyOptions): Promise<VerifiedLogout> {
  if (token.length < 64 || token.length > MAX_BODY_BYTES) throw new InvalidLogoutTokenError();
  try {
    const { payload, protectedHeader } = await jwtVerify(token, key ?? realmKeys(issuer), {
      algorithms: ["RS256"],
      issuer,
      audience: clientId,
      requiredClaims: ["iat", "jti", "events"],
      maxTokenAge: MAX_TOKEN_AGE_S,
      clockTolerance: CLOCK_TOLERANCE_S,
      currentDate: new Date(now()),
    });
    const events = payload.events;
    const event = plainObject(events) ? events[BACKCHANNEL_LOGOUT_EVENT] : undefined;
    const { sid, sub, jti, iat } = payload;
    if (
      (protectedHeader.typ !== undefined && protectedHeader.typ !== "logout+jwt") ||
      !plainObject(event) ||
      Object.keys(event).length !== 0 ||
      payload.nonce !== undefined ||
      typeof iat !== "number" ||
      !boundedString(jti, 8, 512) ||
      (sid === undefined && sub === undefined) ||
      (sid !== undefined && !boundedString(sid, 1, 255)) ||
      (sub !== undefined && !boundedString(sub, 1, 255))
    ) {
      throw new InvalidLogoutTokenError();
    }
    return {
      jti,
      issuedAt: iat,
      ...(typeof sid === "string" ? { sid } : {}),
      ...(typeof sub === "string" ? { sub } : {}),
    };
  } catch {
    throw new InvalidLogoutTokenError();
  }
}

/** What of a session cookie's token tells whether Keycloak ended its session. */
export type SessionMark = { accessToken?: string; subject?: string | null; signedInAt?: number };

export type EndedSessions = {
  /** Remembers a verified logout; false when its `jti` was taken already (a replay). */
  record(logout: VerifiedLogout, now: number): boolean;
  /**
   * Whether the session was ended: its `sid` (read from the access token) was
   * logged out, or — for a token that names only `sub` — its person was,
   * after the session signed in. A cookie written before `signedInAt` was kept
   * counts as signed in before.
   */
  ended(session: SessionMark, now: number): boolean;
};

export function createEndedSessions(): EndedSessions {
  const jtis = new Map<string, number>();
  const sids = new Map<string, number>();
  /** Per person, the latest sub-only logout's `iat` in milliseconds, and when it is forgotten. */
  const subjects = new Map<string, { at: number; until: number }>();

  function forget(now: number): void {
    for (const [key, until] of jtis) if (until <= now) jtis.delete(key);
    for (const [key, until] of sids) if (until <= now) sids.delete(key);
    for (const [key, entry] of subjects) if (entry.until <= now) subjects.delete(key);
  }

  return {
    record(logout, now) {
      forget(now);
      if (jtis.has(logout.jti)) return false;
      const until = now + REMEMBER_MS;
      jtis.set(logout.jti, until);
      // A token with `sid` ends that session alone (Back-Channel Logout 1.0 §2.6); `sub` alone ends the person's.
      if (logout.sid !== undefined) sids.set(logout.sid, until);
      else if (logout.sub !== undefined) {
        const at = logout.issuedAt * 1000;
        const previous = subjects.get(logout.sub);
        subjects.set(logout.sub, { at: Math.max(at, previous?.at ?? 0), until });
      }
      return true;
    },
    ended(session, now) {
      if (sids.size === 0 && subjects.size === 0) return false;
      forget(now);
      const sid = session.accessToken ? sessionIdOf(session.accessToken) : null;
      if (sid !== null && sids.has(sid)) return true;
      const person = session.subject ? subjects.get(session.subject) : undefined;
      return person !== undefined && (session.signedInAt === undefined || session.signedInAt <= person.at);
    },
  };
}

const PROCESS_KEY = Symbol.for("skynotify-frontend.ended-sessions");

/**
 * The process's memory of ended sessions. Next.js builds the proxy, the route
 * handlers and the pages into separate bundles, each with its own copy of a
 * module; the memory is kept on globalThis so all of them share one.
 */
export function endedSessions(): EndedSessions {
  const scope = globalThis as typeof globalThis & { [PROCESS_KEY]?: EndedSessions };
  scope[PROCESS_KEY] ??= createEndedSessions();
  return scope[PROCESS_KEY];
}

export type LogoutLog = (line: string) => void;

export type HandleOptions = VerifyOptions & { sessions?: EndedSessions; log?: LogoutLog };

function answer(status: 200 | 400): Response {
  return status === 200
    ? new Response(null, { status, headers: { "Cache-Control": "no-store" } })
    : Response.json({ error: "invalid_request" }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Why a request body is not taken (the log line's outcome). */
type BodyRefusal = "unsupported_media_type" | "encoded_body" | "invalid_length" | "too_large" | "not_utf8";

/**
 * The form a request carries, read as account-center reads it
 * (src/server/auth/request-body.ts readUrlEncodedBody): the media type
 * application/x-www-form-urlencoded, no content encoding, a declared length
 * within maxBytes, and the stream itself cut off the moment it passes
 * maxBytes, whether a length was declared or not.
 */
export async function readForm(request: Request, maxBytes = MAX_BODY_BYTES): Promise<URLSearchParams | BodyRefusal> {
  const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (type !== "application/x-www-form-urlencoded") return "unsupported_media_type";
  const encoding = request.headers.get("content-encoding")?.trim().toLowerCase();
  if (encoding && encoding !== "identity") return "encoded_body";
  const declared = request.headers.get("content-length");
  if (declared !== null && !/^\d+$/.test(declared)) return "invalid_length";
  if (declared !== null && Number(declared) > maxBytes) return "too_large";
  const chunks: Uint8Array[] = [];
  let read = 0;
  const reader = request.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      read += value.byteLength;
      if (read > maxBytes) {
        await reader.cancel();
        return "too_large";
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(read);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new URLSearchParams(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return "not_utf8";
  }
}

/**
 * The back-channel logout endpoint (§2.5, §2.8): a form POST with exactly one
 * `logout_token`. 200 once the session is ended; 400 `invalid_request` for
 * anything else (§2.8: a body that is not the form or is too large, a token
 * that is not accepted, one used already). One log line per request, with
 * the outcome only: never the token, `sid`, `sub` or anything of the person.
 */
export async function handleBackchannelLogout(request: Request, options: HandleOptions): Promise<Response> {
  const { sessions = endedSessions(), log = console.warn, now = Date.now } = options;
  const form = await readForm(request);
  if (typeof form === "string") {
    log(`SkyNotify: backchannel logout outcome=${form}`);
    return answer(400);
  }
  const tokens = form.getAll("logout_token");
  if (tokens.length !== 1 || !tokens[0]) {
    log("SkyNotify: backchannel logout outcome=invalid_request");
    return answer(400);
  }
  let logout: VerifiedLogout;
  try {
    logout = await verifyLogoutToken(tokens[0], { ...options, now });
  } catch {
    log("SkyNotify: backchannel logout outcome=invalid_logout_token");
    return answer(400);
  }
  if (!sessions.record(logout, now())) {
    log("SkyNotify: backchannel logout outcome=replayed_logout_token");
    return answer(400);
  }
  log("SkyNotify: backchannel logout outcome=success");
  return answer(200);
}

/**
 * The jwt callback's token (src/auth.ts): built from the sign-in, null for a
 * session Keycloak ended (Auth.js removes the cookie), otherwise refreshed.
 */
export async function jwtCallbackToken(
  { token, account, profile }: { token: SessionToken; account?: SignInAccount | null; profile?: { name?: unknown; email?: unknown } | null },
  { clientId, refresh, sessions = endedSessions(), now = Date.now }:
    { clientId: string; refresh: (token: SessionToken) => Promise<SessionToken>; sessions?: EndedSessions; now?: () => number },
): Promise<SessionToken | null> {
  if (account) return tokenFromSignIn(account, { clientId, profile: profile ?? {}, now });
  if (sessions.ended(token, now())) return null;
  return refresh(token);
}

/**
 * The token sessionToken (server-token.ts) hands the server: none for a
 * session Keycloak ended, otherwise the cookie's, refreshed when asked.
 */
export async function liveSessionToken<T extends SessionMark>(
  token: T | null,
  { refresh, sessions = endedSessions(), now = Date.now }:
    { refresh: ((token: T) => Promise<T>) | null; sessions?: EndedSessions; now?: () => number },
): Promise<T | null> {
  if (token && sessions.ended(token, now())) return null;
  if (!token || !refresh || !token.accessToken) return token;
  return refresh(token);
}
