import type { PanelContext } from '@skylab-kulubu/panel-modul';
import { createApiClient, type ApiClient } from '@/lib/api/client';

/**
 * SkyNotify's own HTTP client over the panel's server. The module has no token: the client is told
 * there is a session, and `ctx.bff` drops the Authorization header it writes. The panel's server
 * puts the real one on the call.
 */
export function panelApi(ctx: PanelContext): ApiClient {
  return createApiClient({
    baseUrl: '/v1',
    getSession: async () => ({ accessToken: 'panel' }),
    fetch: (path, init) => ctx.bff(String(path), init),
  });
}

/** What the person may do in SkyNotify (`GET /v1/me/access`): named permissions, never roles. */
export type Access = Readonly<{ entry: 'roles' | 'team_seat' | 'none'; can: Readonly<Record<string, boolean>> }>;

export async function fetchAccess(ctx: PanelContext): Promise<Access> {
  const access = await panelApi(ctx).get<Access>('/me/access');
  // Without this answer nobody can be told what they may open: the panel offers to try again
  if (!access || typeof access.can !== 'object') throw new TypeError('me/access: no permissions in the answer');
  return access;
}
