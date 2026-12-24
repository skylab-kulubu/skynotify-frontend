/**
 * The tests' axe (fixtures/axe.ts) judges a page at rest: text that fades in
 * is measured where it settles, not on its way, and what never settles (a
 * scene's drawing) does not hold it up.
 */
import { expect, test } from "./fixtures";
import AxeBuilder from "./fixtures/axe";

const page = (row: string, extra = "") => `<!doctype html><html lang="tr"><title>Deneme</title><style>
  body { background: #f6f4f1; font: 11px sans-serif; }
  p { color: #57524c; animation: ${row}; }
  @keyframes rise { from { opacity: 0; } }
  @keyframes skylcn-scene-turn { to { rotate: 360deg; } }
</style><p>Gönderimi aç</p>${extra}</html>`;

test("text on its way in is measured once it is there", async ({ page: tab }) => {
  // Longer than axe takes: measured on the way, its contrast would be too low.
  await tab.setContent(page("rise 2s 1s linear backwards"));
  await expect(tab.getByText("Gönderimi aç")).toBeVisible();
  const { violations, passes } = await new AxeBuilder({ page: tab }).withRules("color-contrast").analyze();
  expect(violations).toEqual([]);
  expect(passes[0].nodes[0].any[0].data).toMatchObject({ fgColor: "#57524c", bgColor: "#f6f4f1" });
});

test("a scene that moves for ever is not waited for", async ({ page: tab }) => {
  await tab.setContent(page("none", '<div aria-hidden="true" style="width: 20px; animation: skylcn-scene-turn 1s linear infinite">·</div>'));
  const { violations } = await new AxeBuilder({ page: tab }).withRules("color-contrast").analyze();
  expect(violations).toEqual([]);
});
