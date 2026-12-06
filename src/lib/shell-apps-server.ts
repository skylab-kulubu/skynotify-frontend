import "server-only";
import { cache } from "react";
import { coreApiUrl, fetchShell, NO_SHELL, profilePictureOrigin, shellCache, type Shell } from "@/lib/shell-apps";

// After skymail-frontend src/lib/shell-apps-server.ts (#29). The token is the
// session's as the layout's auth() hands it: refreshed when it was about to
// run out, and absent once the session ended (src/auth.ts).

/** One per server process: core is asked at most once a minute per person (shell-apps.ts). */
const shells = shellCache();

/**
 * The person's app launcher and photo for the console's shell, from core's
 * `GET /v1/users/me/shell` (shell-apps.ts) with the session's access token,
 * asked from the server. Read once per request; NO_SHELL (the configured
 * consoles and initials, as before) whenever there is no token or core does
 * not answer (401 until the skynotify client's token carries core's
 * audience). It never throws.
 */
export const loadShell = cache(async (accessToken: string | undefined, subject: string | null | undefined): Promise<Shell> => {
  try {
    if (!accessToken) return NO_SHELL;
    const load = () => fetchShell(coreApiUrl(), accessToken, profilePictureOrigin());
    // Without a subject there is no key to hold the answer under: ask, never share.
    const shell = subject ? await shells.get(subject, load) : await load();
    return shell ?? NO_SHELL;
  } catch {
    return NO_SHELL;
  }
});
