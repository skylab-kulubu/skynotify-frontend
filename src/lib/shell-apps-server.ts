import "server-only";
import { cookies, headers } from "next/headers";
import { getToken } from "next-auth/jwt";
import { cache } from "react";
import type { SessionToken } from "@/lib/auth/session-token";
import { coreApiUrl, fetchShell, NO_SHELL, profilePictureOrigin, shellCache, type Shell } from "@/lib/shell-apps";

// After skymail-frontend src/lib/shell-apps-server.ts (#29); the session token
// is read as src/lib/auth/actions.ts reads it (the cookie, whole or in parts).

/** One per server process: core is asked at most once a minute per person (shell-apps.ts). */
const shells = shellCache();

/** The session token this request's cookie holds, or null. */
async function sessionToken(): Promise<Partial<SessionToken> & { error?: unknown } | null> {
  const cookieStore = await cookies();
  const secureCookie = cookieStore.getAll().some((cookie) => cookie.name.startsWith("__Secure-authjs.session-token"));
  return (await getToken({ req: { headers: await headers() }, secret: process.env.AUTH_SECRET, secureCookie })) as
    | (Partial<SessionToken> & { error?: unknown })
    | null;
}

/**
 * The person's app launcher and photo for the console's shell, from core's
 * `GET /v1/users/me/shell` (shell-apps.ts) with the session's access token,
 * which the browser never sees. Read once per request; NO_SHELL (the plain
 * brand and initials) whenever there is no live token or core does not answer
 * (401 until the skynotify client's token carries core's audience). It never
 * throws.
 */
export const loadShell = cache(async (): Promise<Shell> => {
  try {
    const token = await sessionToken();
    const accessToken = token && !token.error ? token.accessToken : undefined;
    if (!accessToken) return NO_SHELL;
    const load = () => fetchShell(coreApiUrl(), accessToken, profilePictureOrigin());
    // Without a subject there is no key to hold the answer under: ask, never share.
    const shell = token?.subject ? await shells.get(token.subject, load) : await load();
    return shell ?? NO_SHELL;
  } catch {
    return NO_SHELL;
  }
});
