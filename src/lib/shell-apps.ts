// Copied from skymail-frontend src/lib/shell-apps.ts (da06b44, #29), as the
// design asks (hub notes/urun-gecisi-ve-profil-fotografi-2026-12-06.md): every
// console carries the same file; only SELF_APP differs.

/**
 * The club's app launcher and the person's photo, from core's
 * `GET /v1/users/me/shell` (one answer for every SKY LAB console, as
 * Microsoft 365's suite header gets one list for every app):
 *
 *   { "apps": [{ "id", "name", "description", "icon", "url" }, …],
 *     "profilePicture": { "url" } | null }
 *
 * `apps` holds only what the person may open, in the catalog's order
 * (core's config/shell-apps.json); `profilePicture` is their photo on the
 * media CDN, or null. The brand at the top left becomes a switcher with those
 * apps (skylcn-ui's SidebarBrand `consoles`), and the account button at the
 * top right shows the photo (skylcn-ui's Avatar `src`).
 *
 * Nothing here may break a page. Whenever core does not answer as above
 * (401 until the Keycloak client carries core's audience, 403, 5xx, a
 * timeout, a malformed body), the shell looks as it did before: no switcher,
 * initials instead of a photo.
 *
 * This module holds no server-only marker and no product setting but SELF_APP,
 * so the unit tests can load it and another console can copy it as is, with
 * shell-env.ts (where core and the photos are) beside it: the server side
 * (the token, the cache in use) is shell-apps-server.ts.
 */
import type { ClubConsole } from "@skylab-kulubu/skylcn-ui";
import { CircleUser, ClipboardList, Mail, Send, ShieldCheck, type LucideIcon } from "lucide-react";

/** One app the person may open, as core lists it. */
export type ShellApp = Readonly<{
  id: string;
  name: string;
  description?: string;
  /** A lucide icon's kebab-case name (`shield-check`); see ICONS. */
  icon?: string;
  url: string;
}>;

export type Shell = Readonly<{
  apps: readonly ShellApp[];
  /** The photo's address on the media CDN; null for initials. */
  pictureUrl: string | null;
}>;

/** What the shell shows when core could not be asked or did not answer: the plain brand and initials. */
export const NO_SHELL: Shell = { apps: [], pictureUrl: null };

/**
 * This console's own row. The only product setting in this file: another
 * console copying it changes this line alone. Its `url` is never followed
 * (the current app is ticked, not linked); "/" keeps it on this site.
 */
export const SELF_APP: ShellApp = { id: "notify", name: "Notify", description: "E-posta ve bildirim gönderimi", icon: "send", url: "/" };

/** The catalog's order (core config/shell-apps.json), to put this console's own row where it belongs. */
export const CATALOG_ORDER: readonly string[] = ["admin", "forms", "notify", "mail", "account"];

// Where core and the photos are: shell-env.ts (no icons, so src/proxy.ts can
// import it for the Content-Security-Policy without bundling lucide-react).
export { coreApiUrl, isSandboxRealm, profilePictureOrigin } from "./shell-env";

// ---------------------------------------------------------------------------
// Reading core's answer
// ---------------------------------------------------------------------------

const APP_ID = /^[a-z][a-z0-9-]{0,31}$/;

const text = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim() !== "" && value.length <= max ? value.trim() : undefined;

/** An https address, as a string; undefined for anything else (a `javascript:` link never reaches a menu). */
function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The shell in core's answer; null when the answer is not one (no `apps`
 * list). An app without an id, a name or an https address is left out, as is
 * a second app with the same id; so is a photo off `pictureOrigin`.
 */
export function shellFrom(body: unknown, pictureOrigin: string): Shell | null {
  if (!body || typeof body !== "object" || !Array.isArray((body as { apps?: unknown }).apps)) return null;
  const { apps, profilePicture } = body as { apps: unknown[]; profilePicture?: unknown };

  const seen = new Set<string>();
  const read: ShellApp[] = [];
  for (const raw of apps) {
    if (!raw || typeof raw !== "object") continue;
    const app = raw as Record<string, unknown>;
    const id = typeof app.id === "string" && APP_ID.test(app.id) ? app.id : undefined;
    const name = text(app.name, 64);
    const url = httpsUrl(app.url);
    if (!id || !name || !url || seen.has(id)) continue;
    seen.add(id);
    const description = text(app.description, 120);
    const icon = text(app.icon, 64);
    read.push({ id, name, url, ...(description ? { description } : {}), ...(icon ? { icon } : {}) });
  }

  const picture = profilePicture && typeof profilePicture === "object" ? httpsUrl((profilePicture as { url?: unknown }).url) : undefined;
  return { apps: read, pictureUrl: picture && new URL(picture).origin === pictureOrigin ? picture : null };
}

/** How long core may take before the shell gives up on it; the page waits for it. */
export const SHELL_TIMEOUT_MS = 2_000;

/**
 * `GET <base>/v1/users/me/shell` with the person's access token; null on any
 * failure. It never throws, and it writes nothing to the log: no person, no
 * token, no address.
 */
export async function fetchShell(
  base: string,
  accessToken: string,
  pictureOrigin: string,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
  timeoutMs: number = SHELL_TIMEOUT_MS,
): Promise<Shell | null> {
  try {
    const response = await fetchImpl(`${base}/v1/users/me/shell`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status !== 200) return null;
    return shellFrom(await response.json(), pictureOrigin);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The cache: one question to core per person a minute
// ---------------------------------------------------------------------------

/** How long a person's shell is reused (core sends `Cache-Control: private, max-age=60`). */
export const SHELL_TTL_MS = 60_000;
/** How long a failure is reused: core may be back soon, but a hung core costs one wait, not one per page. */
export const SHELL_FAILURE_TTL_MS = 10_000;
/** The most people held at once; past it the oldest go first. */
export const SHELL_CACHE_MAX = 1_000;

export type ShellCache = { get(key: string, load: () => Promise<Shell | null>): Promise<Shell | null> };

/**
 * A process-wide cache by Keycloak subject. It holds the question's promise,
 * so pages asked for at once by one person share one call; a failure is held
 * for `failureTtl` only.
 */
export function shellCache({
  now = Date.now,
  ttl = SHELL_TTL_MS,
  failureTtl = SHELL_FAILURE_TTL_MS,
  max = SHELL_CACHE_MAX,
}: { now?: () => number; ttl?: number; failureTtl?: number; max?: number } = {}): ShellCache {
  const entries = new Map<string, { expires: number; value: Promise<Shell | null> }>();
  return {
    get(key, load) {
      const at = now();
      const held = entries.get(key);
      if (held && held.expires > at) return held.value;
      entries.delete(key);
      if (entries.size >= max) {
        for (const [k, entry] of entries) if (entry.expires <= at) entries.delete(k);
        // A Map keeps insertion order: the first key is the oldest.
        while (entries.size >= max) entries.delete(entries.keys().next().value!);
      }
      const value = load().catch(() => null);
      const entry = { expires: at + ttl, value };
      entries.set(key, entry);
      void value.then((shell) => {
        if (shell === null) entry.expires = Math.min(entry.expires, now() + failureTtl);
      });
      return value;
    },
  };
}

// ---------------------------------------------------------------------------
// Drawing it
// ---------------------------------------------------------------------------

const rank = (id: string) => {
  const at = CATALOG_ORDER.indexOf(id);
  return at === -1 ? CATALOG_ORDER.length : at;
};

/**
 * The switcher's rows: core's apps with this console's own row among them
 * (in its catalog place when core left it out). Empty when only this console
 * is left: the brand then stays a plain link, as before.
 */
export function launcherApps(apps: readonly ShellApp[], self: ShellApp = SELF_APP): ShellApp[] {
  if (apps.some((app) => app.id === self.id)) return apps.length > 1 ? [...apps] : [];
  const at = apps.findIndex((app) => rank(app.id) > rank(self.id));
  const rows = at === -1 ? [...apps, self] : [...apps.slice(0, at), self, ...apps.slice(at)];
  return rows.length > 1 ? rows : [];
}

/** core's icon names → lucide icons. An unknown name gets none: skylcn-ui draws the name's first letter. */
export const ICONS: Readonly<Record<string, LucideIcon>> = {
  "shield-check": ShieldCheck,
  "clipboard-list": ClipboardList,
  send: Send,
  mail: Mail,
  "circle-user": CircleUser,
};

/** The rows as skylcn-ui's SidebarBrand takes them (`consoles`). */
export function clubConsoles(apps: readonly ShellApp[]): ClubConsole[] {
  return apps.map((app) => ({
    id: app.id,
    label: app.name,
    href: app.url,
    ...(app.description ? { description: app.description } : {}),
    ...(app.icon && ICONS[app.icon] ? { icon: ICONS[app.icon] } : {}),
  }));
}
