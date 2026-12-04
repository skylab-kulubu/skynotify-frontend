/**
 * Who writes the session cookie (src/lib/auth/session-cookie-writes.ts). A
 * background answer — a session read (getSession, as the API client does),
 * a link's prefetch, the role check's server action (refreshRoles) — that
 * left before "Çıkış yap" or an account change and arrives after it puts no
 * session back. A page the person opens still
 * slides the cookie's expiry, and a background answer whose session changed
 * still writes it. Every session here is Keycloak-sized, so its cookie comes
 * in parts, as a real one does.
 */
import type { BrowserContext, Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BASE_URL } from "./fixtures/env";
import type { MockSkyNotify } from "./fixtures/mock-api";
import { APPROVER, SESSION_COOKIE, VIEWER, sessionIn, sessionParts } from "./fixtures/session";

const PARTS = [`${SESSION_COOKIE}.0`, `${SESSION_COOKIE}.1`];

/** The header that marks the request a test holds, so the page's own reads are left alone. */
const HOLD = "x-e2e-hold";

/**
 * Holds the answer to the request at `path` that carries HOLD: it reaches the
 * server at once, with the cookies of that moment, and the browser only on
 * `release` — a request that left before a change and answers after it.
 */
async function holdAnswer(page: Page, path: string) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let reached!: () => void;
  const atServer = new Promise<void>((resolve) => (reached = resolve));
  const held = (request: Request) => new URL(request.url()).pathname === path && request.headers()[HOLD] === "1";
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (!held(route.request())) return route.fallback();
      const response = await route.fetch();
      reached();
      await released;
      await route.fulfill({ response });
    },
  );
  return { atServer, release };
}

test("a session read that answers after Çıkış yap in another tab puts no session back", async ({ context, page, skynotify, signIn }) => {
  await signIn("sender", { keycloakSized: true });
  expect(sessionParts(await context.cookies()).map((cookie) => cookie.name)).toEqual(PARTS);
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Hesap:/ })).toBeVisible();

  // This tab reads its session...
  const read = await holdAnswer(page, "/api/auth/session");
  const reading = page.evaluate((hold) => fetch("/api/auth/session", { headers: { [hold]: "1" } }).then((response) => response.status), HOLD);
  await read.atServer;

  // ...and before the answer arrives, the person signs out in another tab.
  await signOutInAnotherTab(context, skynotify);

  read.release();
  expect(await reading).toBe(200);
  expect(sessionParts(await context.cookies())).toEqual([]);
});

/** Signs out in a tab of its own, as the person would in another tab, and waits for the session cookie to go. */
async function signOutInAnotherTab(context: BrowserContext, skynotify: MockSkyNotify) {
  const other = await context.newPage();
  await other.route((url) => !url.href.startsWith(E2E_BASE_URL) && /^https?:/.test(url.protocol), (route) => route.abort());
  await skynotify.attach(other);
  await other.goto("/");
  await other.getByRole("button", { name: /^Hesap:/ }).click();
  // The sign-out ends at Keycloak, which the tests' browser never reaches.
  const leaving = other.waitForRequest((request) => request.url().startsWith("https://keycloak.e2e.invalid/"));
  await other.getByRole("menuitem", { name: "Çıkış yap" }).click();
  await leaving;
  await expect.poll(async () => sessionParts(await context.cookies())).toEqual([]);
}

test("a role check that answers after Çıkış yap in another tab puts no session back", async ({ context, page, skynotify, signIn }) => {
  await signIn("reader", { keycloakSized: true });
  // The page needs a role the reader lacks: before saying no it has the token
  // refreshed (refreshRoles, a server action). Keycloak never answers here, as
  // it refuses a session "Çıkış yap" ended.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let reached!: () => void;
  const atServer = new Promise<void>((resolve) => (reached = resolve));
  await page.route(
    (url) => url.pathname === "/templates/create",
    async (route) => {
      if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.fallback();
      const response = await route.fetch();
      reached();
      await released;
      await route.fulfill({ response });
    },
  );
  await page.goto("/templates/create");
  await atServer;

  await signOutInAnotherTab(context, skynotify);

  release();
  await expect(page.getByText("Bu sayfayı görme yetkin yok")).toBeVisible();
  expect(sessionParts(await context.cookies())).toEqual([]);
});

test("a prefetch that answers after someone else signed in keeps their session", async ({ context, page, skynotify, signIn }) => {
  void skynotify;
  await signIn("sender", { keycloakSized: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Hesap:/ })).toBeVisible();

  // A link's prefetch, through the proxy...
  const prefetch = await holdAnswer(page, "/templates");
  const prefetching = page.evaluate(
    (hold) => fetch("/templates", { headers: { RSC: "1", "Next-Router-Prefetch": "1", [hold]: "1" } }).then((response) => response.status),
    HOLD,
  );
  await prefetch.atServer;

  // ...and before its answer arrives, someone else signs in on this browser.
  await context.clearCookies();
  await signIn("approver", { keycloakSized: true });

  prefetch.release();
  expect(await prefetching).toBe(200);
  const cookies = await context.cookies();
  expect(sessionParts(cookies).map((cookie) => cookie.name)).toEqual(PARTS);
  expect((await sessionIn(cookies))?.subject).toBe(APPROVER.sub);
});

test("a page still slides the session's expiry; a session read that changed nothing writes no cookie", async ({ context, page, skynotify, signIn }) => {
  void skynotify;
  await signIn("sender", { keycloakSized: true });
  // As minted, the parts have no expiry of their own.
  expect(sessionParts(await context.cookies()).map((cookie) => cookie.expires)).toEqual([-1, -1]);

  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Hesap:/ })).toBeVisible();
  // The page's answer wrote the session again, with Auth.js's 30 days.
  const slid = sessionParts(await context.cookies());
  expect(slid.map((cookie) => cookie.name)).toEqual(PARTS);
  for (const cookie of slid) expect(cookie.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 24 * 3600);
  expect((await sessionIn(slid))?.subject).toBe(VIEWER.sub);

  const answer = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/session");
  await page.evaluate(() => fetch("/api/auth/session").then((response) => response.json()));
  const written = (await (await answer).headerValues("set-cookie")).filter((line) => line.startsWith(SESSION_COOKIE));
  expect(written).toEqual([]);
  expect((await sessionIn(await context.cookies()))?.subject).toBe(VIEWER.sub);
});

test("a session read whose session changed still writes it: a refused refresh", async ({ context, page, signIn }) => {
  await signIn("sender", { keycloakSized: true, expired: true });
  // A page of this origin the proxy leaves alone: the session read below is the first to see the expired token.
  await page.goto("/api/health");
  expect((await sessionIn(await context.cookies()))?.error).toBeUndefined();

  await page.evaluate(() => fetch("/api/auth/session").then((response) => response.json()));
  // Keycloak (never reached here) refused the refresh: the session changed, and the answer wrote it.
  const session = await sessionIn(await context.cookies());
  expect(session?.error).toBe("RefreshAccessTokenError");
  expect(session?.subject).toBe(VIEWER.sub);
});
