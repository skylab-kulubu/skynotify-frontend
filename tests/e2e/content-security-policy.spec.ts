/**
 * The console's Content-Security-Policy (src/lib/content-security-policy.ts),
 * enforced here (CSP_MODE=enforce in fixtures/env.ts) so that every browser
 * test runs under the blocking policy. The page that loads the most, the
 * template editor, is editor-policy.spec.ts's.
 */
import { expect, test } from "./fixtures";

test("a console page carries the policy, and every inline script the nonce", async ({ page, signIn }) => {
  await signIn("writer");
  const response = await page.goto("/mail-tasks");
  const headers = response!.headers();
  const policy = headers["content-security-policy"];
  expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(policy).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy-report-only"]).toBeUndefined();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");

  const nonce = /'nonce-([^']+)'/.exec(policy)![1];
  const inline = await page.evaluate(() =>
    [...document.querySelectorAll("script:not([src])")].map((script) => (script as HTMLScriptElement).nonce),
  );
  expect(inline.length).toBeGreaterThan(0);
  expect(inline.every((value) => value === nonce)).toBe(true);
  // The theme scripts ran: data-theme is set before React.
  await expect(page.locator("html")).toHaveAttribute("data-theme", /.+/);
});

test("each response has a nonce of its own", async ({ page, signIn }) => {
  await signIn("writer");
  const first = (await page.goto("/mail-tasks"))!.headers()["content-security-policy"];
  const second = (await page.goto("/mail-tasks"))!.headers()["content-security-policy"];
  expect(first).not.toBe(second);
});
