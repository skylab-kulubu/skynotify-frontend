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
        : join(root, 'dist-test', path === '/' ? 'index.html' : path);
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

test('the module opens on the lists, with the panel’s React, skylcn-ui and contract', async ({ page, errors }) => {
  await serve(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Listeler' })).toBeVisible();
  await expect(page.getByText('Örnek liste 1', { exact: true })).toBeVisible();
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
  await page.goto('/');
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

test('the menu offers the lists to someone who may read them, and nothing to anyone else', async ({ page }) => {
  await serve(page);
  await page.goto('/?at=/yok');
  await expect(page.getByText('Sayfa bulunamadı')).toBeVisible();
  await page.getByRole('navigation', { name: 'Notify' }).getByRole('link', { name: 'Listeler' }).click();
  await expect(page.getByRole('heading', { name: 'Listeler' })).toBeVisible();

  await page.goto('/?at=/yok&api=closed');
  const menu = page.getByRole('navigation', { name: 'Notify' });
  await expect(menu).toHaveAttribute('aria-busy', 'false');
  await expect(menu.getByRole('link')).toHaveCount(0);
});

test('the lists are paged in the address', async ({ page }) => {
  await serve(page);
  await page.goto('/?at=/mailing-lists');
  await expect(page.getByText('31 liste')).toBeVisible();
  await page.getByRole('navigation', { name: 'Liste sayfaları' }).getByRole('button', { name: '2', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-address', '/notify/mailing-lists?page=2');
  await expect(page.getByText('Örnek liste 26', { exact: true })).toBeVisible();
  await expect(page.getByText('Örnek ekip')).toBeVisible();
  await expect(page.getByText('Örnek liste 1', { exact: true })).toHaveCount(0);
});

test('no lists, and an API that does not answer', async ({ page }) => {
  await serve(page);
  await page.goto('/?at=/mailing-lists&api=empty');
  await expect(page.getByText('Henüz liste yok.')).toBeVisible();

  await page.goto('/?at=/mailing-lists&api=flaky');
  await expect(page.getByText('Listeler yüklenemedi')).toBeVisible();
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.getByText('Örnek liste 1', { exact: true })).toBeVisible();
  // The menu failed too, and offers its own way back
  await page.getByRole('button', { name: 'Yeniden dene' }).click();
  await expect(page.getByRole('link', { name: 'Listeler' })).toBeVisible();
});
