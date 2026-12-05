/**
 * Whether this server talks to the sandbox, read from the SkyNotify API address
 * as the admin panel reads its core address (core-frontend
 * src/lib/environment.ts): sandbox-api.… in the sandbox, and locally `yarn
 * dev` forwards /sandbox-api/*. The image is the same for both; the address
 * comes from API_URL at runtime (src/lib/runtime-config.ts).
 */
export function isSandbox(apiUrl: string): boolean {
  try {
    const url = new URL(apiUrl);
    return /^sandbox[-.]/.test(url.hostname) || url.pathname.startsWith("/sandbox-api");
  } catch {
    return false;
  }
}

/** The other consoles' and the account center's addresses in each environment. */
const LINKS = {
  production: {
    admin: "https://admin.yildizskylab.com",
    forms: "https://forms.yildizskylab.com/admin",
    account: "https://my.yildizskylab.com",
  },
  sandbox: {
    admin: "https://sandbox-admin.yildizskylab.com",
    forms: "https://sandbox-forms.yildizskylab.com/admin",
    account: "https://sandbox-my.yildizskylab.com",
  },
} as const;

/**
 * Where the club switcher and the user menu lead when ADMIN_URL,
 * FORMS_ADMIN_URL or ACCOUNT_URL is not set: the environment's own
 * addresses, so a sandbox console never sends anyone to production.
 */
export function defaultLinks(apiUrl: string): { admin: string; forms: string; account: string } {
  return isSandbox(apiUrl) ? LINKS.sandbox : LINKS.production;
}
