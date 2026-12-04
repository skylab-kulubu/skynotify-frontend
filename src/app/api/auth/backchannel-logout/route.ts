/**
 * Keycloak's back-channel logout (OpenID Connect Back-Channel Logout 1.0):
 * the `skynotify` client's backchannel.logout.url. Keycloak POSTs a logout
 * token here when a person's session ends elsewhere; SkyNotify's cookie for that
 * session stops working at once (src/lib/auth/backchannel-logout.ts).
 *
 * It is a static segment beside Auth.js's [...nextauth], which it takes
 * precedence over, and src/proxy.ts lets /api/auth/ through without a session
 * or a Content-Security-Policy: the caller is Keycloak's server, not a browser.
 */
import { handleBackchannelLogout } from "@/lib/auth/backchannel-logout";
import { keycloakSettings } from "@/lib/runtime-config";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const { issuer, clientId } = keycloakSettings();
  return handleBackchannelLogout(request, { issuer, clientId });
}
