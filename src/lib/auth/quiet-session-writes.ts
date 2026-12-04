/**
 * The rule of src/lib/auth/session-cookie-writes.ts applied to a response:
 * the proxy's (src/proxy.ts) and /api/auth/session's
 * (src/app/api/auth/[...nextauth]/route.ts), which the proxy's matcher leaves
 * out and the browser reads for its access token (getSession).
 */
import type { NextRequest } from "next/server";
import { decode } from "next-auth/jwt";
import { isDocumentRequest, keptSetCookies, type SessionFingerprint } from "@/lib/auth/session-cookie-writes";

/**
 * Auth.js's session cookie under its own names (src/auth.ts sets none):
 * `__Secure-` when it serves https. Both are judged, each read with its own
 * name; a response writes one of them.
 */
export const SESSION_COOKIE_NAMES = ["__Secure-authjs.session-token", "authjs.session-token"] as const;

/** The session a session cookie's value holds, as much of it as tells two apart; null when it cannot be read. */
async function readSession(value: string, name: string): Promise<SessionFingerprint | null> {
  try {
    const token = await decode({ token: value, secret: process.env.AUTH_SECRET ?? "", salt: name });
    return token ? { accessToken: token.accessToken, refreshToken: token.refreshToken, error: token.error } : null;
  } catch {
    return null;
  }
}

/**
 * A background request's answer (a prefetch, a server action, an RSC fetch,
 * a session read) writes the session cookie only when the session changed
 * (src/lib/auth/session-cookie-writes.ts): one that answers after "Çıkış yap"
 * must not put the old session back.
 */
export async function quietSessionWrites(request: NextRequest, response: Response): Promise<Response> {
  if (isDocumentRequest(request.headers)) return response;
  const lines = response.headers.getSetCookie();
  if (lines.length === 0) return response;
  let kept = lines;
  for (const name of SESSION_COOKIE_NAMES) {
    kept = await keptSetCookies(kept, name, request.cookies.getAll(), (value) => readSession(value, name));
  }
  if (kept.length === lines.length) return response;
  try {
    response.headers.delete("set-cookie");
    for (const line of kept) response.headers.append("set-cookie", line);
    return response;
  } catch {
    // A response whose headers cannot change (Response.redirect): the same answer, made again.
    const headers = new Headers(response.headers);
    headers.delete("set-cookie");
    for (const line of kept) headers.append("set-cookie", line);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}
