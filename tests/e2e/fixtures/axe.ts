/**
 * axe for the browser tests, which judges a page only once it has come to rest.
 *
 * A list's rows fade in after their data, and axe reads the opacity of the
 * instant it runs: a row 20 ms into its entrance measures 2.3:1 where it
 * settles at 7:1. Playwright's own checks do not wait for that (a row counts
 * as visible from the start), so every test takes its AxeBuilder from here.
 */
import PlaywrightAxe from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/** Waits until nothing on the page moves: no entrance, transition, skeleton or spinner. A scene's drawing moves for ever and is not waited for. */
async function atRest(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((animation) => animation.playState !== "running" || (animation instanceof CSSAnimation && animation.animationName.startsWith("skylcn-scene-"))),
  );
}

export default class AxeBuilder extends PlaywrightAxe {
  readonly #page: Page;

  constructor({ page }: { page: Page }) {
    super({ page });
    this.#page = page;
  }

  override async analyze() {
    await atRest(this.#page);
    return super.analyze();
  }
}
