import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

/**
 * Account Center's headers (account-center next.config.ts), less what does
 * not fit here: no Cross-Origin-Resource-Policy, since mail clients load the
 * two logos in public/mail/ from other origins, and no
 * Strict-Transport-Security, which the edge is to send for every host.
 * X-Frame-Options keeps the console out of other sites' frames even while the
 * policy's frame-ancestors only reports (CSP_MODE).
 */
const securityHeaders = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** For the Forms handoff's way in: the window that opened it stays its opener (see headers()). */
const OPENER_KEPT = [{ key: "Cross-Origin-Opener-Policy", value: "unsafe-none" }];

const nextConfig: NextConfig = {
  // The image runs `node server.js` from the standalone output; every setting
  // that differs between sandbox and production is read from the process
  // environment at request time, so one image serves both.
  output: "standalone",
  // Names the build (release.yml passes the commit SHA as a Docker build
  // argument). A start-first deploy runs the old and the new task side by side
  // for a few seconds; a page from one that navigates or calls a Server Action
  // on the other then reloads in full instead of mixing two builds' chunks and
  // action IDs. Unset (local builds) Next.js behaves as before.
  deploymentId: process.env.SKYNOTIFY_BUILD_ID || undefined,
  poweredByHeader: false,
  // skylcn-ui's entry re-exports every component; import only the ones a page uses.
  experimental: { optimizePackageImports: ["@skylab-kulubu/skylcn-ui"] },
  // The workspace above this repo holds other lockfiles; pin the root so the
  // traced output has the same shape locally as in the image.
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  // `next dev` would otherwise write AGENTS.md and CLAUDE.md into the repo on every start.
  agentRules: false,
  async headers() {
    return [
      {
        // Every path but the render sandbox, which the editor frames and which
        // keeps its own headers below. The Content-Security-Policy is the
        // proxy's (src/proxy.ts): it needs a nonce per response.
        source: "/((?!render-sandbox/).*)",
        headers: securityHeaders,
      },
      {
        // The Mail template editor's render sandbox (src/lib/template-editor/
        // sandbox-frame.ts). The iframe that loads it is sandboxed already;
        // the CSP sandboxes the document itself too, so it has an opaque
        // origin even when opened or framed some other way.
        source: "/render-sandbox/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "sandbox allow-scripts" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      // Forms' "Yanıtlayanlara mail gönder" opens the send form in a window of
      // its own and hands it the respondents by postMessage to window.opener
      // (src/lib/forms-handoff.ts). Under same-origin the browser cuts a
      // cross-origin opener off at the first such response, for good, so the
      // handoff's way in keeps it: the form itself, and on the way to it
      // without a session, the sign-in page and Keycloak's way back. Only when
      // the address is a Forms handoff; the last matching header wins.
      {
        source: "/mail-tasks/create",
        has: [{ type: "query", key: "forms_handoff" }],
        headers: OPENER_KEPT,
      },
      {
        source: "/login",
        has: [{ type: "query", key: "callbackUrl", value: ".*forms_handoff.*" }],
        headers: OPENER_KEPT,
      },
      {
        // A redirect only (Auth.js): back to the address sign-in started from.
        source: "/api/auth/callback/:path*",
        headers: OPENER_KEPT,
      },
      {
        // Its scripts are named by a hash of their content.
        source: "/render-sandbox/:file((?:frame|worker)\\.[0-9a-f]{16}\\.js)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // The two logos sent mails show (emails/theme.tsx). Not named by their
        // content, so cached for a day rather than for ever. Only those two:
        // any other /mail/ path is a signed-in page a shared cache must not keep.
        source: "/mail/:file(skylab-(?:ink|lilac)\\.png)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
      {
        // Monaco, under the version it was copied from (scripts/build-editor-assets.ts).
        source: "/monaco/:version(\\d+\\.\\d+\\.\\d+)/vs/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

// Local development only (`next dev`). The club's edge does not let a page on
// http://localhost:3000 call its hosts cross-origin, so the browser calls this
// dev server on its own origin and the server forwards /sandbox-api/* to the
// sandbox API, never to production. Locally API_URL is
// http://localhost:3000/sandbox-api/api/skynotify/v1 (.env.example). `next build`
// never adds this rewrite, so the image forwards nothing.
const sandboxApi = {
  source: "/sandbox-api/:path*",
  destination: "https://sandbox-api.yildizskylab.com/:path*",
};

export default function config(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return nextConfig;
  const api = process.env.API_URL ?? "";
  if (/^https:\/\/([\w-]+\.)*yildizskylab\.com(\/|$)/.test(api)) {
    console.warn(
      `⚠ API_URL=${api}: the browser would call that host from http://localhost:3000, which the edge does not allow. Use http://localhost:3000/sandbox-api/api/skynotify/v1 (.env.example).`,
    );
  }
  return { ...nextConfig, rewrites: async () => [sandboxApi] };
}
