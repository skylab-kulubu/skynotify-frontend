// Copied from skymail-frontend src/lib/shell-env.ts (da06b44, #29) with shell-apps.ts.
/**
 * Where core and the photos are, for the app launcher and the photo
 * (shell-apps.ts). Its own module, without icons or React, so server code
 * can read it without bundling lucide-react. Read at request time: one image
 * serves sandbox and production.
 */

const PRODUCTION = { core: "https://api.yildizskylab.com", pictures: "https://cdn.yildizskylab.com" } as const;
const SANDBOX = { core: "https://sandbox-api.yildizskylab.com", pictures: "https://sandbox-cdn.yildizskylab.com" } as const;

type Env = Readonly<Record<string, string | undefined>>;

/** The origin of an absolute http(s) URL; null for anything else. */
function httpOrigin(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Whether the Keycloak realm (KEYCLOAK_ISSUER, `…/realms/<name>`) is the sandbox's. */
export function isSandboxRealm(issuer: string | undefined): boolean {
  return /\/realms\/e-skylab-sandbox\/*$/.test(issuer?.trim() ?? "");
}

const environment = (env: Env) => (isSandboxRealm(env.KEYCLOAK_ISSUER) ? SANDBOX : PRODUCTION);

/**
 * core's base: CORE_API_URL when it is an absolute http(s) address, else the
 * environment's public API, told from the realm (the sandbox realm → sandbox).
 */
export function coreApiUrl(env: Env = process.env): string {
  const value = env.CORE_API_URL?.trim();
  return value && httpOrigin(value) ? value.replace(/\/+$/, "") : environment(env).core;
}

/**
 * The one origin photos may load from: PROFILE_PICTURE_ORIGIN when it is an
 * http(s) address, else the environment's media CDN (core's public media
 * base, CDN_BASE). shellFrom keeps a photo from this origin alone; a photo
 * anywhere else is not shown and the initials stand in. The
 * Content-Security-Policy does not narrow it: its img-src allows any https
 * address (content-security-policy.ts).
 */
export function profilePictureOrigin(env: Env = process.env): string {
  return httpOrigin(env.PROFILE_PICTURE_ORIGIN) ?? environment(env).pictures;
}
