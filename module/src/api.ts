import type { PanelContext } from '@skylab-kulubu/panel-modul';
import type { Access } from '@/lib/access';
import { createApiClient, type ApiClient } from '@/lib/api/client';

type Bff = PanelContext['bff'];

/**
 * SkyNotify's own HTTP client over the panel's server. The module has no token: the client is told
 * there is a session, and `ctx.bff` drops the Authorization header it writes. The panel's server
 * puts the real one on the call.
 */
export function panelApi(bff: Bff): ApiClient {
  return createApiClient({
    baseUrl: '/v1',
    getSession: async () => ({ accessToken: 'panel' }),
    fetch: (path, init) => bff(String(path), init),
  });
}

const known = new WeakMap<Bff, Promise<Access>>();

/**
 * What the person may do in SkyNotify (`GET /v1/me/access`): named permissions, never roles. The
 * menu and the pages ask once between them; `again` asks anew, and so does the next call after one
 * that failed.
 */
export function fetchAccess(bff: Bff, { again = false }: { again?: boolean } = {}): Promise<Access> {
  const held = known.get(bff);
  if (held && !again) return held;
  const asked = readAccess(bff);
  known.set(bff, asked);
  asked.catch(() => {
    if (known.get(bff) === asked) known.delete(bff);
  });
  return asked;
}

async function readAccess(bff: Bff): Promise<Access> {
  const access = await panelApi(bff).get<Access>('/me/access');
  // Without this answer nobody can be told what they may open: the panel offers to try again
  if (!access || typeof access.can !== 'object') throw new TypeError('me/access: no permissions in the answer');
  return access;
}
