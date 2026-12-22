/**
 * The page that stands in for the club's admin panel (module/test/panel) with
 * the built module in it, answered from the files: no server runs. Build both
 * first: `cd module && yarn build && yarn build:panel`.
 */
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { E2E_BASE_URL } from "./env";
import { accessToken, personOf, type Profile } from "./session";

/** Where the panel has the module (module/test/panel/main.tsx). */
export const PANEL_PREFIX = "/notify";

const MODULE = join(import.meta.dirname, "../../../module");
const TYPES: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

export async function servePanel(page: Page) {
  await page.route(`${E2E_BASE_URL}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const file = [join(MODULE, "dist/public", pathname), join(MODULE, "dist", pathname), join(MODULE, "dist-test", pathname)].find(
      (candidate) => extname(candidate) in TYPES && existsSync(candidate),
    );
    if (file) return route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] });
    // Every page of the module is the panel's one document
    if (route.request().resourceType() === "document") {
      return route.fulfill({ body: readFileSync(join(MODULE, "dist-test/index.html")), contentType: "text/html" });
    }
    return route.fulfill({ status: 404 });
  });
}

/** The panel's server knows who is signed in and puts their token on the module's calls; the page here is told instead. */
export async function signInToPanel(context: BrowserContext, profile: Profile) {
  const { sub, name } = personOf(profile);
  await context.addInitScript((signedIn) => Object.assign(window, { signedIn }), { user: { id: sub, name }, token: accessToken(profile) });
}
