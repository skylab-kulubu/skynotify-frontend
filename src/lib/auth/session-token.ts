/**
 * What Auth.js keeps in its encrypted session cookie, and how it is kept fresh.
 *
 * SkyNotify signs in through Keycloak's `skynotify` client — the same public client
 * the Refine app used — so the access token carries the same audience and the
 * same `resource_access.skynotify.roles` the API already checks. The panel reads
 * its roles from there too.
 */

export const REFRESH_ERROR = "RefreshAccessTokenError";

export type SessionUser = { name?: string; email?: string };

export type SessionToken = {
  accessToken: string;
  refreshToken?: string;
  /** Kept for `id_token_hint` when signing out of Keycloak. */
  idToken?: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** The `skynotify` client roles, e.g. `skynotify:access`, `skynotify:templates:read`. */
  roles: string[];
  /**
   * The Keycloak subject the access token was issued to; null when it carries
   * none. Absent from a cookie written before it was kept, until its next refresh.
   */
  subject?: string | null;
  /**
   * Epoch milliseconds of the sign-in: a back-channel logout that names only
   * the person ends the sessions signed in before it (backchannel-logout.ts).
   * Absent from a cookie written before it was kept.
   */
  signedInAt?: number;
  user: SessionUser;
  error?: typeof REFRESH_ERROR;
};

/** The fields of an Auth.js `Account` this module reads. */
export type SignInAccount = {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  /** Epoch seconds. */
  expires_at?: number;
  expires_in?: number;
};

/** A token endpoint answer (RFC 6749 §5.1). */
type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
};

/** Refresh this long before the access token expires, so a request never leaves with one that dies in flight. */
const EXPIRY_MARGIN_MS = 60_000;

const DEFAULT_LIFETIME_S = 300;

function claims(accessToken: string): Record<string, unknown> {
  try {
    const payload = accessToken.split(".")[1] ?? "";
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(json, (char) => char.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * The roles Keycloak granted this client, read without verifying the token:
 * it came straight from Keycloak's token endpoint over TLS, and the API
 * verifies it again on every call.
 */
export function clientRoles(accessToken: string, clientId: string): string[] {
  const access = claims(accessToken).resource_access as
    | Record<string, { roles?: unknown }>
    | undefined;
  const roles = access?.[clientId]?.roles;
  return Array.isArray(roles) ? roles.filter((role): role is string => typeof role === "string") : [];
}

/**
 * The Keycloak subject the access token was issued to, read like the roles.
 * skynotify-backend records it as the author of a Mail template version, so the
 * panel tells the viewer's own draft apart by it.
 */
function tokenSubject(accessToken: string): string | null {
  const sub = claims(accessToken).sub;
  return typeof sub === "string" && sub !== "" ? sub : null;
}

/**
 * The Keycloak session (`sid`) the access token belongs to, read like the
 * roles; null when it carries none. A back-channel logout names it
 * (backchannel-logout.ts).
 */
export function sessionIdOf(accessToken: string): string | null {
  const sid = claims(accessToken).sid;
  return typeof sid === "string" && sid !== "" ? sid : null;
}

function pickUser(profile: { name?: unknown; email?: unknown }): SessionUser {
  const user: SessionUser = {};
  if (typeof profile.name === "string" && profile.name !== "") user.name = profile.name;
  if (typeof profile.email === "string" && profile.email !== "") user.email = profile.email;
  return user;
}

export function tokenFromSignIn(
  account: SignInAccount,
  { clientId, profile, now = Date.now }: { clientId: string; profile: { name?: unknown; email?: unknown }; now?: () => number },
): SessionToken {
  const accessToken = account.access_token ?? "";
  const expiresAt =
    account.expires_at !== undefined
      ? account.expires_at * 1000
      : Date.now() + (account.expires_in ?? DEFAULT_LIFETIME_S) * 1000;

  return {
    accessToken,
    refreshToken: account.refresh_token,
    idToken: account.id_token,
    expiresAt,
    roles: clientRoles(accessToken, clientId),
    subject: tokenSubject(accessToken),
    signedInAt: now(),
    user: pickUser(profile),
  };
}

/** A token endpoint answer, with when it arrived. */
type Issued = { tokens: TokenResponse; receivedAt: number };

/** How long a refresh result is handed to reads still carrying the refresh token it replaced. */
const SHARED_RESULT_MS = 30_000;

/**
 * Refreshes in flight, and those that finished moments ago, by the refresh
 * token they spent.
 *
 * One page load runs the jwt callback several times at once — the page, the
 * sidebar's prefetches, /api/auth/session from the HTTP client, other tabs —
 * and a request the browser sent before the new cookie arrived still carries
 * the old refresh token. They all get one refresh's result instead of each
 * going to Keycloak.
 *
 * This matters most if the realm revokes a refresh token once it is used
 * ("Revoke Refresh Token"): then every read but the first would be refused.
 * e-skylab-keycloak's reconcile scripts do not set revokeRefreshToken, so
 * the realm should be on Keycloak's default (off, a used refresh token keeps
 * working until the SSO session ends) — but the realm is partly managed by
 * hand, so this does not rely on it.
 *
 * The store lives in one server process. A start-first deploy runs two for a
 * few seconds, and the service may run several replicas; each has its own
 * store, so reads of one session that land on different processes each go to
 * Keycloak. With the realm's default (Revoke Refresh Token off) that is only
 * extra traffic: both refreshes succeed. With it on, the second process gets
 * `invalid_grant`. Refreshes start EXPIRY_MARGIN_MS before expiry, so the
 * access token usually still works then and the session is kept unflagged
 * (refreshIfExpiring); the next read carries the winner's cookie. Only a read
 * after the access token has expired is flagged — and if its response sets the
 * cookie last, the person has to sign in again. A retry here would not help:
 * the losing request only has the spent refresh token. Keep the realm setting
 * off while SkyNotify runs more than one process.
 */
export type RefreshStore = {
  run(refreshToken: string, attempt: () => Promise<Issued | null>, now: () => number): Promise<Issued | null>;
};

export function createRefreshStore(): RefreshStore {
  const entries = new Map<string, { result: Promise<Issued | null>; staleAt: number | null }>();

  return {
    run(refreshToken, attempt, now) {
      for (const [key, entry] of entries) {
        if (entry.staleAt !== null && entry.staleAt <= now()) entries.delete(key);
      }
      const existing = entries.get(refreshToken);
      if (existing) return existing.result;

      const entry: { result: Promise<Issued | null>; staleAt: number | null } = {
        result: attempt().then((issued) => {
          // A refusal is not remembered: the next read tries again.
          if (issued) entry.staleAt = now() + SHARED_RESULT_MS;
          else entries.delete(refreshToken);
          return issued;
        }),
        staleAt: null,
      };
      entries.set(refreshToken, entry);
      return entry.result;
    },
  };
}

const processStore = createRefreshStore();

export type RefreshOptions = {
  /** The realm URL, e.g. `https://e.yildizskylab.com/realms/e-skylab`. */
  issuer: string;
  clientId: string;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  /** Defaults to one store for the whole server process. */
  store?: RefreshStore;
  /**
   * Refresh even while the access token has time left: the panel asks for
   * this when a page says the viewer lacks a role (PermissionGate), so a role
   * granted minutes ago shows without waiting for the token to run out.
   */
  force?: boolean;
};

async function requestTokens(
  refreshToken: string,
  { issuer, clientId, fetch, now }: Required<Omit<RefreshOptions, "store" | "force">>,
): Promise<Issued | null> {
  try {
    // A public client authenticates with its client_id alone: no secret in the
    // body and no Basic header.
    const response = await fetch(`${issuer}/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: refreshToken,
      }).toString(),
    });
    if (!response.ok) return null;
    return { tokens: (await response.json()) as TokenResponse, receivedAt: now() };
  } catch {
    return null;
  }
}

/**
 * Ends the person's Keycloak session from this server (the back channel,
 * OpenID Connect RP-initiated logout with the refresh token: Keycloak's
 * POST …/protocol/openid-connect/logout; the public client sends its
 * client_id alone), so the refresh token is dead at once, whatever the
 * browser does next (OWASP: invalidate the session on the server). The
 * browser's end_session redirect still follows, for Keycloak's own cookie.
 * True when Keycloak took it; a failure is one line without the token and
 * never stops the sign-out.
 */
export async function endKeycloakSession(
  refreshToken: string,
  {
    issuer,
    clientId,
    fetch = globalThis.fetch,
    log = console.warn,
  }: { issuer: string; clientId: string; fetch?: typeof globalThis.fetch; log?: (line: string) => void },
): Promise<boolean> {
  try {
    const response = await fetch(`${issuer}/protocol/openid-connect/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, refresh_token: refreshToken }).toString(),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return true;
    log(`SkyNotify: keycloak logout failed status=${response.status} error=${await oauthError(response)}`);
    return false;
  } catch (error) {
    log(`SkyNotify: keycloak logout failed status=0 error=${error instanceof Error ? error.name : "unknown"}`);
    return false;
  }
}

/**
 * Keycloak's end_session address (OpenID Connect RP-Initiated Logout 1.0) the
 * browser goes to on "Çıkış yap": client_id and the return to this site,
 * with id_token_hint when the session has one. A session Keycloak already
 * ended (back-channel logout) has none: with client_id alone and no
 * Keycloak session in the browser, Keycloak returns at once without its
 * confirmation screen; an id_token_hint of the ended session would make it
 * ask (a session other than the browser's).
 */
export function keycloakLogoutUrl({ issuer, clientId, returnTo, idToken }: { issuer: string; clientId: string; returnTo: string; idToken?: string }): string {
  const logout = new URL(`${issuer}/protocol/openid-connect/logout`);
  logout.searchParams.set("client_id", clientId);
  logout.searchParams.set("post_logout_redirect_uri", returnTo);
  if (idToken) logout.searchParams.set("id_token_hint", idToken);
  return logout.toString();
}

/** An OAuth error answer's `error` code (RFC 6749 §5.2), or "unknown": never the rest of the body. */
async function oauthError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body.error === "string" && /^[a-z_]{1,64}$/.test(body.error) ? body.error : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Returns the token unchanged while it has time left (unless `force`), and
 * otherwise trades the refresh token for a new one (shared with every read
 * that needs the same trade, see RefreshStore). The roles are read again from
 * the new access token, so a role granted or taken in Keycloak reaches the
 * panel with the next refresh.
 *
 * A refusal does not throw. While the access token is still valid the token
 * comes back unchanged — flagging it would log out someone whose token still
 * works — and the next read tries again. Once it has expired the token comes
 * back flagged and the panel offers a re-login. The flag does not stick
 * either: a later successful refresh clears it.
 */
export async function refreshIfExpiring(
  token: SessionToken,
  { issuer, clientId, fetch = globalThis.fetch, now = Date.now, store = processStore, force = false }: RefreshOptions,
): Promise<SessionToken> {
  if (!force && now() < token.expiresAt - EXPIRY_MARGIN_MS) return token;

  const issued = token.refreshToken
    ? await store.run(token.refreshToken, () => requestTokens(token.refreshToken!, { issuer, clientId, fetch, now }), now)
    : null;

  if (!issued) {
    return now() < token.expiresAt ? token : { ...token, error: REFRESH_ERROR };
  }

  const { tokens, receivedAt } = issued;
  return {
    ...token,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? token.refreshToken,
    idToken: tokens.id_token ?? token.idToken,
    expiresAt: receivedAt + (tokens.expires_in ?? DEFAULT_LIFETIME_S) * 1000,
    roles: clientRoles(tokens.access_token, clientId),
    subject: tokenSubject(tokens.access_token),
    error: undefined,
  };
}

/**
 * The token a forced refresh got for this same Keycloak session, or null: no
 * refresh token, a token already refused, a refresh Keycloak refused or did
 * not answer, or tokens of another session (`sid`) or person (`sub`). The
 * refreshRoles action writes the session cookie only with this. A refused
 * refresh writes nothing, so an action that answers after "Çıkış yap" (whose
 * back channel ended the Keycloak session) cannot put the old session back.
 */
export async function refreshedSession(token: SessionToken, options: RefreshOptions): Promise<SessionToken | null> {
  if (!token.refreshToken || token.error) return null;
  const next = await refreshIfExpiring(token, { ...options, force: true });
  if (next === token || next.error) return null;
  const [before, after] = [claims(token.accessToken), claims(next.accessToken)];
  return before.sub === after.sub && before.sid === after.sid ? next : null;
}


/** What /api/auth/session gives the browser. */
export type ExposedSession = {
  expires: string;
  user: { name?: string | null; email?: string | null };
  /** The Keycloak subject, which the API records as the author of what this person writes. */
  subject: string | null;
  /** Sent as the bearer token to the SkyNotify API. */
  accessToken: string;
  /** The `skynotify` client roles. */
  roles: string[];
  /** Set once Keycloak refused to refresh an expired token. */
  error?: typeof REFRESH_ERROR;
};

/**
 * The session Auth.js hands the browser, built field by field from the
 * cookie's token so nothing is exposed by accident: never the refresh token
 * or the ID token, which only the server needs.
 */
export function sessionFromToken(session: { expires: string }, token: SessionToken): ExposedSession {
  const exposed: ExposedSession = {
    expires: session.expires,
    user: { name: token.user?.name ?? null, email: token.user?.email ?? null },
    subject: token.subject ?? null,
    accessToken: token.accessToken,
    roles: token.roles ?? [],
  };
  if (token.error) exposed.error = token.error;
  return exposed;
}
