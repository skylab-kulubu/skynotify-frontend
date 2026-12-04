import type { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { quietSessionWrites } from "@/lib/auth/quiet-session-writes";

type Handler = (request: NextRequest) => Promise<Response>;

/**
 * Auth.js's routes. /api/auth/session, which the browser reads for its access
 * token (getSession: the API client, the role check, the send form), lies
 * outside the proxy's matcher; its answer keeps the proxy's rule: a
 * background read writes the session cookie only when the session changed
 * (src/lib/auth/quiet-session-writes.ts).
 */
function quietSession(handler: Handler): Handler {
  return async (request) => {
    const response = await handler(request);
    return request.nextUrl.pathname === "/api/auth/session" ? quietSessionWrites(request, response) : response;
  };
}

export const GET = quietSession(handlers.GET);
export const POST = quietSession(handlers.POST);
