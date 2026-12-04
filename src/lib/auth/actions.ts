"use server";

import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getToken } from "next-auth/jwt";
import { signIn, signOut, updateSession } from "@/auth";
import { safeCallbackPath } from "@/lib/auth/redirect";
import { liveSessionToken } from "@/lib/auth/backchannel-logout";
import { endKeycloakSession, keycloakLogoutUrl, refreshedSession, type SessionToken } from "@/lib/auth/session-token";
import { keycloakSettings } from "@/lib/runtime-config";

/** Sends the browser to Keycloak's login, coming back to `callbackUrl`. */
export async function signInWithKeycloak(formData: FormData): Promise<void> {
  await signIn("keycloak", { redirectTo: safeCallbackPath(formData.get("callbackUrl")) });
}

/** The session token this request's cookie holds (whole or in parts), or null. */
async function requestToken(): Promise<Partial<SessionToken> | null> {
  const cookieStore = await cookies();
  const secureCookie = cookieStore
    .getAll()
    .some((cookie) => cookie.name.startsWith("__Secure-authjs.session-token"));
  return (await getToken({
    req: { headers: await headers() },
    secret: process.env.AUTH_SECRET,
    secureCookie,
  })) as Partial<SessionToken> | null;
}

/**
 * Refreshes the access token now and answers with the `skynotify` roles it
 * carries, or null when there is no session or Keycloak refused the refresh
 * (the roles the page already has stay then). The new token goes into the
 * session cookie, so the API calls that follow carry it too.
 *
 * Only a refresh Keycloak gave this request's own session is written
 * (refreshedSession): a refused one, or no session at all, writes nothing.
 * Auth.js's update would otherwise write the session it read back, and an
 * action that answers after "Çıkış yap" would put the old session back.
 */
export async function refreshRoles(): Promise<string[] | null> {
  try {
    const token = await requestToken();
    const { issuer, clientId } = keycloakSettings();
    if (!token?.accessToken || !(await refreshedSession(token as SessionToken, { issuer, clientId }))) return null;
    // Auth.js's update writes it: its jwt callback's forced refresh gets this
    // same result from the refresh store (session-token.ts), keyed by the
    // refresh token it spent, without going to Keycloak again (pinned in
    // session-token.test.ts: a realm that revokes used refresh tokens would
    // refuse a second trade).
    const session = await updateSession({});
    if (!session || session.error || !Array.isArray(session.roles)) return null;
    return session.roles;
  } catch {
    return null;
  }
}

async function appOrigin(): Promise<string> {
  const configured = process.env.AUTH_URL?.trim();
  if (configured) return new URL(configured).origin;
  const incoming = await headers();
  const host = incoming.get("x-forwarded-host") ?? incoming.get("host") ?? "localhost:3000";
  const protocol = incoming.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}

/**
 * Ends both sessions: Keycloak's from this server (the back channel, with
 * the refresh token), Auth.js's cookie here, then the browser goes through
 * Keycloak's end_session for its single sign-on cookie, which would
 * otherwise sign the next "Giriş yap" straight back in as the same person.
 * Keycloak returns to this site's origin — the address the Refine app
 * already used — so no new logout address is needed.
 */
export async function signOutOfKeycloak(): Promise<void> {
  // null when Keycloak already ended the session (back-channel logout): no
  // refresh token to spend, no id_token_hint (keycloakLogoutUrl).
  const token = await liveSessionToken(await requestToken(), { refresh: null });

  const { issuer, clientId } = keycloakSettings();
  // Keycloak's session ends on the server first: its refresh token is dead whatever the browser does next.
  if (token?.refreshToken) await endKeycloakSession(token.refreshToken, { issuer, clientId });
  await signOut({ redirect: false });
  redirect(keycloakLogoutUrl({ issuer, clientId, returnTo: await appOrigin(), idToken: token?.idToken }));
}
