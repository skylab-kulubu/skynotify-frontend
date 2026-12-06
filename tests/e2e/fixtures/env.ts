/**
 * The browser tests' own server: a production build on its own port, with an
 * environment that reaches nothing real. Keycloak is never called (sessions
 * are minted, see session.ts) and the SkyNotify API lives only in the browser,
 * answered at the network layer by mock-api.ts, on the panel's own origin so
 * no CORS preflight stands between a request and the mock.
 */
// E2E_PORT lets two checkouts run their suites at once without one reusing
// the other's server.
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3013);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_API_URL = `${E2E_BASE_URL}/e2e-api/v1`;

/** core's GET /v1/users/me/shell for the panel's server (fake-core.mjs); never the real core. */
export const E2E_CORE_PORT = E2E_PORT + 1;
export const E2E_CORE_URL = `http://127.0.0.1:${E2E_CORE_PORT}`;
/** Where the fake core's photos are; the browser reaches it only when a test serves it. */
export const E2E_PICTURE_ORIGIN = "https://cdn.example.test";

/** Encrypts the test sessions only; never used anywhere else. */
export const E2E_AUTH_SECRET = "skynotify-e2e-only-throwaway-secret-0123456789";

export const E2E_SERVER_ENV: Record<string, string> = {
  AUTH_SECRET: E2E_AUTH_SECRET,
  AUTH_URL: E2E_BASE_URL,
  KEYCLOAK_ISSUER: "https://keycloak.e2e.invalid/realms/e2e",
  KEYCLOAK_CLIENT_ID: "skynotify",
  API_URL: E2E_API_URL,
  CORE_API_URL: E2E_CORE_URL,
  PROFILE_PICTURE_ORIGIN: E2E_PICTURE_ORIGIN,
  NEXT_TELEMETRY_DISABLED: "1",
  // Every browser test runs under the blocking policy, not the reporting one
  // production starts with (src/lib/content-security-policy.ts).
  CSP_MODE: "enforce",
};
