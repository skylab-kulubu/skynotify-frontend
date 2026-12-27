/**
 * The browser tests' fixtures: a page whose SkyNotify API is the mock, which
 * cannot reach any other host, and a way to sign in as a writer or a reader.
 *
 * `place: "panel"` (playwright.panel.config.ts) runs the same tests on the
 * module the club's admin panel loads: the screens are the same, the session,
 * the shell and the server are not there.
 */
import { test as base, expect, type FrameLocator, type Locator, type Page } from "@playwright/test";
import { E2E_BASE_URL } from "./env";
import { MockSkyNotify } from "./mock-api";
import { PANEL_PREFIX, servePanel, signInToPanel } from "./panel";
import { sessionCookies, type Profile, type SessionOptions } from "./session";

export { expect };

type Fixtures = {
  place: "site" | "panel";
  skynotify: MockSkyNotify;
  signIn: (profile?: Profile, options?: SessionOptions) => Promise<void>;
  /** A page's address as a link on the page has it; the browser's address bar has `path` itself in both places. */
  linkTo: (path: string) => string;
};

export const test = base.extend<Fixtures>({
  place: ["site", { option: true }],
  // Playwright hands each fixture its value through the second argument; it is
  // named `provide` here so the React hooks lint does not take it for `use`.
  page: async ({ page, place }, provide) => {
    // The mails' logo and anything else outside the panel: nothing leaves the machine.
    await page.route((url) => !url.href.startsWith(E2E_BASE_URL) && /^https?:/.test(url.protocol), (route) => route.abort());
    if (place === "panel") await servePanel(page);
    await provide(page);
  },
  skynotify: async ({ page }, provide) => {
    const skynotify = new MockSkyNotify();
    await skynotify.attach(page);
    await provide(skynotify);
  },
  signIn: async ({ context, place }, provide) => {
    await provide(async (profile = "writer", options) => {
      if (place === "panel") await signInToPanel(context, profile);
      else await context.addCookies(await sessionCookies(profile, options));
    });
  },
  linkTo: async ({ place }, provide) => {
    await provide((path) => (place === "panel" ? `${PANEL_PREFIX}${path}` : path));
  },
});

type Monaco = {
  editor: {
    getModels(): { uri: { path: string }; getValue(): string; setValue(value: string): void }[];
    getEditors(): { getContainerDomNode(): HTMLElement }[];
  };
};

/**
 * Waits for the code editor to hold a model for `mode`: Monaco loads after the page. The model is there a
 * moment before the editor is shown and the form listens to it; a text set in between is on the screen
 * but never reaches the form.
 */
async function modelFor(page: Page, mode: "jsx" | "html") {
  await page.waitForFunction((prefix) => {
    const monaco = (window as unknown as { monaco?: Monaco }).monaco;
    if (!monaco?.editor.getModels().some((candidate) => candidate.uri.path.startsWith(prefix))) return false;
    return monaco.editor.getEditors().every((editor) => editor.getContainerDomNode().style.display !== "none");
  }, `/${mode}/`);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))));
}

/**
 * The text of the code editor's model for a mode. Monaco's own global (its
 * AMD build defines `monaco`, and the module as well) is the one way in: typing into it would go
 * through its bracket and tag completion.
 */
export async function sourceIn(page: Page, mode: "jsx" | "html"): Promise<string> {
  await modelFor(page, mode);
  return page.evaluate((prefix) => {
    const monaco = (window as unknown as { monaco: Monaco }).monaco;
    return monaco.editor.getModels().find((candidate) => candidate.uri.path.startsWith(prefix))!.getValue();
  }, `/${mode}/`);
}

export async function writeSource(page: Page, mode: "jsx" | "html", text: string): Promise<void> {
  await modelFor(page, mode);
  await page.evaluate(
    ({ prefix, value }) => {
      const monaco = (window as unknown as { monaco: Monaco }).monaco;
      monaco.editor.getModels().find((candidate) => candidate.uri.path.startsWith(prefix))!.setValue(value);
    },
    { prefix: `/${mode}/`, value: text },
  );
}

/** Whether the browser would ask before the page goes. */
export const asksFirst = (page: Page) => page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));

/** What a page asks before a link takes what was typed on it. */
export const discardQuestion = (page: Page) => page.getByRole("alertdialog", { name: "Kaydedilmemiş değişiklikler silinsin mi?" });

/** The mail a preview's `frame` shows; in the panel it is in a frame of the module's own page (module/public/mail-frame.html). */
export function mailIn(frame: Locator): FrameLocator {
  const { place } = base.info().project.use as Partial<Pick<Fixtures, "place">>;
  const shown = frame.contentFrame();
  return place === "panel" ? shown.locator("iframe").contentFrame() : shown;
}

/** The body of the mail in the preview frame with this title. */
export function preview(page: Page, title: string) {
  return mailIn(page.locator(`iframe[title="${title}"]`)).locator("body");
}
