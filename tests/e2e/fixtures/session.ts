/**
 * A signed-in operator without Keycloak: the Auth.js session cookie, minted
 * and encrypted with the test server's AUTH_SECRET (env.ts), holding what
 * src/lib/auth/session-token.ts keeps after a real sign-in. Its access token
 * is unsigned — the panel only reads its roles and subject, and the API that
 * would verify it is the mock, which accepts exactly this token.
 */
import { decode, encode } from "next-auth/jwt";
import { E2E_AUTH_SECRET, E2E_BASE_URL } from "./env";

export type Person = Readonly<{ sub: string; name: string; email: string }>;

export const VIEWER: Person = {
  sub: "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41",
  name: "DENEME OPERATÖR",
  email: "operator@example.test",
};

/** A club member who sends nothing and submits for approval (ticket 20). */
export const MEMBER: Person = {
  sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12",
  name: "Ayşe Yılmaz",
  email: "ayse.yilmaz@example.test",
};

/** An approver (skynotify:mails:approve), someone other than the member. */
export const APPROVER: Person = {
  sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64",
  name: "Zeynep Arslan",
  email: "zeynep.arslan@example.test",
};

export const ROLES = {
  writer: ["skynotify:access", "skynotify:templates:read", "skynotify:templates:write"],
  reader: ["skynotify:access", "skynotify:templates:read"],
  /** Sends to lists and people, and reads sends and lists (ticket 16). */
  sender: ["skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:mails:read", "skynotify:mails:write"],
  /** Sends to people only (`mails:send`), and reads nothing of sends. */
  individual: ["skynotify:access", "skynotify:templates:read", "skynotify:mails:send"],
  /** Sends to people only (`mails:send`) and reads lists: a list goes for approval (ticket 20). */
  personSender: ["skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:mails:send"],
  /** Reads sends, sends nothing. */
  watcher: ["skynotify:access", "skynotify:templates:read", "skynotify:mails:read"],
  /** Reads sends, with the tracking role that opens nothing more since B8 (YK, DK, ADMIN). */
  trackingReader: ["skynotify:access", "skynotify:templates:read", "skynotify:mails:read", "skynotify:mails:tracking:read"],
  /** Reads templates and lists and sends nothing: submits for approval (ticket 20). */
  member: ["skynotify:access", "skynotify:templates:read", "skynotify:lists:read"],
  /** SkyNotify's administrator: reads every send and its content (skynotify:system-mails:read opens nothing more since B8). */
  admin: ["skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:mails:read", "skynotify:system-mails:read"],
  /** DK: reads every send, its content and who opened a sensitive send's content (skynotify:audit:read); writes nothing. */
  dk: ["skynotify:access", "skynotify:mails:read", "skynotify:system-mails:read", "skynotify:mails:tracking:read", "skynotify:audit:read"],
  /** Keeps Engellenen adresler (removes a bounce) and reads no send. */
  bounceKeeper: ["skynotify:access", "skynotify:suppressions:manage"],
  /** Keeps Engellenen adresler and reads the sends: an address a press from Kişi geçmişi. */
  bounceReader: ["skynotify:access", "skynotify:mails:read", "skynotify:suppressions:manage"],
  /** Decides sends submitted for approval; reads templates and sends, sends nothing itself. */
  approver: ["skynotify:access", "skynotify:templates:read", "skynotify:mails:read", "skynotify:mails:approve"],
  /**
   * YK as Keycloak maps it (e-skylab-keycloak reconcile-account-center.sh SKYNOTIFY_PRIVILEGED_ROLE_DEFINITIONS):
   * reads everything, sends directly, decides requests, keeps the blocked addresses. Writing templates or lists
   * is a /ROLLER group of its own (writer).
   */
  yk: [
    "skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:mails:read", "skynotify:mails:write",
    "skynotify:mails:send", "skynotify:mails:approve", "skynotify:system-mails:read", "skynotify:suppressions:manage",
    "skynotify:unsubscribes:reactivate",
  ],
  /** ADMIN as Keycloak maps it: YK's roles but mails:approve (sends directly, decides no request). */
  adminGroup: [
    "skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:mails:read", "skynotify:mails:write",
    "skynotify:mails:send", "skynotify:system-mails:read", "skynotify:suppressions:manage", "skynotify:unsubscribes:reactivate",
  ],
  /** /ROLLER/SKYNOTIFY-LISTS-WRITE on top of a member: makes, renames and archives lists, adds and removes recipients. */
  listWriter: ["skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:lists:write"],
  /** The same on top of YK's reads: keeps lists and reads the sends that went to them. */
  readingListWriter: ["skynotify:access", "skynotify:templates:read", "skynotify:lists:read", "skynotify:lists:write", "skynotify:mails:read"],
  /** A team's LIDERLER or KOORDINATORLER (the seed's access + templates:read): composes, every send goes for approval. */
  leader: ["skynotify:access", "skynotify:templates:read"],
  /** A Leader without skynotify:access (the team seat, ekip-postasi 06): no role; their Teams come from the mock's setTeamAudiences. */
  teamSeat: [],
  /** /ROLLER/SKYNOTIFY-MAILS-APPROVE on access alone: decides requests, reads and composes nothing (the home screen's lock with Onaylar). */
  approverOnly: ["skynotify:access", "skynotify:mails:approve"],
  /** /ROLLER/SKYNOTIFY-MAILS-WRITE and MAILS-READ without TEMPLATES-READ: prepares a News send (sending it takes mails:send too), opens no send form. */
  newsPreparer: ["skynotify:access", "skynotify:mails:read", "skynotify:mails:write"],
  /** /ROLLER/SKYNOTIFY-MAILS-WRITE alone: reads nothing; News sends are YK's and ADMIN's (mails:write + mails:send, 12-04). */
  mailsWriteOnly: ["skynotify:access", "skynotify:mails:write"],
  /** unsubscribes:reactivate alone: reverses an unsubscribe in Engellenen adresler, reads no send. Keycloak has no group with this role alone (ADMIN and YK hold it); an e2e profile only. */
  reactivateOnly: ["skynotify:access", "skynotify:unsubscribes:reactivate"],
} as const;

export type Profile = keyof typeof ROLES;

/** Who a profile signs in as: the member and the approver are people of their own, everyone else the operator. */
export function personOf(profile: Profile): Person {
  return profile === "member" ? MEMBER : profile === "approver" ? APPROVER : VIEWER;
}

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The bearer token the panel sends for `profile`; the mock API accepts these and nothing else. */
export function accessToken(profile: Profile): string {
  const claims = { sub: personOf(profile).sub, resource_access: { skynotify: { roles: ROLES[profile] } } };
  return `${base64url({ alg: "none", typ: "JWT" })}.${base64url(claims)}.`;
}

/**
 * Tokens of a real Keycloak's size, for the session cookie's own tests
 * (session-cookie.spec.ts): RS256 signatures and the claims Keycloak writes
 * for the `skynotify` client (realm roles, scope, its session, the person's
 * names). Access, refresh and id token make the session cookie about 5.5 KB,
 * past what one cookie holds: Auth.js splits it into parts (`name.0`,
 * `name.1`), as it splits a real one (4.5–8 KB). Fixed times: the mock API
 * compares the access token as a string, and takes this one too.
 */
const KEYCLOAK_HEADER = { alg: "RS256", typ: "JWT", kid: "Xk3vD9qL2mN8pR4tW6yZ1aB5cE7fH0jK" };
/** An RS256 signature's length of made-up bytes: nothing here checks it. */
const RS256_SIGNATURE = Buffer.alloc(256, 7).toString("base64url");
const ISSUED_AT = 1_764_806_400;
const KEYCLOAK_ISSUER = "https://keycloak.e2e.invalid/realms/e2e";
const KEYCLOAK_SESSION = "3f1c9a52-7b4e-4d21-9c8a-5e6f7a8b9c0d";

function keycloakPerson(profile: Profile) {
  const person = personOf(profile);
  const [given = "", ...family] = person.name.split(" ");
  return {
    sub: person.sub,
    sid: KEYCLOAK_SESSION,
    azp: "skynotify",
    acr: "1",
    email_verified: true,
    name: person.name,
    preferred_username: person.email.split("@")[0],
    given_name: given,
    family_name: family.join(" "),
    email: person.email,
  };
}

const jwt = (header: unknown, claims: unknown, signature: string) => `${base64url(header)}.${base64url(claims)}.${signature}`;

/** A Keycloak-sized bearer token for `profile`, with the same subject and `skynotify` roles as accessToken's. */
export function keycloakAccessToken(profile: Profile): string {
  return jwt(
    KEYCLOAK_HEADER,
    {
      exp: ISSUED_AT + 300,
      iat: ISSUED_AT,
      auth_time: ISSUED_AT - 600,
      jti: "onrtac:5e0b7c1d-2f4a-4b8e-9d3c-7a6f1e2b0c94",
      iss: KEYCLOAK_ISSUER,
      aud: ["skynotify-backend", "account"],
      typ: "Bearer",
      ...keycloakPerson(profile),
      "allowed-origins": ["https://notify.yildizskylab.com", "https://sandbox-notify.yildizskylab.com"],
      realm_access: { roles: ["default-roles-e-skylab", "offline_access", "uma_authorization", "member"] },
      resource_access: {
        skynotify: { roles: ROLES[profile] },
        account: { roles: ["manage-account", "manage-account-links", "view-profile"] },
      },
      scope: "openid profile email",
    },
    RS256_SIGNATURE,
  );
}

function keycloakRefreshToken(profile: Profile): string {
  const header = { alg: "HS512", typ: "JWT", kid: "b7e1c2d3-4f5a-6b7c-8d9e-0f1a2b3c4d5e" };
  const claims = {
    exp: ISSUED_AT + 1800,
    iat: ISSUED_AT,
    jti: "3a9d1c7e-0b2f-4e6a-8c5d-1f7b9e3a2c40",
    iss: KEYCLOAK_ISSUER,
    aud: KEYCLOAK_ISSUER,
    sub: personOf(profile).sub,
    typ: "Refresh",
    azp: "skynotify",
    sid: KEYCLOAK_SESSION,
    scope: "openid web-origins acr profile roles basic email",
  };
  return jwt(header, claims, Buffer.alloc(64, 9).toString("base64url"));
}

function keycloakIdToken(profile: Profile): string {
  return jwt(
    KEYCLOAK_HEADER,
    {
      exp: ISSUED_AT + 300,
      iat: ISSUED_AT,
      auth_time: ISSUED_AT - 600,
      jti: "ntrtac:8c2e4a6b-1d3f-4b5a-9e7c-2f0d8b6a4c13",
      iss: KEYCLOAK_ISSUER,
      aud: "skynotify",
      typ: "ID",
      at_hash: "q9Zr2pX0vL4mN7kB1cD3fA",
      ...keycloakPerson(profile),
    },
    RS256_SIGNATURE,
  );
}

export const SESSION_COOKIE = "authjs.session-token";

/** How much of the session one cookie carries, as Auth.js splits it (4096 less an empty cookie's 160). */
const CHUNK_SIZE = 4096 - 160;

export type SessionOptions = Readonly<{
  /** Keycloak-sized tokens: the session cookie comes in parts. */
  keycloakSized?: boolean;
  /** An access token that has run out: the next read refreshes it, and Keycloak (never reached here) refuses. */
  expired?: boolean;
}>;

/** The session's cookies: one, or its parts (`name.0`, `name.1`, …) when it is larger than a cookie holds. */
export async function sessionCookies(profile: Profile, { keycloakSized = false, expired = false }: SessionOptions = {}) {
  const value = await encode({
    secret: E2E_AUTH_SECRET,
    salt: SESSION_COOKIE,
    token: {
      accessToken: keycloakSized ? keycloakAccessToken(profile) : accessToken(profile),
      refreshToken: keycloakSized ? keycloakRefreshToken(profile) : "not-a-refresh-token",
      ...(keycloakSized ? { idToken: keycloakIdToken(profile) } : {}),
      expiresAt: expired ? Date.now() - 60_000 : Date.now() + 24 * 3600_000,
      roles: [...ROLES[profile]],
      subject: personOf(profile).sub,
      user: { name: personOf(profile).name, email: personOf(profile).email },
    },
  });
  const cookie = (name: string, part: string) => ({ name, value: part, url: E2E_BASE_URL, httpOnly: true, sameSite: "Lax" as const });
  if (value.length <= CHUNK_SIZE) return [cookie(SESSION_COOKIE, value)];
  const parts: string[] = [];
  for (let at = 0; at < value.length; at += CHUNK_SIZE) parts.push(value.slice(at, at + CHUNK_SIZE));
  return parts.map((part, i) => cookie(`${SESSION_COOKIE}.${i}`, part));
}

/** What a session cookie holds, or null when it is not one this server could have written. */
export function readSession(value: string) {
  return decode({ token: value, secret: E2E_AUTH_SECRET, salt: SESSION_COOKIE }).catch(() => null);
}

/** The browser's session cookies: the whole one or its parts, by name. */
export function sessionParts<T extends { name: string }>(cookies: readonly T[]): T[] {
  return cookies
    .filter((cookie) => cookie.name === SESSION_COOKIE || /^authjs\.session-token\.\d+$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** The session the browser's cookies hold, its parts joined in order; null when there is none it could read. */
export async function sessionIn(cookies: readonly { name: string; value: string }[]) {
  const parts = sessionParts(cookies);
  const whole = parts.find((cookie) => cookie.name === SESSION_COOKIE);
  const value = whole ? whole.value : parts.map((cookie) => cookie.value).join("");
  return value ? readSession(value) : null;
}
