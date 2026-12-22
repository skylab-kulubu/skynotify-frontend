import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';

const root = join(import.meta.dirname, '..');
const line: { entry: string } = JSON.parse(readFileSync(join(root, 'dist/modul.json'), 'utf8'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

/** Serves the test panel and the module; `tampered` files get one more line than the build gave them. */
async function serve(page: Page, tampered: (path: string) => boolean = () => false) {
  await page.route('https://panel.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const file = path.startsWith('/_mf/')
      ? join(root, 'dist/public', path)
      : path === '/modul.json'
        ? join(root, 'dist/modul.json')
        : join(root, 'dist-test', path.startsWith('/static/') ? path : 'index.html');
    const body = readFileSync(file, 'utf8') + (tampered(path) ? '\n// changed' : '');
    await route.fulfill({ body, contentType: TYPES[extname(file)] });
  });
}

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await use(errors);
    },
    { auto: true },
  ],
});

test('a page is drawn with the panel’s React, skylcn-ui and contract', async ({ page, errors }) => {
  await serve(page);
  await page.goto('/mailing-lists');
  await expect(page.getByRole('heading', { name: 'Listeler' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Örnek liste 1', exact: true })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-address', '/notify/mailing-lists');
  await expect(page).toHaveTitle('Listeler');
  expect(errors).toEqual([]);
});

test('every file of the module is pinned to its digest', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/_mf/')) scripts.push(pathname);
  });
  await page.addInitScript(() => {
    const unpinned: string[] = [];
    Object.assign(window, { unpinned });
    new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (node instanceof HTMLScriptElement && node.src.includes('/_mf/') && !node.integrity.startsWith('sha384-')) unpinned.push(node.src);
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await serve(page);
  await page.goto('/mailing-lists');
  await expect(page.getByRole('heading', { name: 'Listeler' })).toBeVisible();
  expect(scripts).toContain(line.entry);
  expect(scripts.length).toBeGreaterThan(1);
  expect(await page.evaluate(() => (window as unknown as { unpinned: string[] }).unpinned)).toEqual([]);
});

for (const [name, tampered] of [
  ['entry', (path: string) => path === line.entry],
  ['chunk', (path: string) => path.startsWith('/_mf/') && path !== line.entry],
] as const) {
  test(`a changed ${name} does not run`, async ({ page }) => {
    await serve(page, tampered);
    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText('Modül yüklenmedi');
  });
}

test('the menu offers what the person may open, and only their own requests to anyone else', async ({ page }) => {
  await serve(page);
  await page.goto('/yok');
  // The heading and the picture are drawn by lot; one of the pictures says 404 too
  await expect(page.getByRole('paragraph').filter({ hasText: /^404$/ })).toBeVisible();
  await page.getByRole('navigation', { name: 'Notify' }).getByRole('link', { name: 'Listeler' }).click();
  await expect(page.getByRole('heading', { name: 'Listeler' })).toBeVisible();

  await page.goto('/mailing-lists?api=closed');
  const menu = page.getByRole('navigation', { name: 'Notify' });
  await expect(menu).toHaveAttribute('aria-busy', 'false');
  await expect(menu.getByRole('link')).toHaveText(['Onaya sunduklarım']);
  await expect(page.getByText('Bu sayfayı görme yetkin yok')).toBeVisible();
  await expect(page.getByText(/skynotify:/)).toHaveCount(0);
});

test('a list fills the panel’s page and scrolls inside it, with controls of the site’s size', async ({ page }) => {
  await serve(page);
  await page.goto('/mailing-lists');
  await expect(page.getByRole('link', { name: 'Örnek liste 1', exact: true })).toBeVisible();
  const beyond = await page.getByRole('main').evaluate((main) => main.scrollHeight - main.clientHeight);
  expect(beyond).toBeLessThanOrEqual(1);
  await expect(page.getByRole('searchbox')).toHaveCSS('height', '36px');
});

test('the closed page leads to the home screen, which says what is missing', async ({ page }) => {
  await serve(page);
  await page.goto('/mailing-lists?api=closed');
  await page.getByRole('main').getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Özet' })).toBeVisible();
  await expect(page.getByText('Gönderim yetkin yok')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-address', '/notify');
  await expect(page.getByText('Bu sayfayı görme yetkin yok')).toHaveCount(0);
});

test('a permission given or taken shows while the page stays open, in the menu too', async ({ page }) => {
  const allow = (...permissions: string[]) =>
    page.evaluate((can) => Object.assign(window, { can }), Object.fromEntries(permissions.map((permission) => [permission, true])));
  const section = page.getByRole('navigation', { name: 'Notify' }).getByRole('link', { name: 'Listeler' });
  const row = page.getByRole('link', { name: 'Örnek liste 1', exact: true });
  const create = page.getByRole('button', { name: 'Yeni liste' });
  await page.clock.install();
  await page.addInitScript(() => Object.assign(window, { can: {} }));
  await serve(page);
  await page.goto('/mailing-lists?api=changing');
  await expect(page.getByText('Bu sayfayı görme yetkin yok')).toBeVisible();
  await expect(section).toHaveCount(0);

  // Given, and the person comes back to the window
  await allow('list.read');
  await page.clock.fastForward(10_000);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(section).toBeVisible();
  await expect(row).toBeVisible();
  await expect(create).toHaveCount(0);

  // Given, and the person moves to another page
  await allow('list.read', 'list.write');
  await page.clock.fastForward(10_000);
  await row.click();
  await expect(page.getByRole('heading', { name: 'Örnek liste 1' })).toBeVisible();
  await page.goBack();
  await expect(create).toBeVisible();

  // Taken, and the page is only left open
  await allow('list.read');
  await page.clock.fastForward(5 * 60_000);
  await expect(create).toHaveCount(0);
  await expect(row).toBeVisible();

  // The section itself is taken
  await allow();
  await page.clock.fastForward(5 * 60_000);
  await expect(page.getByText('Bu sayfayı görme yetkin yok')).toBeVisible();
  await expect(section).toHaveCount(0);
});

test('a page takes the name of its record, and gives it back', async ({ page }) => {
  await serve(page);
  await page.goto('/mailing-lists');
  await page.getByRole('link', { name: 'Örnek liste 1', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-address', /^\/notify\/mailing-lists\/show\//);
  await expect(page.getByRole('heading', { name: 'Örnek liste 1' })).toBeVisible();
  await expect(page).toHaveTitle('Örnek liste 1');
  await page.goBack();
  await expect(page).toHaveTitle('Listeler');
});

test('SkyNotify does not answer: the page and the menu each offer to ask again', async ({ page }) => {
  await serve(page);
  await page.goto('/mailing-lists?api=flaky');
  await expect(page.getByText('Notify yanıt vermedi')).toBeVisible();
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.getByRole('link', { name: 'Örnek liste 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Yeniden dene' }).click();
  await expect(page.getByRole('link', { name: 'Listeler' })).toBeVisible();
});
