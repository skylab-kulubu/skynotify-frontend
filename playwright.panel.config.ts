import { defineConfig } from "@playwright/test";
import site from "./playwright.config";

/**
 * The site's own browser tests, on the module the club's admin panel loads
 * (module/): the screens are the same files, so what they do is held to the
 * same tests in both places. A file is here once every page it opens is in the
 * module; those of the site's shell, session and server never are.
 *
 * `cd module && yarn build && yarn build:panel`, then `yarn test:e2e:panel`.
 */
export default defineConfig<{ place: "site" | "panel" }>({
  ...site,
  testMatch: [
    "content-views.spec.ts",
    "link-names.spec.ts",
    "mailing-lists.spec.ts",
    "person-history.spec.ts",
    "recipient-mail.spec.ts",
    "retry-failed.spec.ts",
    "send-detail.spec.ts",
    "send-history.spec.ts",
    "send-list.spec.ts",
    "sender-paused.spec.ts",
    "sent-content.spec.ts",
    "soft-bounces.spec.ts",
    "suppressions.spec.ts",
    "tracking-report.spec.ts",
  ],
  // The files are answered by the tests themselves (tests/e2e/fixtures/panel.ts)
  webServer: undefined,
  outputDir: "test-results/panel",
  use: { ...site.use, place: "panel" },
});
